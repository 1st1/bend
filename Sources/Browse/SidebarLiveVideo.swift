import AppKit
import SwiftUI
import WebKit

struct SidebarLiveVideo: NSViewRepresentable {
    let page: PageController
    let state: MediaSessionState
    let onReturn: () -> Void

    func makeNSView(context: Context) -> SidebarLiveVideoHost {
        SidebarLiveVideoHost(page: page, state: state, onReturn: onReturn)
    }
    func updateNSView(_ host: SidebarLiveVideoHost, context: Context) { host.update(state) }
    static func dismantleNSView(_ host: SidebarLiveVideoHost, coordinator: ()) { host.stop() }
}

/// Loan the mounted web view, not its media URL or pixels. Only the normal
/// pane host may lend it, and only that host may take it back on teardown.
@MainActor
final class SidebarLiveVideoHost: NSView {
    private weak var page: PageController?
    private weak var home: WebSurfaceHost?
    private weak var web: FocusWebView?
    private var state: MediaSessionState
    private let onReturn: () -> Void
    private var token: String?
    private var sourceFrame: WKFrameInfo?
    private var request: Task<Void, Never>?
    private var placeholder: NSHostingView<SidebarVideoPlaceholder>?
    private let status = NSTextField(labelWithString: "Opening video…")

    init(page: PageController, state: MediaSessionState, onReturn: @escaping () -> Void) {
        self.page = page; self.state = state; self.onReturn = onReturn
        super.init(frame: .zero)
        wantsLayer = true; layer?.backgroundColor = NSColor.black.cgColor; clipsToBounds = true
        status.textColor = .white; status.alignment = .center
        status.font = .systemFont(ofSize: 11)
        addSubview(status)
    }

    required init?(coder: NSCoder) { return nil }
    private func returnToPane() { stop(); onReturn() }
    // Consume input in the video rectangle; returning nil lets it fall through
    // to the tab list or window drag area underneath the mini-player.
    override func hitTest(_ point: NSPoint) -> NSView? { super.hitTest(point) == nil ? nil : self }
    override var mouseDownCanMoveWindow: Bool { false }
    override func mouseDown(with event: NSEvent) {}
    override func rightMouseDown(with event: NSEvent) {}
    override func otherMouseDown(with event: NSEvent) {}
    override func mouseDragged(with event: NSEvent) {}
    override func scrollWheel(with event: NSEvent) {}
    override func magnify(with event: NSEvent) {}
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        guard window != nil else { stop(); return }
        if token == nil { present() }
    }

    func update(_ next: MediaSessionState) {
        guard next.id != state.id || next.videoID != state.videoID || next.playerID != state.playerID else { return }
        state = next
        guard window != nil else { return }
        request?.cancel()
        if let web, let token { Self.release(web, frame: sourceFrame, token: token) }
        present()
    }

    private func present() {
        guard let page else { return }
        let state = self.state
        let web = page.webView, token = UUID().uuidString
        let frame = page.media.sidebarFrame(for: state)
        sourceFrame = frame
        self.web = web; self.token = token
        request = Task { @MainActor [weak self] in
            guard let self else { return }
            let borrowed = web.superview === self
            guard let home = borrowed ? self.home : web.superview as? WebSurfaceHost, home.window === window,
                  await page.media.presentSidebarVideo(state, token: token),
                  self.token == token, page.webView === web, web.superview === (borrowed ? self : home),
                  window != nil, home.window === window else {
                Self.release(web, frame: frame, token: token)
                guard self.token == token else { return }
                status.stringValue = "Video unavailable in sidebar"
                if borrowed { returnToPane() }
                return
            }
            if borrowed { return }
            self.home = home
            let notice = NSHostingView(rootView: SidebarVideoPlaceholder { [weak self] in self?.returnToPane() })
            notice.sizingOptions = []
            notice.frame = home.bounds
            notice.autoresizingMask = [.width, .height]
            home.addSubview(notice, positioned: .below, relativeTo: web)
            placeholder = notice
            addSubview(web)
            web.frame = bounds
            web.autoresizingMask = [.width, .height]
            if #available(macOS 26, *) { web.obscuredContentInsets = NSEdgeInsets() }
        }
    }

    override func layout() {
        super.layout()
        if let web, web.superview === self, web.frame != bounds { web.frame = bounds }
        status.frame = NSRect(x: 0, y: bounds.midY - 8, width: bounds.width, height: 16)
    }

    override func willRemoveSubview(_ subview: NSView) {
        super.willRemoveSubview(subview)
        // Pane transfers and WebView replacement may reclaim the view first.
        guard subview === web, let token else { return }
        Task { @MainActor [weak self] in
            guard let self, self.token == token, web?.superview !== self else { return }
            returnToPane()
        }
    }

    func stop() {
        request?.cancel(); request = nil
        placeholder?.removeFromSuperview(); placeholder = nil
        if let web, let token {
            Self.release(web, frame: sourceFrame, token: token)
            if web.superview === self {
                home?.restoreAfterDrag(web)
                if web.superview === self { web.removeFromSuperview() }
            }
        }
        token = nil; sourceFrame = nil; home = nil; web = nil
    }

    private static func release(_ web: WKWebView, frame: WKFrameInfo?, token: String) {
        if let frame, !frame.isMainFrame {
            web.callAsyncJavaScript("window.__bendMedia?.releaseSidebar(token)", arguments: ["token": token],
                                    in: frame, in: .page, completionHandler: nil)
        }
        web.callAsyncJavaScript("window.__bendMedia?.releaseSidebar(token)", arguments: ["token": token],
                                in: nil, in: .page, completionHandler: nil)
    }
}

private struct SidebarVideoPlaceholder: View {
    let bringBack: () -> Void

    var body: some View {
        ViewThatFits(in: .vertical) {
            VStack(spacing: 16) {
                Image(systemName: "pip")
                    .font(.system(size: 56, weight: .light))
                    .foregroundStyle(.secondary)
                    .accessibilityHidden(true)
                Text("This video is playing in the sidebar.")
                    .font(.headline).foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                returnButton
            }.fixedSize(horizontal: false, vertical: true)
            returnButton
        }
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var returnButton: some View {
        Button(action: bringBack) {
            Label("Return to Tab", systemImage: "pip.exit")
                .padding(.horizontal, 5)
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
        .accessibilityLabel("Return video to this tab")
    }
}
