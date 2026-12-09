import AppKit
import Combine
import WebKit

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
    let title: String
    let artist: String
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
    private var mainDocument: String?
    private var refreshTask: Task<Void, Never>?
    private var inactiveTasks: [String: Task<Void, Never>] = [:]
    private var qualificationTasks: [String: Task<Void, Never>] = [:]
    private var generation = 0
    private static let actions: Set<String> = ["play", "pause", "previoustrack", "nexttrack", "seekto", "bendPopOut"]

    func attach(to web: FocusWebView) {
        webView?.mediaController = nil
        reset()
        webView = web
        web.mediaController = self
    }

    func reset() {
        generation += 1
        refreshTask?.cancel(); refreshTask = nil
        inactiveTasks.values.forEach { $0.cancel() }; inactiveTasks.removeAll()
        qualificationTasks.values.forEach { $0.cancel() }; qualificationTasks.removeAll()
        frames.removeAll(); mainDocument = nil
        if !sessions.isEmpty { sessions = [] }
    }

    func detach() {
        webView?.mediaController = nil
        webView = nil
        reset()
    }

    private func remove(_ id: String) {
        inactiveTasks.removeValue(forKey: id)?.cancel()
        qualificationTasks.removeValue(forKey: id)?.cancel()
        frames.removeValue(forKey: id)
        if sessions.contains(where: { $0.id == id }) { sessions.removeAll { $0.id == id } }
        updateRefreshTask()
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
        updateRefreshTask()
        inactiveTasks[id] = Task { @MainActor [weak self] in
            do { try await Task.sleep(for: .seconds(2)) } catch { return }
            self?.remove(id)
        }
    }

    func receive(_ message: WKScriptMessage) {
        guard message.webView === webView,
              let body = message.body as? [String: Any], let id = body["documentID"] as? String,
              UUID(uuidString: id) != nil, let kind = body["kind"] as? String else { return }
        if kind == "hello" {
            if message.frameInfo.isMainFrame, mainDocument != id {
                reset(); mainDocument = id
            }
            return
        }
        if kind == "gone" { remove(id); return }
        guard kind == "state", let active = body["active"] as? Bool else { return }
        if message.frameInfo.isMainFrame, let mainDocument, mainDocument != id { return }
        qualificationTasks.removeValue(forKey: id)?.cancel()
        if !active {
            if body["durationFiltered"] as? Bool == true { remove(id) }
            else { markInactive(id) }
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
        frames[id] = message.frameInfo
        let previous = sessions.first { $0.id == id }
        if let index = sessions.firstIndex(where: { $0.id == id }) {
            if sessions[index] != state { sessions[index] = state }
        } else { sessions.append(state) }
        if state.playing && state.audible && (previous?.playing != true || previous?.audible != true || previous?.playbackRevision != state.playbackRevision) {
            playbackFocus?.claim(self)
        }
        updateRefreshTask()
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
            guard let frame = frames[state.id] else { continue }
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

    private func updateRefreshTask() {
        guard sessions.contains(where: \.playing) else {
            refreshTask?.cancel(); refreshTask = nil
            return
        }
        guard refreshTask == nil else { return }
        refreshTask = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(2)) } catch { return }
                guard let self else { return }
                for id in self.sessions.filter(\.playing).map(\.id) {
                    guard !Task.isCancelled else { return }
                    if self.sessions.contains(where: { $0.id == id && $0.playing }) { await self.refresh(id) }
                }
            }
        }
    }

    func refresh() async {
        for id in Array(frames.keys) { await refresh(id) }
    }

    func refresh(_ id: String) async {
        guard let webView, let frame = frames[id] else { return }
        let epoch = generation
        let valid = await evaluate("return window.__bendMedia?.refresh(documentID) ?? false",
            arguments: ["documentID": id], frame: frame, web: webView, timeout: .seconds(2))
        if !valid && generation == epoch && !Task.isCancelled { remove(id) }
    }

    func send(_ action: String, to state: MediaSessionState, value: Double = 0) async -> Bool {
        guard Self.actions.contains(action), state.actions.contains(action), value.isFinite,
              sessions.contains(where: { $0.id == state.id && $0.playerID == state.playerID }),
              let frame = frames[state.id], let webView else { return false }
        if action == "seekto" {
            guard let timeline = state.timeline, (0...timeline.duration).contains(value) else { return false }
        }
        let epoch = generation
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
