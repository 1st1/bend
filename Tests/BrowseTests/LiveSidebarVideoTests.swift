import AppKit
import WebKit
import Testing
@testable import Browse

// Opt-in: requires a live YouTube player, not just a reachable watch page.
@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_LIVE_YOUTUBE_SIDEBAR"] == "1"))
@MainActor func liveYouTubeSidebarMove() async throws {
    _ = NSApplication.shared
    let page = PageController(address: "https://www.youtube.com/watch?v=hlfz-9AfQgk",
                              configure: { $0.websiteDataStore = .nonPersistent() })
    let web = page.webView
    let root = NSView(frame: NSRect(x: 0, y: 0, width: 1120, height: 600))
    let home = WebSurfaceHost(frame: NSRect(x: 240, y: 0, width: 880, height: 600))
    let window = NSWindow(contentRect: root.frame, styleMask: [.titled], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false; window.contentView = root; root.addSubview(home)
    home.update(webView: web, topContentInset: 36)
    window.orderFront(nil)
    defer { page.media.detach(); web.stopLoading(); window.close() }
    for _ in 0..<80 {
        _ = try? await web.callAsyncJavaScript("const v=document.querySelector('video'); if(v){ v.muted=false; if(v.paused) v.play().catch(()=>{}); }",
                                               arguments: [:], in: nil, contentWorld: .page)
        if page.media.sessions.contains(where: { $0.playing && $0.videoID != nil }) { break }
        try await Task.sleep(for: .milliseconds(500))
    }
    let state = try #require(page.media.sessions.first { $0.videoID != nil && $0.playing })
    let before = try #require(try await web.evaluateJavaScript("window.originalVideo=document.querySelector('video'); originalVideo.currentTime") as? Double)
    let sidebar = SidebarLiveVideoHost(page: page, state: state, onReturn: {})
    sidebar.frame = NSRect(x: 0, y: 0, width: 240, height: 135)
    root.addSubview(sidebar)
    for _ in 0..<50 where web.superview !== sidebar { try await Task.sleep(for: .milliseconds(100)) }
    try #require(web.superview === sidebar)
    home.isHidden = true
    try await Task.sleep(for: .seconds(1.5))
    let report = try await web.evaluateJavaScript("""
        (() => {const v=originalVideo, r=v.getBoundingClientRect();return {same:v===document.querySelector('video'),
        playing:!v.paused,time:v.currentTime,width:r.width,height:r.height,x:r.x,y:r.y,viewport:innerWidth,
        isolated:v.matches(':popover-open') && getComputedStyle(v).visibility==='visible' &&
            getComputedStyle(v).pointerEvents==='none' && getComputedStyle(document.body).visibility==='hidden'};})()
        """) as? [String: Any]
    print("SIDEBAR_VIDEO: \(String(describing: report))")
    #expect(report?["same"] as? Bool == true && report?["playing"] as? Bool == true)
    #expect(report?["isolated"] as? Bool == true && (report?["time"] as? Double ?? 0) > before)
    #expect(abs((report?["width"] as? Double ?? 0) - 240) < 1 && abs((report?["height"] as? Double ?? 0) - 135) < 1)
    #expect(abs(report?["x"] as? Double ?? 999) < 1 && abs(report?["y"] as? Double ?? 999) < 1)
    home.isHidden = false
    sidebar.stop()
    #expect(web.superview === home)
    #expect(try await web.evaluateJavaScript("originalVideo===document.querySelector('video') && !originalVideo.paused && !originalVideo.hasAttribute('popover')") as? Bool == true)
}
