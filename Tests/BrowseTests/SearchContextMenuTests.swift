import AppKit
import BrowseCore
import Testing
import WebKit
import WebKitFindSupport
@testable import Browse

@MainActor private final class SearchMenuProbe: BendContextMenuDelegate, WKUIDelegate {
    var controller: PageController?
    var menu: NSMenu?
    override func contextMenu(_ menu: NSMenu, in webView: WKWebView, frame: WKFrameInfo?, linkURL: URL?) -> NSMenu? {
        self.menu = controller?.contextMenu(menu, in: webView, frame: frame, linkURL: linkURL)
        return nil
    }
}

// @lat: [[lat.md/tests/address-entry-tests#Selection context menu search]]
@Test @MainActor func selectionContextMenuSearch() async throws {
    _ = NSApplication.shared
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("BendSearchMenu-\(UUID())")
    defer { try? FileManager.default.removeItem(at: root) }
    let owner = BrowserWindows(root: root, persistentExtensions: false)
    owner.restore(show: false)
    defer { owner.prepareToQuit(); for context in owner.windows { context.window.close() } }
    let store = try #require(owner.active?.store)
    store.searchEngine = .duckDuckGo
    let source = store.selectedTab.pages[0]
    let controller = store.controller(for: source)
    let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 600, height: 400))
    // A selected link can offer both search and link actions in the same menu.
    let combined = NSMenu()
    let nativeLink = NSMenuItem(title: "Native link", action: nil, keyEquivalent: "")
    nativeLink.tag = 1
    combined.addItem(nativeLink)
    let search = NSMenuItem(title: "Native search", action: nil, keyEquivalent: "")
    search.identifier = NSUserInterfaceItemIdentifier("WKMenuItemIdentifierSearchWeb")
    combined.addItem(search)
    _ = controller.contextMenu(combined, in: web, frame: nil, linkURL: URL(string: "https://example.com/link"))
    #expect(combined.items.prefix(3).map(\.title) == ["Open Link in New Tab", "Open Link in New Pane", "Open Link in New Window"])
    #expect(search.title == "Search with DuckDuckGo")
    #expect(search.action != nil && search.target === controller)
    let probe = SearchMenuProbe()
    probe.controller = controller
    web.uiDelegate = probe
    let window = NSWindow(contentRect: NSRect(x: -10000, y: -10000, width: 600, height: 400), styleMask: [.titled], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = web
    window.orderFront(nil)
    defer { web.stopLoading(); window.close() }
    web.loadHTMLString("<style>body{margin:0} p {height:60px}</style><p id='words'>a + b</p>", baseURL: URL(string: "https://example.com"))
    for _ in 0..<250 {
        if (try? await web.evaluateJavaScript("document.readyState === 'complete' && !!document.getElementById('words')")) as? Bool == true { break }
        try await Task.sleep(for: .milliseconds(20))
    }
    _ = try await web.evaluateJavaScript("let r = document.createRange(); r.selectNodeContents(document.getElementById('words')); getSelection().removeAllRanges(); getSelection().addRange(r)")
    let event = try #require(NSEvent.mouseEvent(with: .rightMouseDown, location: NSPoint(x: 15, y: 380), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1))
    web.rightMouseDown(with: event)
    for _ in 0..<100 where probe.menu == nil { try await Task.sleep(for: .milliseconds(20)) }
    let menu = try #require(probe.menu)
    let item = try #require(menu.items.first { $0.identifier?.rawValue == "WKMenuItemIdentifierSearchWeb" })
    #expect(item.title == "Search with DuckDuckGo")
    #expect(NSApp.sendAction(try #require(item.action), to: item.target, from: item))
    for _ in 0..<100 where store.selectedTab.pages[0].id == source.id { try await Task.sleep(for: .milliseconds(20)) }
    let address = store.selectedTab.pages[0].address
    #expect(address == "https://duckduckgo.com/?q=a%20%2B%20b")

    // The search menu also reads the selection of an editable field.
    _ = try await web.evaluateJavaScript("document.body.innerHTML = `<input id='field' value='first + second' style='width:300px;height:60px'>`; let field = document.getElementById('field'); field.focus(); field.setSelectionRange(0, field.value.length)")
    probe.menu = nil
    web.rightMouseDown(with: event)
    for _ in 0..<100 where probe.menu == nil { try await Task.sleep(for: .milliseconds(20)) }
    let inputMenu = try #require(probe.menu)
    let inputItem = try #require(inputMenu.items.first { $0.identifier?.rawValue == "WKMenuItemIdentifierSearchWeb" })
    let previous = store.selectedTab.id
    #expect(NSApp.sendAction(try #require(inputItem.action), to: inputItem.target, from: inputItem))
    for _ in 0..<100 where store.selectedTab.id == previous { try await Task.sleep(for: .milliseconds(20)) }
    #expect(store.selectedTab.pages[0].address == "https://duckduckgo.com/?q=first%20%2B%20second")

    // Different selections in the parent and child must search the clicked frame.
    _ = try await web.evaluateJavaScript("""
        document.body.innerHTML = `<iframe id="child" style="width:500px;height:100px;border:0" srcdoc="<style>body{margin:0}</style><p id='inside'>child query</p>"></iframe><p id="outside">parent query</p>`;
        """)
    var frameReady = false
    for _ in 0..<100 {
        frameReady = (try? await web.evaluateJavaScript("!!document.getElementById('child').contentDocument?.getElementById('inside')")) as? Bool == true
        if frameReady { break }
        try await Task.sleep(for: .milliseconds(20))
    }
    try #require(frameReady)
    _ = try await web.evaluateJavaScript("""
        (() => {
          const select = (doc, element) => {
            const range = doc.createRange(); range.selectNodeContents(element);
            const selection = doc.getSelection(); selection.removeAllRanges(); selection.addRange(range);
          };
          select(document, document.getElementById('outside'));
          const child = document.getElementById('child').contentDocument;
          select(child, child.getElementById('inside'));
        })()
        """)
    #expect(try await web.evaluateJavaScript("document.getSelection().toString()") as? String == "parent query")
    #expect(try await web.evaluateJavaScript("document.getElementById('child').contentDocument.getSelection().toString()") as? String == "child query")
    probe.menu = nil
    web.rightMouseDown(with: event)
    for _ in 0..<100 where probe.menu == nil { try await Task.sleep(for: .milliseconds(20)) }
    let frameMenu = try #require(probe.menu)
    let frameItem = try #require(frameMenu.items.first { $0.identifier?.rawValue == "WKMenuItemIdentifierSearchWeb" })
    let priorTab = store.selectedTab.id
    #expect(NSApp.sendAction(try #require(frameItem.action), to: frameItem.target, from: frameItem))
    for _ in 0..<100 where store.selectedTab.id == priorTab { try await Task.sleep(for: .milliseconds(20)) }
    #expect(store.selectedTab.pages[0].address == "https://duckduckgo.com/?q=child%20query")
}
