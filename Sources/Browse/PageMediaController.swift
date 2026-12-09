import AppKit
import Combine
import WebKit
import WebKitFindSupport

struct MediaTimeline: Equatable {
    let duration: Double
    let position: Double
    let rate: Double
    let updatedAt: TimeInterval

    init?(_ raw: Any?, playing: Bool, now: TimeInterval = ProcessInfo.processInfo.systemUptime) {
        guard let values = raw as? [String: Any],
              let duration = values["duration"] as? Double, duration.isFinite, duration > 0,
              let position = values["position"] as? Double, position.isFinite, (0...duration).contains(position),
              let rate = values["rate"] as? Double, rate.isFinite else { return nil }
        self.duration = duration; self.position = position
        self.rate = playing ? rate : 0; updatedAt = now
    }

    func position(at now: TimeInterval = ProcessInfo.processInfo.systemUptime) -> Double {
        min(duration, max(0, position + max(0, now - updatedAt) * rate))
    }
}

struct MediaSessionState: Equatable, Identifiable {
    let id: String
    let playerID: String
    var title: String
    var artist: String
    let site: String
    let playing: Bool
    let playbackRevision: Int
    let actions: Set<String>
    let timeline: MediaTimeline?
    var videoID: String? = nil
    var audible = true
}

@MainActor
final class PageMediaController: ObservableObject {
    weak var playbackFocus: MediaPlaybackFocus?
    @Published private(set) var sessions: [MediaSessionState] = []
    private weak var webView: FocusWebView?
    private var frames: [String: WKFrameInfo] = [:]
    private var native: BendMediaSupport?
    private var titleObservation: NSKeyValueObservation?
    private var nativeID = UUID().uuidString
    private var nativeRevision = 0
    private var discovery: Task<Void, Never>?
    private var filteredFrames = Set<String>()
    private var inactiveTasks: [String: Task<Void, Never>] = [:]
    private var qualificationTasks: [String: Task<Void, Never>] = [:]
    private var generation = 0
    private static let actions: Set<String> = ["play", "pause", "previoustrack", "nexttrack", "seekto", "bendPopOut"]

    func attach(to web: FocusWebView) {
        native?.invalidate(); titleObservation = nil
        webView?.mediaController = nil
        reset()
        webView = web
        web.mediaController = self
        native = BendMediaSupport(webView: web) { [weak self] in self?.nativeStateChanged() }
        guard native != nil else { return }
        MediaSessionBridge.install(in: web.configuration.userContentController)
        titleObservation = web.observe(\.title) { [weak self] _, _ in
            Task { @MainActor in self?.nativeStateChanged() }
        }
        nativeStateChanged()
    }

    func reset() {
        generation += 1
        discovery?.cancel(); discovery = nil
        nativeID = UUID().uuidString; nativeRevision += 1; filteredFrames.removeAll()
        inactiveTasks.values.forEach { $0.cancel() }; inactiveTasks.removeAll()
        qualificationTasks.values.forEach { $0.cancel() }; qualificationTasks.removeAll()
        frames.removeAll()
        if !sessions.isEmpty { sessions = [] }
    }

    func detach() {
        native?.invalidate(); native = nil; titleObservation = nil
        webView?.mediaController = nil
        webView = nil
        reset()
    }

    private func remove(_ id: String) {
        inactiveTasks.removeValue(forKey: id)?.cancel()
        qualificationTasks.removeValue(forKey: id)?.cancel()
        frames.removeValue(forKey: id)
        if sessions.contains(where: { $0.id == id }) { sessions.removeAll { $0.id == id } }
        if id == nativeID { nativeID = UUID().uuidString; nativeRevision += 1 }
    }

    private func markInactive(_ id: String) {
        guard inactiveTasks[id] == nil, let index = sessions.firstIndex(where: { $0.id == id }) else { return }
        let state = sessions[index]
        // Track replacement can briefly report no active player. Retain the
        // source's identity and metadata, but disable commands and freeze time.
        let timeline = state.timeline.flatMap {
            MediaTimeline(["duration": $0.duration, "position": $0.position(), "rate": 0], playing: false)
        }
        sessions[index] = MediaSessionState(id: state.id, playerID: state.playerID,
            title: state.title, artist: state.artist, site: state.site, playing: false,
            playbackRevision: state.playbackRevision, actions: [], timeline: timeline)
        inactiveTasks[id] = Task { @MainActor [weak self] in
            do { try await Task.sleep(for: .seconds(2)) } catch { return }
            self?.remove(id)
        }
    }

    func receive(_ message: WKScriptMessage) {
        guard native != nil, message.webView === webView,
              let body = message.body as? [String: Any], let id = body["documentID"] as? String,
              UUID(uuidString: id) != nil, let kind = body["kind"] as? String else { return }
        if kind == "gone" { filteredFrames.remove(id); remove(id); nativeStateChanged(); return }
        guard kind == "state", let active = body["active"] as? Bool else { return }
        qualificationTasks.removeValue(forKey: id)?.cancel()
        if !active {
            if body["durationFiltered"] as? Bool == true {
                if filteredFrames.count < 32 { filteredFrames.insert(id) }
                remove(id)
                if sessions.first?.id == nativeID { remove(nativeID) }
            }
            else { filteredFrames.remove(id); markInactive(id) }
            if let delay = body["qualificationDelay"] as? Double, delay.isFinite, delay > 0, delay <= 7.1,
               qualificationTasks.count < 32 {
                scheduleQualification(id, frame: message.frameInfo, delay: delay)
            }
            return
        }
        guard frames[id] != nil || frames.count < 32,
              let playerID = body["playerID"] as? String, !playerID.isEmpty, playerID.count < 64,
              let playing = body["playing"] as? Bool, let playbackRevision = body["playbackRevision"] as? Int,
              playbackRevision >= 0, let rawActions = body["actions"] as? [String],
              rawActions.count <= 32 else { return }
        let origin = message.frameInfo.securityOrigin
        let site = origin.host.isEmpty ? (message.frameInfo.isMainFrame ? (webView?.url?.host ?? "Local media") : "Embedded media") : origin.host
        let title = Self.clean(body["title"])
        let state = MediaSessionState(id: id, playerID: playerID,
            title: title.isEmpty ? site : title, artist: Self.clean(body["artist"]), site: site,
            playing: playing, playbackRevision: playbackRevision, actions: Set(rawActions).intersection(Self.actions),
            timeline: MediaTimeline(body["timeline"], playing: playing),
            videoID: (body["videoID"] as? String).flatMap { !$0.isEmpty && $0.count <= 64 ? $0 : nil },
            audible: body["audible"] as? Bool ?? true)
        inactiveTasks.removeValue(forKey: id)?.cancel()
        filteredFrames.remove(id)
        discovery?.cancel(); discovery = nil
        if sessions.first?.id == nativeID { remove(nativeID) }
        frames[id] = message.frameInfo
        let previous = sessions.first { $0.id == id }
        if let index = sessions.firstIndex(where: { $0.id == id }) {
            if sessions[index] != state { sessions[index] = state }
        } else { sessions.append(state) }
        if state.playing && state.audible && (previous?.playing != true || previous?.audible != true || previous?.playbackRevision != state.playbackRevision) {
            playbackFocus?.claim(self)
        }
        if previous == nil, canUseNativeControl(state), let native { readNativeMetadata(for: id, support: native) }
    }

    private func scheduleQualification(_ id: String, frame: WKFrameInfo, delay: Double) {
        let epoch = generation
        // WebKit throttles page timers in background tabs. Use one native
        // deadline, cancelled by pause, stop, navigation, or replacement.
        qualificationTasks[id] = Task { @MainActor [weak self] in
            do { try await Task.sleep(for: .seconds(delay)) } catch { return }
            guard let self, self.generation == epoch, let web = self.webView else { return }
            self.qualificationTasks.removeValue(forKey: id)
            _ = await self.evaluate("return window.__bendMedia?.refresh(documentID) ?? false",
                arguments: ["documentID": id], frame: frame, web: web, timeout: .seconds(2))
        }
    }

    func pauseForFocusLoss(_ states: [MediaSessionState], stillCurrent: () -> Bool) async {
        guard let webView else { return }
        let epoch = generation
        for state in states {
            guard stillCurrent(), generation == epoch else { return }
            guard sessions.contains(where: { $0.id == state.id && $0.playing && $0.playbackRevision == state.playbackRevision }) else { continue }
            if canUseNativeControl(state), let native, await control(native, playing: false) { continue }
            guard stillCurrent(), generation == epoch else { return }
            guard let frame = frames[state.id] else {
                if state.id == nativeID { webView.pauseAllMediaPlayback(completionHandler: nil) }
                continue
            }
            // The document checks the playback revision too: a queued pause must
            // not stop a newer play that hasn't reached native code yet.
            let handled = await evaluate("""
                const result = window.__bendMedia?.pauseForFocusLoss(documentID, playerID, revision);
                return result === 'paused' || result === 'stale';
                """, arguments: ["documentID": state.id, "playerID": state.playerID, "revision": state.playbackRevision],
                frame: frame, web: webView, timeout: .seconds(2))
            guard stillCurrent(), generation == epoch else { return }
            if !handled {
                // Covers Web Audio/closed-root players with no usable handler.
                webView.pauseAllMediaPlayback(completionHandler: nil)
                _ = await evaluate("return window.__bendMedia?.pauseForFocusLoss(documentID, playerID, revision, true) === 'paused'",
                    arguments: ["documentID": state.id, "playerID": state.playerID, "revision": state.playbackRevision],
                    frame: frame, web: webView, timeout: .seconds(2))
            }
        }
    }

    static func clean(_ raw: Any?) -> String {
        guard let text = raw as? String else { return "" }
        let scalars = text.prefix(512).unicodeScalars.filter {
            !CharacterSet.controlCharacters.contains($0) &&
            ![0x061C, 0x200E, 0x200F, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E,
              0x2066, 0x2067, 0x2068, 0x2069].contains($0.value)
        }
        return String(String.UnicodeScalarView(scalars)).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    // WebKit's KVO is pane-wide. Never route a targeted subframe command
    // through its predominant-player API.
    private func canUseNativeControl(_ state: MediaSessionState) -> Bool {
        state.id == nativeID || (native?.nowPlaying == true && sessions.count == 1 && frames[state.id]?.isMainFrame == true)
    }

    private func control(_ support: BendMediaSupport, playing: Bool) async -> Bool {
        await withCheckedContinuation { reply in
            let completion = MediaEvaluationCompletion(reply)
            completion.timeout = Task {
                do { try await Task.sleep(for: .seconds(3)) } catch { return }
                completion.finish(false)
            }
            support.setPlaying(playing) { completion.finish($0) }
        }
    }

    private func nativeStateChanged() {
        guard let native, let web = webView else { return }
        nativeRevision += 1
        let revision = nativeRevision
        guard native.nowPlaying || native.audible || sessions.contains(where: { $0.id == nativeID }) else {
            discovery?.cancel(); discovery = nil
            return
        }
        web.requestMediaPlaybackState { [weak self, weak web] playback in
            guard let self, let web, self.webView === web, self.nativeRevision == revision else { return }
            let playing = playback == .playing || native.audible
            if !playing { self.discovery?.cancel(); self.discovery = nil }
            if self.sessions.isEmpty {
                // A frame with a more specific player normally reports first.
                // Unknown-duration native-only sources must outlast short sounds.
                guard playing, self.filteredFrames.isEmpty, self.discovery == nil else { return }
                let id = self.nativeID
                self.discovery = Task { [weak self] in
                    do { try await Task.sleep(for: .seconds(7.1)) } catch { return }
                    guard let self, self.nativeID == id else { return }
                    self.discovery = nil
                    guard self.sessions.isEmpty, self.filteredFrames.isEmpty, native.nowPlaying || native.audible else { return }
                    self.updateNativeSource(playing: true, web: web, support: native)
                }
            } else if self.sessions.first?.id == self.nativeID {
                if !playing && playback == .none && !native.nowPlaying { self.remove(self.nativeID) }
                else { self.updateNativeSource(playing: playing, web: web, support: native) }
            } else if self.sessions.count == 1, let source = self.sessions.first, self.canUseNativeControl(source) {
                self.readNativeMetadata(for: source.id, support: native)
            }
        }
    }

    private func updateNativeSource(playing: Bool, web: WKWebView, support: BendMediaSupport) {
        let old = sessions.first
        let started = playing && old?.playing != true
        let site = web.url?.host ?? "Media"
        sessions = [MediaSessionState(id: nativeID, playerID: nativeID, title: old?.title ?? web.title ?? site,
            artist: old?.artist ?? "", site: site, playing: playing,
            playbackRevision: (old?.playbackRevision ?? 0) + (started ? 1 : 0),
            actions: ["play", "pause"], timeline: nil, audible: support.audible)]
        if playing && support.audible && (started || old?.audible != true) { playbackFocus?.claim(self) }
        readNativeMetadata(for: nativeID, support: support)
    }

    private func readNativeMetadata(for id: String, support: BendMediaSupport) {
        let revision = nativeRevision
        let previous = sessions.first
        support.readMetadata { [weak self] title, artist in
            guard let self, self.nativeRevision == revision, self.native === support,
                  self.sessions.count == 1, self.sessions[0].id == id, self.sessions[0] == previous else { return }
            let title = Self.clean(title)
            guard !title.isEmpty else { return }
            var state = self.sessions[0]
            state.title = title; state.artist = Self.clean(artist)
            if state != self.sessions[0] { self.sessions[0] = state }
        }
    }

    func refresh() async {
        for id in Array(frames.keys) { await refresh(id) }
    }

    func refresh(_ id: String) async {
        if id == nativeID { nativeStateChanged(); return }
        guard let webView, let frame = frames[id] else { return }
        let epoch = generation
        let valid = await evaluate("return window.__bendMedia?.refresh(documentID) ?? false",
            arguments: ["documentID": id], frame: frame, web: webView, timeout: .seconds(2))
        if !valid && generation == epoch && !Task.isCancelled { remove(id) }
    }

    func send(_ action: String, to state: MediaSessionState, value: Double = 0) async -> Bool {
        guard Self.actions.contains(action), state.actions.contains(action), value.isFinite,
              sessions.contains(where: { $0.id == state.id && $0.playerID == state.playerID }),
              let webView else { return false }
        let epoch = generation
        if action == "play" || action == "pause", canUseNativeControl(state), let native {
            let handled = await control(native, playing: action == "play")
            guard generation == epoch, !Task.isCancelled,
                  sessions.contains(where: { $0.id == state.id && $0.playerID == state.playerID }) else { return false }
            if handled { nativeStateChanged(); return true }
            if state.id == nativeID, action == "pause" {
                // An audible pane need not have an elected Now Playing session.
                await webView.pauseAllMediaPlayback()
                guard generation == epoch else { return false }
                nativeStateChanged()
                return true
            }
        }
        guard let frame = frames[state.id] else { return false }
        if action == "seekto" {
            guard let timeline = state.timeline, (0...timeline.duration).contains(value) else { return false }
        }
        let result = await evaluate(
            "return await window.__bendMedia?.command(documentID, playerID, action, value, videoID) ?? false",
            arguments: ["documentID": state.id, "playerID": state.playerID, "action": action, "value": value, "videoID": state.videoID ?? ""],
            frame: frame, web: webView, timeout: .seconds(5))
        guard generation == epoch else { return false }
        if !result && !state.playing { await refresh(state.id) }
        return result
    }

    func sidebarFrame(for state: MediaSessionState) -> WKFrameInfo? { frames[state.id] }

    func presentSidebarVideo(_ state: MediaSessionState, token: String) async -> Bool {
        guard let frame = frames[state.id], let video = state.videoID, let webView else { return false }
        let epoch = generation
        let shown = await evaluate("return window.__bendMedia?.presentSidebar(documentID, playerID, videoID, token) ?? false",
            arguments: ["documentID": state.id, "playerID": state.playerID, "videoID": video, "token": token],
            frame: frame, web: webView, timeout: .seconds(3))
        guard shown, generation == epoch, !Task.isCancelled else { return false }
        if frame.isMainFrame { return true }
        // Cross-origin frames may inspect window identity, never parent DOM or media URLs.
        guard let index = try? await webView.callAsyncJavaScript("""
            if (parent !== top) return -1;
            for (let i=0; i<parent.length; i++) if (parent.frames[i] === window) return i;
            return -1;
            """, arguments: [:], in: frame, contentWorld: .page) as? Int, index >= 0 else { return false }
        let routed = try? await webView.callAsyncJavaScript("return await window.__bendMedia?.presentSidebarFrame(index, token)",
            arguments: ["index": index, "token": token], in: nil, contentWorld: .page) as? Bool
        return routed == true && generation == epoch && !Task.isCancelled
    }

    private func evaluate(_ script: String, arguments: [String: Any], frame: WKFrameInfo,
                          web: WKWebView, timeout: Duration) async -> Bool {
        await withCheckedContinuation { continuation in
            let completion = MediaEvaluationCompletion(continuation)
            completion.timeout = Task { @MainActor in
                do { try await Task.sleep(for: timeout) } catch { return }
                completion.finish(false)
            }
            web.callAsyncJavaScript(script, arguments: arguments, in: frame, in: .page) { result in
                completion.finish((try? result.get()) as? Bool == true)
            }
        }
    }
}

@MainActor
private final class MediaEvaluationCompletion {
    private var continuation: CheckedContinuation<Bool, Never>?
    var timeout: Task<Void, Never>?
    init(_ continuation: CheckedContinuation<Bool, Never>) { self.continuation = continuation }
    func finish(_ value: Bool) {
        guard let continuation else { return }
        self.continuation = nil
        timeout?.cancel(); timeout = nil
        continuation.resume(returning: value)
    }
}
