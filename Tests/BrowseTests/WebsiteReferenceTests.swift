import AppKit
import SwiftUI
import ScreenCaptureKit
import Testing
import BrowseCore
@testable import Browse

// Opt-in reference renderer for a macOS test desktop.
@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_WEBSITE_REFERENCES"] != nil))
@MainActor func websiteNativeReferences() async throws {
    _ = NSApplication.shared
    NSApp.appearance = NSAppearance(named: .darkAqua)
    let output = URL(fileURLWithPath: try #require(ProcessInfo.processInfo.environment["BEND_WEBSITE_REFERENCES"]))
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let store = BrowserStore(sessionFile: root.appendingPathComponent("session.json"), persistentExtensions: false)
    defer { store.stopWindow(); try? FileManager.default.removeItem(at: root) }
    try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
    let background = NSColor(srgbRed: 32/255, green: 33/255, blue: 36/255, alpha: 1)
    func capture(_ name: String, _ view: NSView, width: CGFloat, height: CGFloat) async throws {
        let bounds = NSRect(x: 0, y: 0, width: width, height: height)
        let window = NSWindow(contentRect: bounds, styleMask: [.borderless], backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: .darkAqua); window.isReleasedWhenClosed = false
        let container = NSView(frame: bounds); container.wantsLayer = true; container.layer?.backgroundColor = background.cgColor
        window.contentView = container; container.addSubview(view); view.frame = bounds
        window.setFrameOrigin(NSPoint(x: 80, y: 100)); window.orderFront(nil)
        defer { window.close() }
        for _ in 0..<3 { container.layoutSubtreeIfNeeded(); try await Task.sleep(for: .milliseconds(35)) }
        // The AppKit cell draws directly into a 2× bitmap even on a 1× VM.
        // SwiftUI hosting views instead need WindowServer's composited layers.
        if view is NSTableCellView {
            let bitmap = try #require(NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(width * 2),
                pixelsHigh: Int(height * 2), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0))
            bitmap.size = bounds.size
            container.cacheDisplay(in: bounds, to: bitmap)
            try #require(bitmap.representation(using: .png, properties: [:])).write(to: output.appendingPathComponent(name + ".png"))
            return
        }
        let windows = try await SCShareableContent.currentProcess.windows
        let target = try #require(windows.first { $0.windowID == window.windowNumber })
        let config = SCStreamConfiguration()
        config.width = Int(width * 2); config.height = Int(height * 2)
        config.showsCursor = false; config.ignoreShadowsSingleWindow = true
        let cg = try await SCScreenshotManager.captureImage(contentFilter: SCContentFilter(desktopIndependentWindow: target), configuration: config)
        let bitmap = NSBitmapImageRep(cgImage: cg)
        try #require(bitmap.representation(using: .png, properties: [:])).write(to: output.appendingPathComponent(name + ".png"))
    }
    let tab = BrowserTab(title: "Field notes", pages: [Page(address: "https://field.example/notes")])
    let row = NSHostingView(rootView: SidebarTabRow(store: store, tab: tab).preferredColorScheme(.dark))
    try await capture("sidebar-row", row, width: 236, height: Chrome.sidebarTabHeight)
    store.session.favorites = ["Atlas", "Field", "Studio"].map { SidebarFavorite(address: "https://\($0.lowercased()).example", title: $0) }
    let grid = NSHostingView(rootView: SidebarFavorites(store: store).preferredColorScheme(.dark))
    try await capture("favorites", grid, width: 236, height: 44)
    let cell = PopupResultCell()
    cell.configure(image: NSImage(systemSymbolName: "rectangle.split.2x1", accessibilityDescription: nil), hasFavicon: false,
                   title: "Split Right", detail: "Open a page beside this pane")
    cell.setSelected(false)
    try await capture("popup-row", cell, width: 420, height: PopupLayout.rowHeight)
    let pageIDs = (0..<3).map { _ in UUID() }
    let layout = PaneLayout.split(id: UUID(), axis: .horizontal, fraction: 0.5, first: .pane(pageIDs[0]), second:
        .split(id: UUID(), axis: .vertical, fraction: 0.5, first: .pane(pageIDs[1]), second: .pane(pageIDs[2])))
    let size = CGSize(width: 900, height: 560)
    let rects = PaneGeometry(layout: layout, viewport: size).panes.map { [$0.frame.minX, $0.frame.minY, $0.frame.width, $0.frame.height] }
    let metrics: [String: Any] = ["sidebarWidth": BrowserStore.defaultSidebarWidth, "chatWidth": BrowserStore.defaultChatWidth,
        "tabHeight": Chrome.sidebarTabHeight, "tabSpacing": Chrome.sidebarTabSpacing, "paneGap": Chrome.paneInset,
        "headerHeight": Chrome.paneHeaderHeight, "popupRowHeight": PopupLayout.rowHeight, "viewport": [size.width,size.height], "panes": rects]
    try JSONSerialization.data(withJSONObject: metrics, options: [.prettyPrinted,.sortedKeys]).write(to: output.appendingPathComponent("geometry.json"))
    try await captureWorkspaceWindows(output: output, store: store)
}

/// Capture WindowServer's composited output, including native toolbar buttons and
/// glass. A view bitmap can't reproduce either the window frame or backdrop sampling.
@MainActor private func captureWorkspaceWindows(output: URL, store: BrowserStore) async throws {
    let first = BrowserTab()
    let reading = BrowserTab(title: "Reading list", pages: [Page(address: "about:blank")])
    let movie = BrowserTab(title: "Screening room", pages: [Page(address: "about:blank")])
    let tabs = [first, reading, movie]
    store.session.workspaces = [Workspace(name: "Tabs", tabs: tabs)]
    store.session.selectedTab = first.id
    store.session.favorites = ["Atlas", "Log", "Guide"].map {
        SidebarFavorite(address: "https://\($0.lowercased()).example", title: $0)
    }
    let context = BrowserWindowSession(id: "web-reference-\(UUID())", store: store)
    let window = context.window
    // Fit even the disposable VM's 1024-point display; AppKit constrains
    // oversized windows, leaving transparent padding in a fixed-size capture.
    let frame = NSRect(x: 8, y: 58, width: 1000, height: 620)
    let backing = NSWindow(contentRect: frame.insetBy(dx: -60, dy: -60), styleMask: .borderless,
                           backing: .buffered, defer: false)
    backing.backgroundColor = NSColor(srgbRed: 0.32, green: 0.36, blue: 0.39, alpha: 1)
    backing.isReleasedWhenClosed = false
    backing.orderFront(nil)
    window.setFrame(frame, display: true)
    let previousApp = NSWorkspace.shared.frontmostApplication
    NSApp.setActivationPolicy(.regular)
    let keepAlive = Timer(timeInterval: 60, repeats: true) { _ in }
    RunLoop.main.add(keepAlive, forMode: .common)
    defer { keepAlive.invalidate() }
    NSApp.activate(ignoringOtherApps: true)
    window.makeKeyAndOrderFront(nil)
    defer {
        window.orderOut(nil); backing.close()
        if NSApp.isActive { previousApp?.activate(options: []) }
    }

    func capture(_ name: String) async throws {
        window.displayIfNeeded()
        // Swift Testing drives the main actor but not NSApplication.run().
        // WindowServer delivers key/activation changes through the event queue.
        let key = window.childWindows?.last(where: { $0.isVisible && $0.canBecomeKey }) ?? window
        func requireKey() throws {
            try #require(NSApp.isActive && NSWorkspace.shared.frontmostApplication?.processIdentifier == getpid(),
                         "Bend must be the foreground application for \(name)")
            try #require(key.isKeyWindow, "Expected the Bend window or its current popup to be key for \(name)")
        }
        key.makeKeyAndOrderFront(nil)
        for _ in 0..<32 {
            while let event = NSApp.nextEvent(matching: .appKitDefined, until: .distantPast, inMode: .default, dequeue: true) {
                NSApp.sendEvent(event)
            }
            try await Task.sleep(for: .milliseconds(25))
        }
        try requireKey()
        let contents = try await SCShareableContent.currentProcess
        let target = try #require(contents.windows.first { $0.windowID == window.windowNumber })
        let config = SCStreamConfiguration()
        let margin: CGFloat = name == "wallpaper" ? 8 : 0
        config.width = Int(frame.width + margin * 2) * 2; config.height = Int(frame.height + margin * 2) * 2
        config.showsCursor = false
        config.includeChildWindows = true
        let display = try #require(contents.displays.first { $0.frame.contains(target.frame) })
        let ids = [backing.windowNumber, window.windowNumber] + (window.childWindows ?? []).map(\.windowNumber)
        let filter = SCContentFilter(display: display, including: contents.windows.filter { ids.contains(Int($0.windowID)) })
        config.sourceRect = target.frame.offsetBy(dx: -display.frame.minX, dy: -display.frame.minY).insetBy(dx: -margin, dy: -margin)
        let cg = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
        try requireKey()
        if margin > 0 {
            let shadow = NSBitmapImageRep(cgImage: cg)
            try #require(shadow.representation(using: .png, properties: [:])).write(to: output.appendingPathComponent("active-frame.png"))
        }
        let image = NSBitmapImageRep(cgImage: try #require(cg.cropping(to: CGRect(x: margin*2, y: margin*2,
            width: frame.width*2, height: frame.height*2))))
        try #require(image.representation(using: .png, properties: [:])).write(to: output.appendingPathComponent("window-\(name).png"))
    }
    try await capture("start")
    context.addressPanel.showCommands(for: first.focusedPane) {
        [PopupCommand(id: "split", title: "Split Right", detail: "Open a page beside this pane", icon: "rectangle.split.2x1", perform: {}),
         PopupCommand(id: "below", title: "Split Below", detail: "Stack another page below this pane", icon: "rectangle.split.1x2", perform: {})]
    }
    func editable(_ v: NSView) -> NSTextField? {
        if let f = v as? NSTextField, f.isEditable { return f }
        return v.subviews.lazy.compactMap(editable).first
    }
    let field = try #require(window.childWindows?.first(where: context.addressPanel.owns)?.contentView.flatMap(editable))
    field.stringValue = "Split"
    context.addressPanel.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification, object: field))
    try await capture("commands")
    context.addressPanel.dismiss(restoreFocus: true)
    context.addressPanel.show(for: first.focusedPane)
    field.stringValue = "What's new"
    context.addressPanel.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification, object: field))
    try await capture("address")
    context.addressPanel.dismiss(restoreFocus: true)
    let page = store.controller(for: reading.pages[0])
    let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    let edition = try String(contentsOf: root.appendingPathComponent("website/src/reading-list.html"), encoding: .utf8)
    store.select(reading.id)
    page.webView.loadHTMLString(edition, baseURL: URL(string: "https://field.example/library"))
    for _ in 0..<100 where page.webView.title != "Reading list" { try await Task.sleep(for: .milliseconds(40)) }
    try #require(page.webView.title == "Reading list")
    try await capture("reading")
    // Same desktop crop as the web comparison: 60 points of wallpaper around
    // the 1000×620 window. Keep the real window, WKWebView, and sidebar mounted.
    let photo = try #require(NSImage(contentsOf: root.appendingPathComponent("website/public/golden-gate.jpg")))
    let wallpaper = NSView(frame: NSRect(origin: .zero, size: backing.frame.size))
    wallpaper.wantsLayer = true
    wallpaper.layer?.contents = photo
    wallpaper.layer?.contentsGravity = .resizeAspectFill
    wallpaper.layer?.masksToBounds = true
    backing.contentView = wallpaper
    try await capture("wallpaper")
    // Capture an opaque calibration too, using existing Appearance controls.
    let priorHeader = store.paneHeaderGlass, priorWindow = store.windowGlass
    store.select(first.id)
    store.windowGlass = GlassAppearance(darkening: 1)
    store.paneHeaderGlass = GlassAppearance(solidColor: .init(red: 0.18, green: 0.18, blue: 0.18))
    try await capture("opaque")
    store.windowGlass = priorWindow
    store.paneHeaderGlass = priorHeader
    backing.contentView = NSView()
    let screen = store.controller(for: movie.pages[0])
    screen.webView.loadHTMLString("<title>Screening room</title>", baseURL: URL(string: "https://studio.example/screening"))
    for _ in 0..<100 where screen.webView.title != "Screening room" { try await Task.sleep(for: .milliseconds(40)) }
    store.select(first.id)
    context.cycleRecentTabs(backward: false)
    try await capture("recent")
    store.cancelTabCycle()
    store.showChat()
    try await capture("chat")
    store.openChats.remove(first.id)
    store.openPane(address: "bend://start", toRightOf: first.focusedPane)
    try await capture("split")
    store.closePane(store.selectedTab.focusedPane)
    let controller = PageController(address: "bend://start")
    store.mediaCoordinator.register(movie.focusedPane, controller: controller.media)
    defer { store.mediaCoordinator.unregister(movie.focusedPane); controller.media.detach(); controller.webView.stopLoading() }
    controller.webView.loadHTMLString("""
        <title>Screening room</title><script>
        navigator.mediaSession.metadata = new MediaMetadata({title:'Ridgeline',artist:'Moving studies'});
        navigator.mediaSession.setPositionState({duration:8,position:0});
        navigator.mediaSession.setActionHandler('play',()=>{});
        navigator.mediaSession.setActionHandler('pause',()=>{});
        navigator.mediaSession.playbackState='playing';
        </script>
        """, baseURL: URL(string: "https://studio.example/screening"))
    for _ in 0..<100 where store.mediaCoordinator.selected == nil { try await Task.sleep(for: .milliseconds(40)) }
    try #require(store.mediaCoordinator.selected?.state.title == "Ridgeline")
    _ = try await controller.webView.evaluateJavaScript("navigator.mediaSession.playbackState='paused'; void 0")
    await controller.media.refresh()
    try await capture("player")
}
