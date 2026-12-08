import WebKit

// @lat: [[lat.md/architecture/media#Sidebar media player]]
@MainActor
final class MediaSessionBridge: NSObject, WKScriptMessageHandler {
    static let script = #"""
    (() => {
        if (window.__bendMedia) return;
        const documentID = '10000000-1000-4000-8000-100000000000'.replace(/[018]/g,
            digit => (Number(digit) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(digit) / 4).toString(16));
        const handlers = new Map(), players = new Set(), played = new WeakSet(), detached = new WeakSet();
        const ids = new WeakMap();
        let nextID = 0, current = null, previous = '', queued = false, sessionPlayed = false;
        const reportClock = performance.now.bind(performance);
        let lastReport = -Infinity, reportTimer = null, forceReport = false, departed = false;
        let sidebarVideo = null;
        const releaseSidebar = token => {
            if (!sidebarVideo || sidebarVideo.token !== token) return;
            const {video, root, sheet, scrollSheet, restorePresentation} = sidebarVideo;
            sidebarVideo = null;
            video.removeEventListener('toggle', restorePresentation);
            if (video.matches(':popover-open')) video.hidePopover();
            video.removeAttribute('popover');
            video.removeAttribute('data-bend-sidebar-video');
            root.adoptedStyleSheets = root.adoptedStyleSheets.filter(s => s !== sheet);
            document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== scrollSheet);
        };
        addEventListener('pagehide', () => releaseSidebar(sidebarVideo?.token));
        let declaredPlaybackState = 'none';
        let positionState = null;
        const buffering = new WeakSet();
        const minimumDuration = 7;
        const playbackClocks = new WeakMap();
        const newClock = () => ({elapsed: 0, since: null, qualified: false});
        let sessionClock = newClock(), nextQualification = Infinity;
        const qualifies = (duration, clock, running) => {
            const now = performance.now();
            if (clock.since !== null) clock.elapsed += Math.max(0, now - clock.since) / 1000;
            clock.since = running ? now : null;
            if (Number.isFinite(duration) && duration >= 0) {
                clock.qualified = duration > minimumDuration;
            } else if (clock.elapsed > minimumDuration) {
                clock.qualified = true;
            }
            if (!clock.qualified && running && !Number.isFinite(duration)) {
                nextQualification = Math.min(nextQualification, Math.max(0, minimumDuration - clock.elapsed) + 0.01);
            }
            return clock.qualified;
        };
        const sessionPosition = () => positionState ? Math.max(0, Math.min(positionState.duration,
            positionState.position + (declaredPlaybackState === 'playing' ?
                (performance.now() - positionState.updatedAt) / 1000 * positionState.playbackRate : 0))) : 0;
        let playbackRevision = 0, wasPlaying = false, lastPlayerID = '';
        const session = navigator.mediaSession;
        const post = value => {
            try { window.webkit.messageHandlers.bendMedia.postMessage({documentID, ...value}); } catch {}
        };
        const text = value => typeof value === 'string' ? value.slice(0, 512) : '';
        let trackTitle = '', trackRoute = '', trackPageTitle = '';
        const trackLabels = metadata => {
            const title = text(metadata?.title), pageTitle = text(document.title);
            const route = location.pathname + location.search;
            if (title !== trackTitle) {
                trackTitle = title; trackRoute = route; trackPageTitle = pageTitle;
            } else if (route === trackRoute && title && pageTitle.includes(title)) {
                // The document title can arrive after the site's metadata.
                trackPageTitle = pageTitle;
            }
            // A newly opened watch page may already report metadata for a
            // different video. No previous route exists to compare in that case.
            if (window === window.top && /^(?:www\.|m\.)?youtube\.com$/.test(location.hostname)
                && location.pathname === '/watch' && /(?:^\?|&)v=[^&]+/.test(location.search)) {
                const videoTitle = pageTitle.match(/^(?:\(\d+\)\s*)?(.+?)\s+-\s+YouTube$/)?.[1]?.trim();
                if (videoTitle && videoTitle !== title.trim()) return {title: videoTitle, artist: ''};
            }
            // Single-page players can reuse a session and media element. If the
            // route and page title have moved on, don't pair the old track's
            // title/artist with the new player's timeline. An unrelated title
            // change (or navigation in a persistent music player) isn't enough.
            if (title && route !== trackRoute && pageTitle && trackPageTitle.includes(title)
                && pageTitle !== trackPageTitle && !pageTitle.includes(title)) {
                return {title: pageTitle, artist: ''};
            }
            return {title: title || text(current?.getAttribute('aria-label')) || text(current?.title) || pageTitle,
                artist: text(metadata?.artist)};
        };
        const remember = media => {
            if (!(media instanceof HTMLMediaElement) || players.has(media)) return;
            players.add(media); ids.set(media, String(++nextID));
            playbackClocks.set(media, newClock());
            if (!media.isConnected) detached.add(media);
            // Some players fill MediaMetadata in place after playback starts.
            const checkMutedSession = () => {
                if (media instanceof HTMLVideoElement && !media.paused && !media.loop && !played.has(media) &&
                    session?.playbackState === 'playing' && session.metadata?.title) schedule();
            };
            media.addEventListener('timeupdate', checkMutedSession);
            for (const name of ['play','playing','pause','ended','emptied','error','loadedmetadata','volumechange',
                'durationchange','ratechange','seeking','seeked','waiting','loadstart']) {
                media.addEventListener(name, () => {
                    if (['loadstart','emptied','ended','error'].includes(name)) playbackClocks.set(media, newClock());
                    if (name === 'waiting') buffering.add(media);
                    if (name === 'playing' || name === 'seeked' || name === 'emptied') buffering.delete(media);
                    if (!media.paused && !media.ended && !media.muted && media.volume > 0) { played.add(media); current = media; }
                    schedule();
                });
            }
            if (!media.paused && !media.ended && !media.muted && media.volume > 0) { played.add(media); current = media; }
            schedule();
        };
        // Parser batches can report both an ancestor and its descendants.
        // Walk overlapping insertions once and yield between slices so page
        // input and painting don't wait for a large comments/recommendations tree.
        const pendingRoots = new Set();
        let iterator = null, scanTimer = null;
        const discover = element => {
            if (element instanceof HTMLMediaElement) remember(element);
            if (element.shadowRoot) watch(element.shadowRoot);
        };
        const drain = () => {
            const until = reportClock() + 3;
            do {
                if (!iterator) {
                    const root = pendingRoots.values().next().value;
                    if (!root) { scanTimer = null; return; }
                    pendingRoots.delete(root);
                    if (!root.isConnected) continue;
                    iterator = document.createNodeIterator(root, NodeFilter.SHOW_ELEMENT);
                }
                const element = iterator.nextNode();
                if (!element) { iterator = null; continue; }
                pendingRoots.delete(element);
                discover(element);
            } while (reportClock() < until);
            scanTimer = setTimeout(drain, 0);
        };
        const scan = root => {
            if (root instanceof Element) discover(root);
            if (!root.firstElementChild) return;
            pendingRoots.add(root);
            if (scanTimer === null) scanTimer = setTimeout(drain, 0);
        };
        const watched = new WeakSet();
        const watch = root => {
            if (watched.has(root)) return;
            watched.add(root);
            for (const name of ['play','playing','loadedmetadata']) {
                root.addEventListener(name, event => remember(event.target), true);
            }
            new MutationObserver(records => {
                for (const record of records) for (const node of record.addedNodes) scan(node);
                // Reinsertion can drop a video's top-layer presentation even if
                // the player is still connected by the time the observer runs.
                sidebarVideo?.restorePresentation();
                for (const media of players) {
                    if (media.isConnected === detached.has(media)) { schedule(); break; }
                }
            }).observe(root, {childList:true, subtree:true});
            scan(root);
        };
        const snapshot = () => {
            nextQualification = Infinity;
            for (const media of players) {
                if (media.isConnected) detached.delete(media);
                else if (!detached.has(media) || media.ended || media.error
                    || (played.has(media) && media.networkState === HTMLMediaElement.NETWORK_EMPTY)) players.delete(media);
            }
            const audible = media => !media.muted && media.volume > 0;
            // A site's named, playing Media Session distinguishes a muted feature video
            // from decorative autoplay. Metadata can arrive after the original play event.
            const participates = media => audible(media) || (media instanceof HTMLVideoElement && !media.loop &&
                session?.playbackState === 'playing' && !!session.metadata?.title);
            for (const media of players) if (!media.paused && !media.ended && participates(media)) played.add(media);
            const available = [...players].filter(media => qualifies(media.duration, playbackClocks.get(media),
                !media.paused && !media.ended && participates(media) && !media.seeking && !buffering.has(media) && media.readyState >= 3));
            const playing = available.filter(media => !media.paused && !media.ended && participates(media));
            if (!playing.includes(current) && playing.length) current = playing[playing.length - 1];
            if (!available.includes(current) || current?.ended) current = available.find(media => played.has(media) && !media.ended) || null;
            const declared = declaredPlaybackState;
            if (declared === 'playing') sessionPlayed = true;
            const metadata = session?.metadata;
            const hasMedia = [...players].some(media => played.has(media) && !media.ended);
            // An unqualified HTML notification must not sneak back in through
            // the site's Media Session declaration or replace a longer player.
            const sessionQualifies = qualifies(positionState?.duration, sessionClock, declared === 'playing' && !hasMedia);
            const hasSession = sessionPlayed && (declared !== 'none' || current != null)
                && (!!current || (!hasMedia && sessionQualifies));
            const active = hasSession || !!(current && played.has(current) && !current.ended);
            const actions = [...handlers.keys()];
            const videoID = current instanceof HTMLVideoElement && current.videoWidth > 0 ? ids.get(current) : null;
            if (videoID && !current.disablePictureInPicture && current.webkitSupportsPresentationMode?.('picture-in-picture'))
                actions.push('bendPopOut');
            if (current) {
                for (const action of ['play', 'pause']) if (!actions.includes(action)) actions.push(action);
                if (Number.isFinite(current.duration) && current.duration > 0 && current.seekable.length
                    && !actions.includes('seekto')) actions.push('seekto');
            }
            let timeline = null;
            if (current && Number.isFinite(current.duration) && current.duration > 0) {
                timeline = {duration: current.duration, position: current.currentTime,
                    rate: !current.paused && !current.seeking && !buffering.has(current) && current.readyState >= 3 ? current.playbackRate : 0};
            } else if (positionState && Number.isFinite(positionState.duration) && positionState.duration > 0) {
                timeline = {duration: positionState.duration, position: sessionPosition(),
                    rate: declared === 'playing' ? positionState.playbackRate : 0};
            }
            const playerID = hasSession ? 'session' : (ids.get(current) || '');
            const isPlaying = playing.length > 0 || (hasSession && declared === 'playing' && !current);
            if (isPlaying && (!wasPlaying || lastPlayerID !== playerID)) playbackRevision++;
            wasPlaying = isPlaying; lastPlayerID = playerID;
            return {
                active, playerID, videoID, playbackRevision, playing: isPlaying, audible: !current || audible(current),
                durationFiltered: !active && (hasMedia || (sessionPlayed && declared !== 'none')),
                qualificationDelay: Number.isFinite(nextQualification) ? nextQualification : null,
                ...trackLabels(metadata), actions, timeline
            };
        };
        const publish = (force = false) => {
            queued = false;
            if (departed) return;
            // Observe playback transitions as they happen for qualification and
            // focus revisions. Only serialize and send at the reporting boundary.
            const state = snapshot();
            forceReport ||= force;
            const remaining = lastReport + 500 - reportClock();
            if (remaining > 0) {
                if (reportTimer === null) reportTimer = setTimeout(() => {
                    reportTimer = null; publish();
                }, Math.ceil(remaining));
                return;
            }
            clearTimeout(reportTimer); reportTimer = null;
            const serialized = JSON.stringify(state);
            if (forceReport || serialized !== previous) {
                previous = serialized; lastReport = reportClock(); post({kind:'state', ...state});
            }
            forceReport = false;
        };
        function schedule() {
            if (!queued) { queued = true; queueMicrotask(() => publish()); }
        }
        if (session) {
            const prototype = Object.getPrototypeOf(session);
            const original = prototype.setActionHandler;
            prototype.setActionHandler = function(action, handler) {
                const result = original.call(this, action, handler);
                if (this === session) {
                    if (handler == null) handlers.delete(action); else handlers.set(action, handler);
                    schedule();
                }
                return result;
            };
            const setPosition = prototype.setPositionState;
            if (setPosition) prototype.setPositionState = function(value) {
                const result = setPosition.call(this, value);
                if (this === session) {
                    positionState = value && value.duration !== undefined ? {
                        duration: Number(value.duration), position: Number(value.position ?? 0),
                        playbackRate: Number(value.playbackRate ?? 1), updatedAt: performance.now()
                    } : null;
                    schedule();
                }
                return result;
            };
            // Preserve native accessors and exceptions; active-frame refresh also
            // catches in-place changes to MediaMetadata.title/artist.
            for (const name of ['metadata', 'playbackState']) {
                const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
                if (descriptor?.set && descriptor.configurable) {
                    Object.defineProperty(prototype, name, {...descriptor, set(value) {
                        const position = sessionPosition();
                        descriptor.set.call(this, value);
                        if (this === session) {
                            if (name === 'playbackState') {
                                if (positionState) { positionState.position = position; positionState.updatedAt = performance.now(); }
                                declaredPlaybackState = String(value);
                                if (declaredPlaybackState === 'none') sessionClock = newClock();
                            }
                            schedule();
                        }
                    }});
                }
            }
        }
        const isolateSidebarElement = (video, token) => {
            if (!video.isConnected || !video.showPopover || video.hasAttribute('popover') || sidebarVideo) return false;
            const root = video.getRootNode(), sheet = new CSSStyleSheet(), scrollSheet = new CSSStyleSheet();
            const restorePresentation = () => {
                if (sidebarVideo?.token !== token || !video.isConnected || video.matches(':popover-open')) return;
                video.setAttribute('popover', 'manual');
                try { video.showPopover(); } catch { /* Retry after the next player/layout change. */ }
            };
            sidebarVideo = {token, video, root, sheet, scrollSheet, restorePresentation};
            try {
                video.setAttribute('data-bend-sidebar-video', token);
                video.setAttribute('popover', 'manual');
                const target = '[data-bend-sidebar-video="' + CSS.escape(token) + '"]';
                sheet.replaceSync(`*:not(html):not(body):has(${target}) {display:contents!important}
                ${target} {
                    position:fixed!important; inset:0!important; margin:auto!important;
                    box-sizing:border-box!important; width:100%!important; height:100%!important; min-width:0!important; min-height:0!important;
                    max-width:none!important; max-height:none!important; transform:none!important;
                    translate:none!important; rotate:none!important; scale:none!important;
                    object-position:center center!important; aspect-ratio:auto!important;
                    visibility:visible!important; display:block!important; pointer-events:none!important;
                    padding:0!important; border:0!important; background:black!important; object-fit:contain!important
                } ${target}::backdrop {background:black!important; visibility:visible!important; pointer-events:none!important}
                  ${target}::-webkit-media-controls {display:none!important}`);
                // Keep the page laid out (and playing), but never paint its masthead,
                // controls or recommendations behind the video as the WebView resizes.
                scrollSheet.replaceSync(`html, body { background:black!important; overflow:hidden!important; scrollbar-width:none!important;
                        margin:0!important; padding:0!important; transform:none!important; contain:none!important }
                    :root *:not([data-bend-sidebar-video]) {visibility:hidden!important; pointer-events:none!important}`);
                root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
                document.adoptedStyleSheets = [...document.adoptedStyleSheets, scrollSheet];
                video.showPopover();
                if (!video.matches(':popover-open')) throw Error();
                video.addEventListener('toggle', restorePresentation);
                return true;
            } catch { releaseSidebar(token); return false; }
        };
        addEventListener('message', event => {
            if (event.source === window.parent && sidebarVideo && event.data?.bendSidebarReady === sidebarVideo.token)
                event.ports[0]?.postMessage(true);
        });
        Object.defineProperty(window, '__bendMedia', {value: {
            presentSidebar(expected, playerID, videoID, token) {
                const video = current;
                if (documentID !== expected || lastPlayerID !== playerID ||
                    !videoID || ids.get(video) !== videoID || !(video instanceof HTMLVideoElement) ||
                    !video.isConnected || !video.showPopover || video.hasAttribute('popover')) return false;
                return isolateSidebarElement(video, token);
            },
            async presentSidebarFrame(index, token) {
                const child = window.frames[index];
                const frame = Array.from(document.querySelectorAll('iframe')).find(el => el.contentWindow === child);
                if (!frame || !child) return false;
                // Verify this is still the exact child that native code prepared. A page can reorder its iframes.
                const channel = new MessageChannel();
                const ready = await new Promise(resolve => {
                    const timer = setTimeout(() => resolve(false), 1000);
                    channel.port1.onmessage = e => { clearTimeout(timer); resolve(e.data === true); };
                    child.postMessage({bendSidebarReady:token}, '*', [channel.port2]);
                });
                channel.port1.close();
                return ready && frame.contentWindow === child && isolateSidebarElement(frame, token);
            },
            releaseSidebar(token) { releaseSidebar(token); },
            pauseForFocusLoss(expected, playerID, revision, nativePaused = false) {
                const state = snapshot();
                if (expected !== documentID || state.playerID !== playerID || state.playbackRevision !== revision) return 'stale';
                if (!state.playing) return 'paused';
                let handled = nativePaused;
                if (!nativePaused && handlers.has('pause')) {
                    try {
                        Promise.resolve(handlers.get('pause')({action:'pause'})).catch(() => {});
                        handled = true;
                    } catch {}
                }
                for (const media of players) { media.pause(); handled = true; }
                if (!handled) return 'native';
                // Mirror the explicit browser pause for handler-only sessions.
                // Web Audio without a handler is stopped by the native fallback.
                if (positionState) { positionState.position = sessionPosition(); positionState.updatedAt = performance.now(); }
                declaredPlaybackState = 'paused';
                publish();
                return 'paused';
            },
            refresh(expected) {
                if (expected !== documentID) return false;
                publish(); return true;
            },
            async command(expected, playerID, action, value, videoID) {
                if (expected !== documentID) return false;
                const state = snapshot();
                if (!state.active || state.playerID !== playerID || !state.actions.includes(action)) return false;
                if (action === 'bendPopOut') {
                    if (!videoID || videoID !== state.videoID) return false;
                    current.webkitSetPresentationMode('picture-in-picture');
                } else if (action === 'seekto') {
                    if (!Number.isFinite(value) || !state.timeline || value < 0 || value > state.timeline.duration) return false;
                    if (handlers.has(action)) await handlers.get(action)({action, seekTime: value, fastSeek: false});
                    else if (current) {
                        let seekable = false;
                        for (let i = 0; i < current.seekable.length; i++)
                            if (value >= current.seekable.start(i) && value <= current.seekable.end(i)) seekable = true;
                        if (!seekable) return false;
                        current.currentTime = value;
                    } else return false;
                } else if (handlers.has(action)) {
                    await handlers.get(action)({action});
                } else if (current && action === 'play') { await current.play(); }
                else if (current && action === 'pause') { current.pause(); }
                else return false;
                publish(); return true;
            }
        }});
        // Audio can play without ever entering the DOM. Preserve the native
        // play promise and exceptions while observing those elements too.
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function(...args) {
            const result = play.apply(this, args);
            remember(this); schedule();
            return result;
        };
        // Discover inserted and open-shadow-root players without idle polling.
        const attachShadow = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function(options) {
            const root = attachShadow.call(this, options);
            if (options.mode === 'open') watch(root);
            return root;
        };
        post({kind:'hello'});
        watch(document);
        addEventListener('pagehide', () => {
            departed = true; clearTimeout(reportTimer); reportTimer = null;
            post({kind:'gone'});
        });
        addEventListener('pageshow', () => { departed = false; post({kind:'hello'}); publish(true); });
        publish();
    })();
    """#

    static func install(in controller: WKUserContentController) {
        guard !controller.userScripts.contains(where: { $0.source == script }) else { return }
        controller.add(MediaSessionBridge(), contentWorld: .page, name: "bendMedia")
        controller.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart,
                                              forMainFrameOnly: false, in: .page))
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Shared content controllers must route using WebKit's source, never a page-supplied pane ID.
        guard let web = message.webView as? FocusWebView else { return }
        web.mediaController?.receive(message)
    }
}
