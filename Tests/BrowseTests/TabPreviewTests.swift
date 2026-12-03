import AppKit
import SwiftUI
import Testing
import BrowseCore
@testable import Browse

@Test @MainActor func cachedSplitTabHoverPreview() async throws {
    _ = NSApplication.shared
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: root) }
    let file = root.appendingPathComponent("session.json")
    let store = BrowserStore(sessionFile: file, persistentExtensions: false)
    let server = try await ExtensionHTTPFixture.start()
    defer { server.listener.cancel() }
    let address = "http://127.0.0.1:\(server.port)/"
    let split = BrowserTab(pages: [Page(address: address), Page(address: address)])
    let other = BrowserTab()
    store.session.workspaces = [Workspace(name: "Test", tabs: [split, other])]
    store.session.selectedTab = split.id
    let host = MountedTabHost(frame: NSRect(x: 0, y: 0, width: 1000, height: 640))
    let window = BrowseWindow(contentRect: host.bounds, styleMask: [.titled], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false; window.contentView = host
    window.center()
    window.makeKeyAndOrderFront(nil)
    defer { window.close() }
    host.update(store: store, environment: EnvironmentValues())
    host.layoutSubtreeIfNeeded()
    for _ in 0..<200 {
        if split.pages.allSatisfy({ store.existingController(for: $0.id)?.committedSiteURL?.absoluteString == address }) { break }
        try await Task.sleep(for: .milliseconds(25))
    }
    store.select(other.id)
    host.update(store: store, environment: EnvironmentValues())
    var shots: [UUID: PreviewShot] = [:]
    for _ in 0..<200 {
        shots = await store.tabPreviews.read(split.pages)
        if shots.count == 2 { break }
        try await Task.sleep(for: .milliseconds(25))
    }
    try #require(shots.count == 2)
    #expect(shots.values.allSatisfy { NSImage(data: $0.jpeg) != nil })
    store.save()

    let restored = BrowserStore(sessionFile: file, persistentExtensions: false)
    #expect(await restored.tabPreviews.read(split.pages).count == 2)
    let anchor = TabPreviewAnchorView(frame: NSRect(x: 0, y: 200, width: 150, height: 30))
    host.addSubview(anchor)
    try #require(window.isVisible && !anchor.visibleRect.isEmpty)
    anchor.update(store: restored, id: split.id, hovered: true)
    try await Task.sleep(for: .milliseconds(100))
    #expect(anchor.panel == nil)
    anchor.cancel()
    anchor.update(store: restored, id: split.id, hovered: true)
    for _ in 0..<150 where anchor.panel == nil { try await Task.sleep(for: .milliseconds(25)) }
    let popup = try #require(anchor.panel)
    #expect(popup.parent === window && popup.ignoresMouseEvents && !popup.isKeyWindow)
    #expect(restored.session.selectedTab == other.id)
    #expect(split.pages.allSatisfy { restored.existingController(for: $0.id) == nil })
    anchor.update(store: restored, id: split.id, hovered: false)
    #expect(!popup.isVisible)
    // A narrow favorite in another column shares the sidebar edge with a full tab row.
    let next = TabPreviewAnchorView(frame: NSRect(x: 74, y: 164, width: 60, height: 44))
    next.leftInset = 74
    host.addSubview(next)
    try await Task.sleep(for: .milliseconds(1000))
    next.update(store: restored, id: other.id, hovered: true)
    for _ in 0..<25 where next.panel == nil { try await Task.sleep(for: .milliseconds(20)) }
    #expect(next.panel?.isVisible == true)
    #expect(try #require(next.panel).frame.minX == popup.frame.minX)
    next.update(store: restored, id: other.id, hovered: false)
    try await Task.sleep(for: .milliseconds(1700))
    let landscape = popup.frame.size
    window.setContentSize(NSSize(width: 600, height: 820))
    anchor.update(store: restored, id: split.id, hovered: true)
    try await Task.sleep(for: .milliseconds(650))
    #expect(anchor.panel == nil)
    for _ in 0..<100 where anchor.panel == nil { try await Task.sleep(for: .milliseconds(25)) }
    let portrait = try #require(anchor.panel).frame.size
    #expect(portrait.width < landscape.width && portrait.height > portrait.width)
    anchor.cancel()
    restored.closeTab(split.id)
    #expect(await restored.tabPreviews.read(split.pages).isEmpty)
}

@Test @MainActor func privateTabPreviewIsolation() async throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: root) }
    let file = root.appendingPathComponent("session.json")
    let cache = TabPreviewCache(sessionFile: file, isPrivate: true)
    let page = Page(address: "https://example.org")
    let shot = PreviewShot(address: page.address, title: "Example", jpeg: Data([1]))
    cache.reconcile([page.id])
    cache.save(shot, for: page.id)
    #expect(await cache.read([page]).count == 1)
    #expect(!FileManager.default.fileExists(atPath: root.path))
    cache.reconcile([])
    cache.save(shot, for: page.id) // Late capture after closure.
    #expect(await cache.read([page]).isEmpty)
}
