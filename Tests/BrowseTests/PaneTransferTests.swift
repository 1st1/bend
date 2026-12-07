import AppKit
import SwiftUI
import Testing
import WebKit
import BrowseCore
@testable import Browse

// @lat: [[lat.md/tests/pane-transfers-tests#Cross-tab native pane dragging]]
@Test(.serialized, arguments: SidebarSide.allCases) @MainActor
func crossTabPaneDragging(side: SidebarSide) async throws {
    guard #available(macOS 15.4, *) else { return }
    _ = NSApplication.shared
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("BrowseTransfer-\(UUID())")
    defer { try? FileManager.default.removeItem(at: root) }
    let server = try await ExtensionHTTPFixture.start()
    defer { server.listener.cancel() }
    let address = "http://127.0.0.1:\(server.port)/"
    let manager = ExtensionManager(root: root.appendingPathComponent("extensions"), persistent: false,
        websiteDataStore: .nonPersistent(), notifications: TestNotifications())
    manager.presentsWindows = false
    let store = BrowserStore(sessionFile: root.appendingPathComponent("session.json"), extensionManager: manager)
    store.sidebarSide = side
    let first = BrowserTab(pages: [Page(address: address)]), second = BrowserTab(pages: [Page(address: address)])
    let trailing = BrowserTab(title: "Trailing")
    let workspace = Workspace(name: "Test", tabs: [first, second, trailing])
    store.session.workspaces = [workspace]
    store.session.selectedTab = first.id
    let window = DragTrackingWindow(contentRect: NSRect(x: -10000, y: -10000, width: 1400, height: 850),
        styleMask: [.titled, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.titleVisibility = .hidden
    window.titlebarAppearsTransparent = true
    window.toolbarStyle = .unified
    window.toolbar = NSToolbar(identifier: "TransferTest")
    window.isMovableByWindowBackground = true
    let content = NSHostingView(rootView: BrowserView(store: store).ignoresSafeArea())
    if #available(macOS 26.0, *) {
        let glass = NSGlassEffectView()
        glass.style = .regular; glass.cornerRadius = 0; glass.contentView = content
        window.contentView = glass
    } else { window.contentView = content }
    window.makeKeyAndOrderFront(nil)
    defer { window.orderOut(nil); window.contentView = nil }
    func settle(_ count: Int = 6) async throws {
        for _ in 0..<count { content.layoutSubtreeIfNeeded(); try await Task.sleep(for: .milliseconds(50)) }
    }
    func descendants<T: NSView>(_ type: T.Type, _ view: NSView) -> [T] {
        (view as? T).map { [$0] } ?? view.subviews.flatMap { descendants(type, $0) }
    }
    func handle(_ page: UUID) throws -> PaneDragSourceView {
        try #require(descendants(PaneDragSourceView.self, content).first { $0.pageID == page && $0.onHover != nil && !$0.isHiddenOrHasHiddenAncestor })
    }
    func center(_ view: NSView) -> NSPoint { view.convert(NSPoint(x: view.bounds.midX, y: view.bounds.midY), to: nil) }
    try await settle()
    let pageID = first.pages[0].id
    let controller = try #require(store.existingController(for: pageID))
    let web = controller.webView
    for _ in 0..<40 {
        if (try? await web.evaluateJavaScript("document.body?.textContent.includes('Fixture')")) as? Bool == true { break }
        try await Task.sleep(for: .milliseconds(50))
    }
    _ = try await web.evaluateJavaScript("document.body.innerHTML='<input id=transfer value=retained>'; window.transferToken='alive'")
    let adapter = try #require(manager.tabs[pageID])
    #expect(store.existingController(for: second.pages[0].id) == nil)
    let source = try handle(pageID)
    let row = try #require(descendants(PaneSidebarTargetView.self, content).first { $0.destination == .tab(second.id) })
    // Leaving a row or cancelling before the hover delay must not switch tabs.
    try sendTransferMouse(.leftMouseDown, at: center(source), to: window)
    try sendTransferMouse(.leftMouseDragged, at: center(row), to: window)
    #expect(source.dragSurface?.sidebarTarget?.destination == row.destination)
    let previewRow = try #require(source.dragSurface?.sidebarRow)
    #expect(!previewRow.isHidden && previewRow.frame.height == Chrome.sidebarTabHeight)
    #expect(source.dragPreview?.panel.isVisible == false)
    source.cancelOperation(nil)
    #expect(previewRow.window == nil)
    try await settle(10)
    #expect(store.session.selectedTab == first.id)
    #expect(store.selectedTab.pages.count == 1)
    try sendTransferMouse(.leftMouseUp, at: center(row), to: window)
    // Hover an unvisited destination, then drop on its actual WebKit content.
    try sendTransferMouse(.leftMouseDown, at: center(source), to: window)
    try sendTransferMouse(.leftMouseDragged, at: center(row), to: window)
    try await settle(12)
    #expect(store.session.selectedTab == second.id)
    #expect(source.dragSurface != nil)
    let hostRow = try #require(descendants(PaneSidebarTargetView.self, content).first { $0.destination == .tab(first.id) })
    try sendTransferMouse(.leftMouseDragged, at: center(hostRow), to: window)
    #expect(source.dragSurface?.sidebarTarget == nil)
    try await settle(12)
    #expect(store.session.selectedTab == first.id)
    try sendTransferMouse(.leftMouseDragged, at: center(row), to: window)
    try await settle(12)
    #expect(store.session.selectedTab == second.id)
    let destinationWeb = try #require(store.existingController(for: second.pages[0].id)?.webView)
    let point = destinationWeb.convert(NSPoint(x: destinationWeb.bounds.width * 0.9, y: destinationWeb.bounds.midY), to: nil)
    try sendTransferMouse(.leftMouseDragged, at: point, to: window)
    #expect(source.dragSurface?.target?.pageID == second.pages[0].id)
    #expect(source.dragSurface?.target?.dropEdge == .right)
    #expect(source.dragSurface?.sidebarRow?.isHidden == true)
    #expect(source.dragPreview?.panel.isVisible == true)
    let firstReleaseCount = window.mouseUpCount
    try sendTransferMouse(.leftMouseUp, at: point, to: window)
    #expect(window.mouseUpCount == firstReleaseCount + 1)
    try await settle()
    #expect(source.dragSurface == nil)
    #expect(store.selectedTab.layout.paneIDs == [second.pages[0].id, pageID])
    #expect(!store.session.workspaces.flatMap(\.tabs).contains { $0.id == first.id })
    #expect(store.existingController(for: pageID) === controller)
    #expect(controller.webView === web)
    #expect(web.window === window && !web.isHiddenOrHasHiddenAncestor)
    #expect(try await web.evaluateJavaScript("window.transferToken") as? String == "alive")
    #expect(try await web.evaluateJavaScript("document.querySelector('#transfer').value") as? String == "retained")
    #expect(manager.tabs[pageID] === adapter)
    #expect(!store.canReopenClosed)
    // Reuse the same retained header through several same-tab drops. Unlike a
    // transfer, these don't replace its native mouse-tracking view.
    for (draggedID, edge) in [(pageID, PaneDropEdge.top), (second.pages[0].id, .left), (pageID, .bottom), (second.pages[0].id, .right)] {
        let repeatedSource = try handle(draggedID)
        let targetID = draggedID == pageID ? second.pages[0].id : pageID
        let targetWeb = draggedID == pageID ? destinationWeb : web
        let down = center(repeatedSource)
        let enter = try #require(NSEvent.enterExitEvent(with: .mouseEntered, location: down, modifierFlags: [],
            timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil,
            eventNumber: 1, trackingNumber: 1, userData: nil))
        repeatedSource.mouseEntered(with: enter)
        try await Task.sleep(for: .milliseconds(35))
        content.layoutSubtreeIfNeeded()
        let frameView = try #require(window.contentView?.superview)
        #expect(frameView.hitTest(frameView.convert(down, from: nil)) === repeatedSource)
        let pointInPage: NSPoint
        switch edge {
        case .top: pointInPage = NSPoint(x: targetWeb.bounds.midX, y: targetWeb.isFlipped ? 40 : targetWeb.bounds.height - 40)
        case .bottom: pointInPage = NSPoint(x: targetWeb.bounds.midX, y: targetWeb.isFlipped ? targetWeb.bounds.height - 40 : 40)
        case .left: pointInPage = NSPoint(x: 40, y: targetWeb.bounds.midY)
        case .right: pointInPage = NSPoint(x: targetWeb.bounds.width - 40, y: targetWeb.bounds.midY)
        }
        let drop = targetWeb.convert(pointInPage, to: nil)
        try sendTransferMouse(.leftMouseDown, at: down, to: window)
        try await settle(2)
        #expect(repeatedSource.mouseDownPoint == down)
        try sendTransferMouse(.leftMouseDragged, at: drop, to: window)
        #expect(repeatedSource.dragSurface?.target?.pageID == targetID)
        #expect(repeatedSource.dragSurface?.target?.dropEdge == edge)
        let releaseCount = window.mouseUpCount
        try sendTransferMouse(.leftMouseUp, at: drop, to: window)
        #expect(window.mouseUpCount == releaseCount + 1)
        try await settle()
        #expect(repeatedSource.dragSurface == nil)
        #expect(repeatedSource.mouseDownPoint == nil)
        #expect(store.selectedTab.layout.paneIDs == (edge.isBefore ? [draggedID, targetID] : [targetID, draggedID]))
    }
    // If a release is lost, the next press must reach a different pane and
    // start a new gesture instead of being swallowed by the old overlay.
    let abandoned = try handle(pageID)
    let replacement = try handle(second.pages[0].id)
    try sendTransferMouse(.leftMouseDown, at: center(abandoned), to: window)
    try sendTransferMouse(.leftMouseDragged, at: center(replacement), to: window)
    let abandonedSurface = try #require(abandoned.dragSurface)
    try sendTransferMouse(.leftMouseDown, at: center(replacement), to: window)
    #expect(abandoned.dragSurface == nil)
    #expect(abandonedSurface.superview == nil)
    #expect(replacement.mouseDownPoint != nil)
    let recoveryDrop = web.convert(NSPoint(x: 40, y: web.bounds.midY), to: nil)
    try sendTransferMouse(.leftMouseDragged, at: recoveryDrop, to: window)
    #expect(replacement.dragSurface?.target?.pageID == pageID)
    try sendTransferMouse(.leftMouseUp, at: recoveryDrop, to: window)
    try await settle()
    #expect(replacement.dragSurface == nil)
    #expect(store.selectedTab.layout.paneIDs == [second.pages[0].id, pageID])

    // Drag back into unused sidebar space to create a tab with the same page.
    try await settle()
    let moved = try handle(pageID)
    let splitHost = try #require(web.superview as? WebSurfaceHost)
    let splitFrame = web.convert(web.bounds, to: nil)
    let splitLayout = store.selectedTab.layout
    try sendTransferMouse(.leftMouseDown, at: center(moved), to: window)
    let sidebarPoint = NSPoint(x: side == .left ? 100 : content.bounds.width - 100, y: 100)
    try sendTransferMouse(.leftMouseDragged, at: sidebarPoint, to: window)
    #expect(moved.dragSurface?.sidebarTarget?.destination == .workspace(workspace.id))
    let detachingRow = try #require(moved.dragSurface?.sidebarRow)
    #expect(!detachingRow.isHidden && detachingRow.frame.contains(detachingRow.superview!.convert(sidebarPoint, from: nil)))
    #expect(moved.dragPreview?.panel.isVisible == false)
    #expect(store.selectedTab.pages.count == 2)
    try await settle()
    let canvas = try #require(descendants(MountedTabHost.self, content).first)
    #expect(web.superview !== splitHost && web.window === window)
    #expect(abs(web.frame.width - canvas.bounds.width) < 2)
    #expect(store.selectedTab.layout == splitLayout && store.zoomedPane == nil)
    #expect(try await web.evaluateJavaScript("document.querySelector('#transfer').value") as? String == "retained")
    let origin = try #require(descendants(PaneSidebarTargetView.self, content).first { $0.destination == .tab(second.id) })
    try sendTransferMouse(.leftMouseDragged, at: center(origin), to: window)
    try await settle()
    #expect(web.superview === splitHost)
    #expect(web.convert(web.bounds, to: nil) == splitFrame)
    let neighbor = destinationWeb.convert(NSPoint(x: 40, y: destinationWeb.bounds.midY), to: nil)
    try sendTransferMouse(.leftMouseDragged, at: neighbor, to: window)
    #expect(moved.dragSurface?.target?.pageID == second.pages[0].id)
    #expect(moved.dragSurface?.target?.dropEdge == .left)
    try sendTransferMouse(.leftMouseDragged, at: sidebarPoint, to: window)
    let trailingRow = try #require(descendants(PaneSidebarTargetView.self, content).first { $0.destination == .tab(trailing.id) })
    let gap = NSPoint(x: center(origin).x, y: (center(origin).y + center(trailingRow).y) / 2)
    try sendTransferMouse(.leftMouseDragged, at: gap, to: window)
    try await settle()
    #expect(store.tabReorderPreview.offsets[trailing.id] == 1)
    #expect(store.session.workspaces[0].tabs.map(\.id) == [second.id, trailing.id])
    let floatStart = detachingRow.frame
    let shifted = NSPoint(x: gap.x + 24, y: gap.y - 3)
    try sendTransferMouse(.leftMouseDragged, at: shifted, to: window)
    #expect(detachingRow.frame == floatStart.offsetBy(dx: 24, dy: 3))
    #expect(store.tabReorderPreview.offsets[trailing.id] == 1)
    try sendTransferMouse(.leftMouseUp, at: shifted, to: window)
    try await settle()
    #expect(store.selectedTab.id != second.id)
    #expect(store.session.workspaces[0].tabs.map(\.id) == [second.id, store.selectedTab.id, trailing.id])
    #expect(store.tabReorderPreview.offsets.isEmpty)
    #expect(store.zoomedPane == nil)
    #expect(store.selectedTab.pages.map(\.id) == [pageID])
    #expect(store.existingController(for: pageID) === controller)
    #expect(try await web.evaluateJavaScript("window.transferToken") as? String == "alive")
    #expect(manager.tabs[pageID] === adapter)
    #expect(store.session.isValid)
    #expect(!store.canReopenClosed)
    // A direct drop on a row also works before the delayed tab switch fires.
    let detachedID = store.selectedTab.id
    store.toggleZoom(pageID)
    try await settle()
    let detachedHandle = try handle(pageID)
    let destinationRow = try #require(descendants(PaneSidebarTargetView.self, content).first { $0.destination == .tab(second.id) })
    try sendTransferMouse(.leftMouseDown, at: center(detachedHandle), to: window)
    let ownRow = try #require(descendants(PaneSidebarTargetView.self, content).first { $0.destination == .tab(detachedID) })
    try sendTransferMouse(.leftMouseDragged, at: center(ownRow), to: window)
    #expect(detachedHandle.dragSurface?.sidebarTarget == nil)
    try sendTransferMouse(.leftMouseDragged, at: center(destinationRow), to: window)
    try sendTransferMouse(.leftMouseUp, at: center(destinationRow), to: window)
    try await settle(10)
    #expect(store.selectedTab.id == second.id)
    #expect(store.zoomedPane == nil)
    #expect(store.selectedTab.layout.paneIDs == [second.pages[0].id, pageID])
    #expect(!store.session.workspaces.flatMap(\.tabs).contains { $0.id == detachedID })
    #expect(try await web.evaluateJavaScript("window.transferToken") as? String == "alive")
    #expect(try await web.evaluateJavaScript("document.querySelector('#transfer').value") as? String == "retained")
    #expect(!store.canReopenClosed)
    store.save()
    let saved = try JSONDecoder().decode(BrowserSession.self, from: Data(contentsOf: root.appendingPathComponent("session.json")))
    #expect(saved.isValid)
    #expect(saved.selectedTab == store.selectedTab.id)

    // Join the whole source tab, preserving its internal layout and live pages.
    let sourceLayout = store.selectedTab.layout
    let joinDestination = BrowserTab(title: "Join destination")
    store.session.workspaces[0].tabs.append(joinDestination)
    try await settle()
    let tabHandle = try #require(descendants(TabDragSourceView.self, content).first { $0.tabID == second.id })
    let joinRow = try #require(descendants(PaneSidebarTargetView.self, content).first { $0.destination == .tab(joinDestination.id) })
    try sendTransferMouse(.leftMouseDown, at: center(tabHandle), to: window)
    try sendTransferMouse(.leftMouseDragged, at: center(joinRow), to: window)
    #expect(tabHandle.dragSurface?.placement == .join(tabID: joinDestination.id))
    try sendTransferMouse(.leftMouseUp, at: center(joinRow), to: window)
    try await settle()
    #expect(store.selectedTab.id == joinDestination.id)
    guard case .split(_, .horizontal, _, let left, let right, _) = store.selectedTab.layout else {
        Issue.record("Expected joined tab groups"); return
    }
    #expect(left == joinDestination.layout)
    #expect(right == sourceLayout)
    #expect(store.existingController(for: pageID) === controller)
    #expect(controller.webView === web)
    #expect(try await web.evaluateJavaScript("window.transferToken") as? String == "alive")
    #expect(try await web.evaluateJavaScript("document.querySelector('#transfer').value") as? String == "retained")
    #expect(manager.tabs[pageID] === adapter)
    #expect(!store.canReopenClosed)
    #expect(tabHandle.dragSurface == nil)
    #expect(!web.isHiddenOrHasHiddenAncestor)
    store.save()
    let joined = try JSONDecoder().decode(BrowserSession.self, from: Data(contentsOf: root.appendingPathComponent("session.json")))
    #expect(joined.isValid)
    #expect(joined.workspaces[0].tabs.last?.layout == store.selectedTab.layout)
}

@MainActor private final class DragTrackingWindow: BrowseWindow {
    var mouseUpCount = 0
    var forwardedMouseEvents = 0
    override func forwardToAppKit(_ event: NSEvent) {
        if [.leftMouseDown, .leftMouseDragged, .leftMouseUp].contains(event.type) { forwardedMouseEvents += 1 }
        super.forwardToAppKit(event)
    }
    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseUp { mouseUpCount += 1 }
        super.sendEvent(event)
    }
}

@MainActor private func sendTransferMouse(_ type: NSEvent.EventType, at point: NSPoint, to window: NSWindow) throws {
    let event = try #require(NSEvent.mouseEvent(with: type, location: point, modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 1, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1))
    NSApplication.shared.sendEvent(event)
}

// @lat: [[lat.md/tests/sidebar-tests#Native sidebar tab dragging]]
@Test @MainActor func nativeSidebarTabDragging() async throws {
    _ = NSApplication.shared
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("BrowseTabDrag-\(UUID())")
    defer { try? FileManager.default.removeItem(at: root) }
    let store = BrowserStore(sessionFile: root.appendingPathComponent("session.json"), persistentExtensions: false)
    let tabs = [BrowserTab(title: "First"), BrowserTab(title: "Second"), BrowserTab(title: "Third")]
    store.session.workspaces = [Workspace(name: "Tabs", tabs: tabs)]
    store.session.selectedTab = tabs[1].id
    let window = DragTrackingWindow(contentRect: NSRect(x: -10000, y: -10000, width: 1100, height: 800),
        styleMask: [.titled, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true
    window.toolbarStyle = .unified; window.toolbar = NSToolbar(identifier: "TabReorderTest")
    window.isMovableByWindowBackground = true
    let host = NSHostingView(rootView: BrowserView(store: store).ignoresSafeArea())
    if #available(macOS 26.0, *) {
        let glass = NSGlassEffectView(); glass.style = .regular; glass.contentView = host
        window.contentView = glass
    } else { window.contentView = host }
    window.orderFront(nil)
    defer { window.orderOut(nil); window.contentView = nil }
    func settle() async throws {
        for _ in 0..<3 { host.layoutSubtreeIfNeeded(); try await Task.sleep(for: .milliseconds(50)) }
    }
    func descendants<T: NSView>(_ type: T.Type, _ view: NSView) -> [T] {
        (view as? T).map { [$0] } ?? view.subviews.flatMap { descendants(type, $0) }
    }
    func row(_ id: UUID) throws -> PaneSidebarTargetView {
        try #require(descendants(PaneSidebarTargetView.self, host).first { $0.destination == .tab(id) })
    }
    func point(_ id: UUID, below: Bool = false) throws -> NSPoint {
        let row = try row(id)
        let y = below ? (row.isFlipped ? row.bounds.maxY - 3 : row.bounds.minY + 3) : row.bounds.midY
        return row.convert(NSPoint(x: 60, y: y), to: nil)
    }
    try await settle()
    let frame = window.frame
    let down = try point(tabs[0].id)
    var up = try point(tabs[2].id, below: true)
    up.y -= 120 // Empty sidebar space below the final row.
    try sendTransferMouse(.leftMouseDown, at: down, to: window)
    try sendTransferMouse(.leftMouseDragged, at: up, to: window)
    try await settle()
    #expect(store.session.workspaces[0].tabs.map(\.id) == tabs.map(\.id))
    #expect(store.tabReorderPreview.offsets[tabs[1].id] == -1)
    #expect(store.tabReorderPreview.offsets[tabs[2].id] == -1)
    #expect(store.tabReorderPreview.draggedID == tabs[0].id)
    #expect(store.session.selectedTab == tabs[0].id)
    let handles = descendants(TabDragSourceView.self, host)
    func visualCenter(_ id: UUID) throws -> CGFloat {
        let handle = try #require(handles.first { $0.tabID == id })
        return handle.convert(NSPoint(x: handle.bounds.midX, y: handle.bounds.midY), to: nil).y
    }
    let draggedHandle = try #require(handles.first { $0.tabID == tabs[0].id })
    let surface = try #require(draggedHandle.dragSurface)
    let preview = try #require(surface.floatingRow)
    #expect(preview.superview === surface)
    #expect(abs(preview.convert(preview.bounds, to: nil).midY - up.y) < 2)
    let sidebarEdge = try row(tabs[2].id).convert(row(tabs[2].id).bounds, to: nil).maxX
    let nearEdge = NSPoint(x: sidebarEdge - 2, y: up.y)
    try sendTransferMouse(.leftMouseDragged, at: nearEdge, to: window)
    let visible = preview.convert(preview.bounds.intersection(preview.visibleRect), to: nil)
    #expect(visible.maxX > sidebarEdge + 20)
    #expect(abs(visible.width - preview.bounds.width) < 1)
    // The native row position updates on the display clock after SwiftUI starts its animation.
    for _ in 0..<50 {
        if abs(try visualCenter(tabs[1].id) - down.y) < 2 { break }
        host.layoutSubtreeIfNeeded()
        try await Task.sleep(for: .milliseconds(20))
    }
    let neighborCenter = try visualCenter(tabs[1].id)
    #expect(abs(neighborCenter - down.y) < 2, "Expected neighbor at \(down.y), got \(neighborCenter)")
    let releases = window.mouseUpCount
    try sendTransferMouse(.leftMouseUp, at: up, to: window)
    try await settle()
    #expect(store.session.workspaces[0].tabs.map(\.id) == [tabs[1].id, tabs[2].id, tabs[0].id])
    #expect(store.session.selectedTab == tabs[0].id)
    #expect(window.mouseUpCount == releases + 1)
    #expect(window.frame == frame)
    let source = try #require(descendants(TabDragSourceView.self, host).first { $0.tabID == tabs[0].id })
    #expect(source.mouseDownPoint == nil)
    #expect(source.dragSurface == nil)
    // Repeat in the opposite direction using the same native source view.
    let firstRow = try row(tabs[1].id)
    let above = firstRow.convert(NSPoint(x: 60, y: firstRow.isFlipped ? 3 : firstRow.bounds.height - 3), to: nil)
    let secondDown = try point(tabs[0].id)
    try sendTransferMouse(.leftMouseDown, at: secondDown, to: window)
    for offset in [0.0, 2, 4, 2, 0] {
        try sendTransferMouse(.leftMouseDragged, at: NSPoint(x: above.x + offset, y: above.y), to: window)
        #expect(source.dragSurface?.placement == .reorder(tabID: tabs[1].id, after: false))
    }
    try sendTransferMouse(.leftMouseUp, at: above, to: window)
    try await settle()
    #expect(store.session.workspaces[0].tabs.map(\.id) == tabs.map(\.id))
    #expect(store.session.selectedTab == tabs[0].id)
    #expect(source.dragSurface == nil)
    // Escape and releasing outside all drop targets leave the order unchanged.
    for cancel in [true, false] {
        try sendTransferMouse(.leftMouseDown, at: try point(tabs[0].id), to: window)
        try sendTransferMouse(.leftMouseDragged, at: try point(tabs[2].id, below: true), to: window)
        #expect(source.dragSurface != nil)
        if cancel {
            let escape = try #require(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [],
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                context: nil, characters: "\u{1b}", charactersIgnoringModifiers: "\u{1b}", isARepeat: false, keyCode: 53))
            NSApplication.shared.sendEvent(escape)
            #expect(source.dragSurface == nil)
        }
        let outside = NSPoint(x: -30, y: 300)
        try sendTransferMouse(.leftMouseDragged, at: outside, to: window)
        #expect(source.dragSurface?.placement == nil)
        try sendTransferMouse(.leftMouseUp, at: outside, to: window)
        try await settle()
        #expect(source.dragSurface == nil)
        #expect(store.session.workspaces[0].tabs.map(\.id) == tabs.map(\.id))
        #expect(store.session.selectedTab == tabs[0].id)
    }
    // Tab overlays also cannot block the next click when a release is lost.
    try sendTransferMouse(.leftMouseDown, at: try point(tabs[0].id), to: window)
    try sendTransferMouse(.leftMouseDragged, at: try point(tabs[2].id), to: window)
    #expect(source.dragSurface != nil)
    // Plain clicks still select; close controls stay outside the drag handle.
    let click = try point(tabs[2].id)
    try sendTransferMouse(.leftMouseDown, at: click, to: window)
    try sendTransferMouse(.leftMouseDragged, at: NSPoint(x: click.x + 2, y: click.y), to: window)
    try sendTransferMouse(.leftMouseUp, at: click, to: window)
    try await settle()
    #expect(store.session.selectedTab == tabs[2].id)
    #expect(source.dragSurface == nil)
    let closeRow = try row(tabs[2].id)
    let close = closeRow.convert(NSPoint(x: closeRow.bounds.width - 19, y: closeRow.bounds.midY), to: nil)
    #expect(!(host.hitTest(host.convert(close, from: nil)) is TabDragSourceView))
    try sendTransferMouse(.leftMouseDown, at: close, to: window)
    try sendTransferMouse(.leftMouseUp, at: close, to: window)
    try await settle()
    #expect(store.session.workspaces[0].tabs.map(\.id) == [tabs[0].id, tabs[1].id])
    #expect(window.frame == frame)
}

// @lat: [[lat.md/tests/pane-transfers-tests#Pane transfer round trips]]
@Test @MainActor func paneTransferRoundTrips() async throws {
    try await checkPaneTransferRoundTrips(crowded: false)
}

// @lat: [[lat.md/tests/pane-transfers-tests#Crowded pane transfer round trips]]
@Test @MainActor func crowdedPaneTransferRoundTrips() async throws {
    try await checkPaneTransferRoundTrips(crowded: true)
}

@MainActor private func checkPaneTransferRoundTrips(crowded: Bool) async throws {
    guard #available(macOS 15.4, *) else { return }
    _ = NSApplication.shared
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("BrowseRoundTrip-\(UUID())")
    defer { try? FileManager.default.removeItem(at: root) }
    let server = try await ExtensionHTTPFixture.start()
    defer { server.listener.cancel() }
    let address = "http://127.0.0.1:\(server.port)/"
    let manager = ExtensionManager(root: root.appendingPathComponent("extensions"), persistent: false,
        websiteDataStore: .nonPersistent(), notifications: TestNotifications())
    manager.presentsWindows = false
    let store = BrowserStore(sessionFile: root.appendingPathComponent("session.json"), extensionManager: manager)
    let moving = Page(address: address), anchorA = Page(address: address), anchorB = Page(address: address)
    let first = BrowserTab(pages: crowded ? [moving, Page(address: address), anchorA] : [anchorA, moving])
    let second = BrowserTab(pages: [anchorB])
    store.session.workspaces = [Workspace(name: "Test", tabs: [first, second])]
    store.session.selectedTab = first.id
    let window = DragTrackingWindow(contentRect: NSRect(x: -10000, y: -10000, width: crowded ? 1100 : 1400, height: 850),
        styleMask: [.titled, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true
    window.toolbarStyle = .unified; window.toolbar = NSToolbar(identifier: "RoundTripTest")
    window.isMovableByWindowBackground = true
    let content = NSHostingView(rootView: BrowserView(store: store).ignoresSafeArea())
    if #available(macOS 26.0, *) {
        let glass = NSGlassEffectView(); glass.style = .regular; glass.contentView = content
        window.contentView = glass
    } else { window.contentView = content }
    window.makeKeyAndOrderFront(nil)
    defer { window.orderOut(nil); window.contentView = nil }
    func settle(_ count: Int = 6) async throws {
        for _ in 0..<count { content.layoutSubtreeIfNeeded(); try await Task.sleep(for: .milliseconds(50)) }
    }
    func descendants<T: NSView>(_ type: T.Type, _ view: NSView) -> [T] {
        (view as? T).map { [$0] } ?? view.subviews.flatMap { descendants(type, $0) }
    }
    func center(_ view: NSView) -> NSPoint { view.convert(NSPoint(x: view.bounds.midX, y: view.bounds.midY), to: nil) }
    try await settle()
    let controller = try #require(store.existingController(for: moving.id))
    let web = controller.webView
    for _ in 0..<40 {
        if (try? await web.evaluateJavaScript("document.body?.textContent.includes('Fixture')")) as? Bool == true { break }
        try await Task.sleep(for: .milliseconds(50))
    }
    _ = try await web.evaluateJavaScript("window.roundTripToken='retained'; document.body.innerHTML='<input id=draft value=unsaved>'")
    window.makeFirstResponder(web)
    for index in 0..<24 {
        if crowded {
            if index > 0 && index.isMultiple(of: 2) {
                // Returning to the three-pane tab overflows its rightmost pane.
                // The recovery placeholder deliberately excludes that handle from input.
                let hidden = try #require(descendants(PaneDragSourceView.self, content).first {
                    $0.pageID == moving.id && $0.onHover != nil && !$0.isHiddenOrHasHiddenAncestor
                })
                let frame = try #require(window.contentView?.superview)
                let needsRecovery = frame.hitTest(frame.convert(center(hidden), from: nil)) !== hidden
                if index == 2 { #expect(needsRecovery, "The first return overflows the moving pane") }
                if needsRecovery { window.setContentSize(NSSize(width: 1400, height: 850)) }
            } else {
                window.setContentSize(NSSize(width: 1100, height: 850))
            }
            try await settle()
        }
        let destination = index.isMultiple(of: 2) ? second.id : first.id
        let anchor = index.isMultiple(of: 2) ? anchorB.id : anchorA.id
        let handles = descendants(PaneDragSourceView.self, content).filter {
            $0.pageID == moving.id && $0.onHover != nil && !$0.isHiddenOrHasHiddenAncestor
        }
        #expect(handles.count == 1, "Round trip gesture \(index + 1): exactly one visible title handle")
        let source = try #require(handles.first)
        #expect(source.tabID == store.selectedTab.id)
        let down = center(source)
        let frameView = try #require(window.contentView?.superview)
        #expect(frameView.hitTest(frameView.convert(down, from: nil)) === source)
        let forwarded = window.forwardedMouseEvents
        let previousTarget = frameView.subviews.compactMap { $0 as? PaneMouseTargetView }.first
        try sendTransferMouse(.leftMouseDown, at: down, to: window)
        #expect(window.activePaneDrag === source)
        let nativeTarget = try #require(frameView.subviews.compactMap { $0 as? PaneMouseTargetView }.first)
        if let previousTarget { #expect(nativeTarget === previousTarget) }
        #expect(source.mouseDownPoint != nil, "Round trip gesture \(index + 1): press reaches handle")
        let row = try #require(descendants(PaneSidebarTargetView.self, content).first { $0.destination == .tab(destination) })
        try sendTransferMouse(.leftMouseDragged, at: center(row), to: window)
        #expect(source.dragSurface != nil, "Round trip gesture \(index + 1): drag starts")
        if index < 20 {
            // The original tabs both survive; hover mounts their retained trees.
            try await settle(12)
            #expect(store.selectedTab.id == destination)
            let target = try #require(store.existingController(for: anchor)?.webView)
            target.scrollToVisible(target.bounds)
            try await settle(2)
            let visible = target.bounds.intersection(target.visibleRect)
            let drop = target.convert(NSPoint(x: visible.maxX - 40, y: visible.midY), to: nil)
            try sendTransferMouse(.leftMouseDragged, at: drop, to: window)
            #expect(source.dragSurface?.target?.pageID == anchor)
            try sendTransferMouse(.leftMouseUp, at: drop, to: window)
        } else {
            try sendTransferMouse(.leftMouseUp, at: center(row), to: window)
        }
        try await settle()
        #expect(source.dragSurface == nil)
        #expect(source.mouseDownPoint == nil)
        #expect(store.selectedTab.id == destination)
        #expect(store.selectedTab.pages.contains { $0.id == moving.id })
        #expect(window.activePaneDrag == nil)
        #expect(!window.capturesPaneGesture)
        #expect(window.forwardedMouseEvents == forwarded + (index < 20 ? 4 : 3),
                "AppKit receives the complete gesture through the stable window target")
        #expect(store.session.workspaces[0].tabs.count == 2)
        #expect(store.session.workspaces.flatMap(\.tabs).flatMap(\.pages).filter { $0.id == moving.id }.count == 1)
        #expect(store.existingController(for: moving.id) === controller)
        #expect(web.window === window && !web.isHiddenOrHasHiddenAncestor)
        #expect(try await web.evaluateJavaScript("window.roundTripToken") as? String == "retained")
        #expect(try await web.evaluateJavaScript("document.querySelector('#draft').value") as? String == "unsaved")
        #expect(descendants(PaneDragSurface.self, window.contentView!).isEmpty)
        #expect(!store.canReopenClosed)
        window.makeFirstResponder(web)
    }
}

@MainActor private struct HoverZoomExpectations {
    let states:[String:[String]], store:BrowserStore, source:BrowserTab, destination:BrowserTab
    init(_ kind:String,store:BrowserStore,source:BrowserTab,destination:BrowserTab) throws {
        self.store=store; self.source=source; self.destination=destination
        let root=URL(fileURLWithPath:#filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        states=try JSONDecoder().decode([String:[String]].self,from:Data(contentsOf:root.appendingPathComponent("website/tests/fixtures/\(kind)-hover-zoom.json")))
    }
    func check(_ phase:String) {
        func zoom(_ tab:BrowserTab,_ label:String)->String {
            guard let id=store.zoomedPanes[tab.id] else {return "none"}
            return id == tab.pages[0].id ? label : id.uuidString
        }
        let selected=store.session.selectedTab
        #expect(states[phase] == [selected == source.id ? "source" : selected == destination.id ? "destination" : selected.uuidString,
            zoom(source,"source-pane"),zoom(destination,"destination-pane")])
    }
}

@Test @MainActor func paneTitleHoverZoom() async throws {
    _ = NSApplication.shared
    let root=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let store=BrowserStore(sessionFile:root.appendingPathComponent("session.json"),persistentExtensions:false)
    defer { store.stopWindow(); try? FileManager.default.removeItem(at:root) }
    let source=BrowserTab(pages:[Page(),Page()]), destination=BrowserTab(pages:[Page(),Page()])
    store.session.workspaces=[Workspace(name:"Test",tabs:[source,destination])]
    store.select(destination.id);store.toggleZoom(destination.pages[0].id)
    store.select(source.id);store.toggleZoom(source.pages[0].id)
    let expected=try HoverZoomExpectations("pane",store:store,source:source,destination:destination)
    let window=DragTrackingWindow(contentRect:NSRect(x:-10000,y:-10000,width:1400,height:850),
        styleMask:[.titled,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
    window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true
    window.toolbarStyle = .unified; window.toolbar=NSToolbar(identifier:"PaneHoverZoom")
    let host=NSHostingView(rootView:BrowserView(store:store).ignoresSafeArea());window.contentView=host;window.makeKeyAndOrderFront(nil)
    defer { window.orderOut(nil); window.contentView=nil }
    func descendants<T:NSView>(_ type:T.Type,_ view:NSView)->[T] { (view as? T).map { [$0] } ?? view.subviews.flatMap { descendants(type,$0) } }
    func center(_ v:NSView)->NSPoint { v.convert(NSPoint(x:v.bounds.midX,y:v.bounds.midY),to:nil) }
    func row(_ id:UUID)throws->NSPoint {
        center(try #require(descendants(PaneSidebarTargetView.self,host).first{$0.destination == .tab(id) && !$0.isHiddenOrHasHiddenAncestor}))
    }
    host.layoutSubtreeIfNeeded();try await Task.sleep(for:.milliseconds(250));host.layoutSubtreeIfNeeded()
    expected.check("initial")
    for ending in ["cancelBefore","escapeAfter","return"] {
        let handle=try #require(descendants(PaneDragSourceView.self,host).first{$0.pageID == source.pages[0].id && $0.onHover != nil && !$0.isHiddenOrHasHiddenAncestor})
        try sendTransferMouse(.leftMouseDown,at:center(handle),to:window)
        let point=try row(destination.id)
        try sendTransferMouse(.leftMouseDragged,at:point,to:window)
        try #require(handle.dragSurface?.sidebarTarget?.destination == .tab(destination.id));expected.check("armed")
        if ending == "cancelBefore" { handle.cancelOperation(nil) }
        try await Task.sleep(for:.milliseconds(600));host.layoutSubtreeIfNeeded()
        expected.check(ending == "cancelBefore" ? "canceled" : "previewed")
        if ending == "escapeAfter" {
            let escape=try #require(NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,
                windowNumber:window.windowNumber,context:nil,characters:"\u{1b}",charactersIgnoringModifiers:"\u{1b}",isARepeat:false,keyCode:53))
            window.sendEvent(escape)
            #expect(handle.dragSurface == nil)
            expected.check("escapedAfterPreview")
        } else if ending == "return" {
            try sendTransferMouse(.leftMouseDragged,at:row(source.id),to:window);expected.check("returned")
            handle.cancelOperation(nil)
        }
        try sendTransferMouse(.leftMouseUp,at:point,to:window)
        if ending == "escapeAfter" {
            expected.check("escapedAfterPreview")
            #expect(store.session.workspaces.flatMap(\.tabs).map(\.id) == [source.id,destination.id])
            #expect(store.session.workspaces[0].tabs.map(\.layout.paneIDs) == [source.layout.paneIDs,destination.layout.paneIDs])
            store.toggleZoom(destination.pages[0].id);store.select(source.id)
            host.layoutSubtreeIfNeeded();try await Task.sleep(for:.milliseconds(250))
        }
    }
}

// @lat: [[lat.md/tests/pane-transfers-tests#Tab drag hover and merge placement]]
@Test(.serialized, arguments: PaneDropEdge.allCases) @MainActor func tabDragMergePlacement(edge: PaneDropEdge) async throws {
    guard #available(macOS 15.4, *) else { return }
    _ = NSApplication.shared
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("BrowseTabMerge-\(UUID())")
    defer { try? FileManager.default.removeItem(at: root) }
    let server = try await ExtensionHTTPFixture.start()
    defer { server.listener.cancel() }
    let manager = ExtensionManager(root: root.appendingPathComponent("extensions"), persistent: false,
        websiteDataStore: .nonPersistent(), notifications: TestNotifications())
    manager.presentsWindows = false
    let store = BrowserStore(sessionFile: root.appendingPathComponent("session.json"), extensionManager: manager)
    let first = BrowserTab(title: "Source", pages: [Page(address: "http://127.0.0.1:\(server.port)/"), Page()])
    let second = BrowserTab(title: "Target", pages: [Page(), Page()])
    store.session.workspaces = [Workspace(name: "Tabs", tabs: [first, second])]
    store.session.selectedTab = first.id
    let window = DragTrackingWindow(contentRect: NSRect(x: -10000, y: -10000, width: 1400, height: 850),
        styleMask: [.titled, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true
    window.toolbarStyle = .unified; window.toolbar = NSToolbar(identifier: "TabMergeTest")
    window.isMovableByWindowBackground = true
    let host = NSHostingView(rootView: BrowserView(store: store).ignoresSafeArea())
    window.contentView = host
    window.makeKeyAndOrderFront(nil)
    defer { window.orderOut(nil); window.contentView = nil }
    func settle(_ count: Int = 3) async throws {
        for _ in 0..<count { host.layoutSubtreeIfNeeded(); try await Task.sleep(for: .milliseconds(50)) }
    }
    func descendants<T: NSView>(_ type: T.Type, _ view: NSView) -> [T] {
        (view as? T).map { [$0] } ?? view.subviews.flatMap { descendants(type, $0) }
    }
    func rowPoint(_ id: UUID) throws -> NSPoint {
        let row = try #require(descendants(PaneSidebarTargetView.self, host).first { $0.destination == .tab(id) })
        return row.convert(NSPoint(x: 60, y: row.bounds.midY), to: nil)
    }
    try await settle()
    let controller = try #require(store.existingController(for: first.pages[0].id))
    let web = controller.webView
    for _ in 0..<100 {
        if (try? await web.evaluateJavaScript("document.body?.textContent.includes('Fixture')")) as? Bool == true { break }
        try await Task.sleep(for: .milliseconds(30))
    }
    _ = try await web.evaluateJavaScript("window.mergeMarker = 'retained'")
    let adapter = try #require(manager.tabs[first.pages[0].id])
    let source = try #require(descendants(TabDragSourceView.self, host).first { $0.tabID == first.id })
    let down = try rowPoint(first.id), hover = try rowPoint(second.id)
    let expected=try HoverZoomExpectations("tab",store:store,source:first,destination:second)
    let checkState=expected.check
    store.select(second.id); store.toggleZoom(second.pages[0].id)
    store.select(first.id); store.toggleZoom(first.pages[0].id)
    try await settle()
    checkState("initial")
    // Leaving before the delay and cancelling must invalidate the pending timer.
    for cancel in [false, true] {
        try sendTransferMouse(.leftMouseDown, at: down, to: window)
        try sendTransferMouse(.leftMouseDragged, at: hover, to: window)
        checkState("armed")
        if cancel { source.cancelOperation(nil) }
        else { try sendTransferMouse(.leftMouseDragged, at: NSPoint(x: -30, y: 300), to: window) }
        try await settle(10)
        checkState("canceled")
        try sendTransferMouse(.leftMouseUp, at: NSPoint(x: -30, y: 300), to: window)
    }
    // Zooming the source must not prevent the delayed destination preview.
    try await settle()
    try sendTransferMouse(.leftMouseDown, at: down, to: window)
    // Reorder past the destination, then hover its visibly shifted row.
    let past = NSPoint(x: hover.x, y: hover.y - Chrome.sidebarTabHeight)
    try sendTransferMouse(.leftMouseDragged, at: past, to: window)
    try await settle(4)
    let shifted = try #require(descendants(TabDragSourceView.self, host).first { $0.tabID == second.id })
    let visibleCenter = shifted.convert(NSPoint(x: shifted.bounds.midX, y: shifted.bounds.midY), to: nil)
    #expect(abs(visibleCenter.y - down.y) < 2)
    try sendTransferMouse(.leftMouseDragged, at: visibleCenter, to: window)
    #expect(source.dragSurface?.placement == .join(tabID: second.id))
    try await settle(11)
    checkState("previewed")
    #expect(store.zoomedPane == nil)
    #expect(source.dragSurface != nil)
    // Crossing the sidebar keeps the preview open until the return delay expires.
    try sendTransferMouse(.leftMouseDragged, at: past, to: window)
    try await Task.sleep(for: .milliseconds(200))
    checkState("returnPending")
    try await Task.sleep(for: .milliseconds(450))
    checkState("returned")
    #expect(source.dragSurface?.placement == .reorder(tabID: second.id, after: true))
    try sendTransferMouse(.leftMouseDragged, at: visibleCenter, to: window)
    #expect(store.session.selectedTab == first.id)
    try await settle(11)
    #expect(store.session.selectedTab == second.id)
    let paneID = second.pages[1].id
    let target = try #require(descendants(PaneDropHost.self, host).first { $0.pageID == paneID && !$0.isHiddenOrHasHiddenAncestor })
    let preview = edge.preview(in: target.bounds.size)
    let local = NSPoint(x: preview.midX, y: target.isFlipped ? preview.midY : target.bounds.height - preview.midY)
    let drop = target.convert(local, to: nil)
    try sendTransferMouse(.leftMouseDragged, at: past, to: window)
    try sendTransferMouse(.leftMouseDragged, at: drop, to: window)
    try await Task.sleep(for: .milliseconds(650))
    #expect(store.session.selectedTab == second.id)
    #expect(source.dragSurface?.placement == .joinAtPane(tabID: second.id, paneID: paneID, edge: edge))
    #expect(target.dropEdge == edge)
    // A new drag activates its source again; hovering the destination reopens it.
    let escape = try #require(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, characters: "\u{1b}", charactersIgnoringModifiers: "\u{1b}", isARepeat: false, keyCode: 53))
    NSApplication.shared.sendEvent(escape)
    #expect(source.dragSurface == nil && target.dropEdge == nil)
    #expect(store.session.workspaces[0].tabs.count == 2)
    try sendTransferMouse(.leftMouseUp, at: drop, to: window)
    try sendTransferMouse(.leftMouseDown, at: down, to: window)
    try sendTransferMouse(.leftMouseDragged, at: hover, to: window)
    #expect(store.session.selectedTab == first.id)
    try await settle(11)
    try sendTransferMouse(.leftMouseDragged, at: drop, to: window)
    #expect(source.dragSurface?.placement == .joinAtPane(tabID: second.id, paneID: paneID, edge: edge))
    // Releasing back at the original slot aborts the merge immediately.
    try sendTransferMouse(.leftMouseDragged, at: down, to: window)
    #expect(store.session.selectedTab == second.id)
    try sendTransferMouse(.leftMouseUp, at: down, to: window)
    #expect(store.session.selectedTab == first.id)
    #expect(store.session.workspaces[0].tabs.map(\.id) == [first.id, second.id])
    try await settle()
    try sendTransferMouse(.leftMouseDown, at: down, to: window)
    try sendTransferMouse(.leftMouseDragged, at: hover, to: window)
    try await settle(11)
    try sendTransferMouse(.leftMouseDragged, at: drop, to: window)
    // Returning to the row removes the pane preview; re-entering restores it.
    try sendTransferMouse(.leftMouseDragged, at: hover, to: window)
    #expect(target.dropEdge == nil)
    try sendTransferMouse(.leftMouseDragged, at: drop, to: window)
    #expect(target.dropEdge == edge)
    let releases = window.mouseUpCount
    try sendTransferMouse(.leftMouseUp, at: drop, to: window)
    try await settle()
    #expect(window.mouseUpCount == releases + 1)
    #expect(source.dragSurface == nil && target.dropEdge == nil)
    #expect(store.session.workspaces[0].tabs.count == 1)
    #expect(store.selectedTab.id == second.id && store.selectedTab.title == second.title)
    #expect(store.selectedTab.pages.count == first.pages.count + second.pages.count)
    guard case .split(_, _, _, let untouched, let merged, _) = store.selectedTab.layout,
          case .split(_, let axis, _, let before, let after, _) = merged else {
        Issue.record("Expected nested merge at the second target pane"); return
    }
    #expect(untouched == .pane(second.pages[0].id))
    #expect(axis == edge.axis)
    #expect((edge.isBefore ? before : after) == first.layout)
    #expect((edge.isBefore ? after : before) == .pane(paneID))
    #expect(store.existingController(for: first.pages[0].id) === controller)
    #expect(manager.tabs[first.pages[0].id] === adapter)
    #expect(try await web.evaluateJavaScript("window.mergeMarker") as? String == "retained")
    #expect(!store.canReopenClosed)
}
