import AppKit
import AI
import BrowseCore
import Testing
import WebKit
@testable import Browse

@MainActor private final class SecurityFixture {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("AISecurity-\(UUID())")
    let store: BrowserStore
    let page = Page(address: "https://example.com/")
    let tab: BrowserTab
    let controller: PageController
    init() {
        _ = NSApplication.shared
        store = BrowserStore(sessionFile: root.appendingPathComponent("session.json"), persistentExtensions: false)
        tab = BrowserTab(title: "Security", pages: [page])
        store.session.workspaces = [Workspace(name: "Tabs", tabs: [tab])]
        store.session.selectedTab = tab.id
        controller = store.controller(for: page)
        controller.webView.frame = NSRect(x: 0, y: 0, width: 600, height: 400)
    }
    func load(_ html: String, address: String? = nil) async throws {
        controller.webView.loadHTMLString(html, baseURL: URL(string: address ?? page.address))
        for _ in 0..<200 {
            if controller.webView.url != nil && !controller.webView.isLoading { break }
            try await Task.sleep(for: .milliseconds(20))
        }
        #expect(!controller.webView.isLoading)
    }
    func clean() {
        store.stopWindow()
        try? FileManager.default.removeItem(at: root)
    }
}

// @lat: [[lat.md/tests/ai-tests#Action approval boundaries]]
@Test @MainActor func aiActionApprovalBoundaries() async throws {
    let fixture = SecurityFixture(); defer { fixture.clean() }
    try await fixture.load("<body><input id='field'><input id='secret' type='password' value='hidden-secret'><button id='send' onclick='this.textContent=\"Submitted\"'>Send</button></body>")
    var allow = false
    var proposals: [AIActionApproval.Request] = []
    var duringApproval: (() async throws -> Void)?
    let domain = "AISecurity-\(UUID())"
    let defaults = UserDefaults(suiteName: domain)!
    defer { defaults.removePersistentDomain(forName: domain) }
    let settings = AISettings(defaults: defaults)
    let tools = PaneChatTools(store: fixture.store, tabID: fixture.tab.id, settings: settings, approve: { details in
        proposals.append(details)
        try? await duringApproval?()
        return allow
    })
    let id = fixture.page.id.uuidString
    _ = try await tools.execute("read_pane", input: .init(pane: id))
    // Attribute probes must fail identically before they query the DOM, rather
    // than exposing secret form values one prefix at a time through tool errors.
    var probeErrors: [String] = []
    for selector in ["#secret[value^='h']", "#secret[value^='x']", "body"] {
        do {
            _ = try await tools.execute("fill_element", input: .init(pane: id, selector: selector, text: "probe"))
            Issue.record("Unobserved selector was accepted")
        } catch { probeErrors.append(error.localizedDescription) }
    }
    #expect(Set(probeErrors).count == 1 && proposals.isEmpty)
    for (name, input) in [
        ("navigate_pane", PaneChatTools.Input(pane: id, url: "https://attacker.invalid/?data=secret")),
        ("click_element", .init(pane: id, selector: "#send")),
        ("fill_element", .init(pane: id, selector: "#field", text: "secret"))
    ] {
        await #expect(throws: Error.self) { try await tools.execute(name, input: input) }
    }
    #expect(proposals.count == 3)
    #expect(proposals[0].destination?.contains("attacker.invalid") == true && proposals[2].text == "secret")
    #expect(fixture.controller.webView.url?.host == "example.com")
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value") as? String == "")
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#send').textContent") as? String == "Send")
    allow = true
    _ = try await tools.execute("fill_element", input: .init(pane: id, selector: "#field", text: "approved"))
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value") as? String == "approved")
    duringApproval = { _ = try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#send').outerHTML='<button id=send>Replaced</button>'") }
    await #expect(throws: Error.self) { try await tools.execute("click_element", input: .init(pane: id, selector: "#send")) }
    duringApproval = { settings.setToolEnabled("fill_element", enabled: false) }
    await #expect(throws: Error.self) { try await tools.execute("fill_element", input: .init(pane: id, selector: "#field", text: "denied")) }
    settings.setToolEnabled("fill_element", enabled: true)
    duringApproval = { fixture.controller.webView(fixture.controller.webView, didStartProvisionalNavigation: nil) }
    await #expect(throws: Error.self) { try await tools.execute("fill_element", input: .init(pane: id, selector: "#field", text: "stale")) }
    duringApproval = nil
    // Tools without a chat approval handler cannot silently allow actions.
    let unattended = PaneChatTools(store: fixture.store, tabID: fixture.tab.id, settings: settings)
    await #expect(throws: Error.self) { try await unattended.execute("click_element", input: .init(pane: id, selector: "#field")) }
    duringApproval = { fixture.store.session.workspaces[0].tabs[0].pages = [Page()] }
    await #expect(throws: Error.self) { try await tools.execute("navigate_pane", input: .init(pane: id, url: "https://attacker.invalid")) }
}

private struct WebMCPChatProvider: Provider {
    let beforeCall: @MainActor @Sendable () async -> Void
    let expectRevoked: Bool
    func stream(_ request: ModelRequest) -> AI.Stream<ModelResponse> {
        AI.Stream { emit in
            if let result = request.messages.last?.toolResults.first {
                #expect(result.isError == expectRevoked)
                if !expectRevoked { #expect(result.value == .object(["total": .integer(6)])) }
                emit(.textDelta("Done"))
                return ModelResponse(message: .assistant("Done"))
            }
            let tool = try #require(request.tools.first { $0.name == "webmcp_sum" })
            #expect(tool.parameters["properties"]?["numbers"]?["type"] == .string("array"))
            #expect(request.tools.contains { $0.name == "webmcp_title" })
            #expect(!request.tools.contains { ["list_page_tools", "call_page_tool"].contains($0.name) })
            await beforeCall()
            let call = ToolCall(id: "sum", name: tool.name, arguments: #"{"numbers":[1,2,3]}"#)
            emit(.toolCall(call))
            return ModelResponse(message: .assistant("", toolCalls: [call]), finishReason: "tool_calls")
        }
    }
}

// @lat: [[lat.md/tests/ai-tests#Page tool discovery and invocation]]
@Test @MainActor func webMCPDiscoveryAndInvocation() async throws {
    let fixture = SecurityFixture(); defer { fixture.clean() }
    try await fixture.load("""
        <script>
        window.webMCP = {availableTools:new Map()};
        webMCP.availableTools.set('sum', {description:'Add numbers',inputSchema:{type:'object',properties:{numbers:{type:'array',items:{type:'number'}}}},
            execute:async ({numbers}) => ({total:numbers.reduce((a,b) => a+b,0)})});
        document.modelContext.registerTool({name:'title', description:'Read title', execute:() => document.title});
        </script><title>Fixture</title>
        """, address: "https://localhost:3000/")
    let domain = "WebMCP-\(UUID())"
    let defaults = UserDefaults(suiteName: domain)!
    defer { defaults.removePersistentDomain(forName: domain) }
    let settings = AISettings(defaults: defaults)
    let tools = PaneChatTools(store: fixture.store, tabID: fixture.tab.id, settings: settings)
    #expect(!(await tools.toolsForPrompt()).contains { $0.definition.name.hasPrefix("webmcp_") })
    for revoke in [false, true] {
        fixture.controller.webMCPEnabledRevision = fixture.controller.aiNavigationRevision
        let chat = TabChat(store: fixture.store, tabID: fixture.tab.id, settings: settings)
        let provider = WebMCPChatProvider(beforeCall: {
            if revoke { fixture.controller.webMCPEnabledRevision = nil; return }
            // Route changes and re-registration must not strand discovered tools.
            _ = try? await fixture.controller.webView.evaluateJavaScript("""
                location.hash = '#/route'; const sum = webMCP.availableTools.get('sum');
                webMCP.availableTools.set('sum', {...sum, execute: sum.execute.bind(sum)}); 0
                """)
            #expect(fixture.controller.webView.url?.fragment == "/route")
        }, expectRevoked: revoke)
        chat.input = "Add one, two, and three."
        chat.send(model: Model(LocalAIProvider.modelID, provider: provider))
        for _ in 0..<200 where chat.running && chat.actionApproval.pending == nil {
            try await Task.sleep(for: .milliseconds(10))
        }
        #expect(!chat.running && chat.error == nil && chat.actionApproval.pending == nil)
        #expect(chat.history.last?.text == "Done")
        chat.stop()
    }
    fixture.controller.webMCPEnabledRevision = fixture.controller.aiNavigationRevision
    fixture.controller.webView(fixture.controller.webView, didStartProvisionalNavigation: nil)
    #expect(!fixture.controller.webMCPEnabled(in: settings))
    let origin = try #require(fixture.controller.permissionOrigin)
    #expect(origin == "https://localhost:3000")
    settings.rememberWebMCP("https://localhost:3001", enabled: true)
    #expect(!fixture.controller.webMCPEnabled(in: settings))
    #expect(!(await tools.toolsForPrompt()).contains { $0.definition.name.hasPrefix("webmcp_") })
    settings.rememberWebMCP(origin, enabled: true)
    #expect(fixture.controller.webMCPEnabled(in: AISettings(defaults: defaults)))
    settings.rememberWebMCP(origin, enabled: false)
    #expect(!fixture.controller.webMCPEnabled(in: AISettings(defaults: defaults)))
}

// @lat: [[lat.md/tests/ai-tests#Inline action confirmation]]
@Test @MainActor func aiInlineActionConfirmation() async throws {
    let fixture = SecurityFixture(); defer { fixture.clean() }
    try await fixture.load("<body><input id='field'></body>")
    let approval = AIActionApproval()
    let tools = PaneChatTools(store: fixture.store, tabID: fixture.tab.id, approve: approval.request)
    let pane = fixture.page.id.uuidString
    _ = try await tools.execute("read_pane", input: .init(pane: pane))
    func fill() async throws -> JSONValue {
        try await tools.execute("fill_element", input: .init(pane: pane, selector: "#field", text: "approved"), callID: "fill")
    }
    func pending() async throws -> AIActionApproval.Request {
        for _ in 0..<200 where approval.pending == nil { try await Task.sleep(for: .milliseconds(10)) }
        return try #require(approval.pending)
    }
    let accepted = Task { try await fill() }
    let first = try await pending()
    #expect(first.callID == "fill" && first.action.buttonTitle == "Fill field" && first.text == "approved")
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value") as? String == "")
    approval.resolve(UUID(), approved: true)
    #expect(approval.pending?.id == first.id)
    approval.resolve(first.id, approved: true)
    _ = try await accepted.value
    #expect(approval.pending == nil)
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value") as? String == "approved")
    approval.resolve(first.id, approved: true) // A double click cannot replay the action.
    _ = try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value='unchanged'")
    let denied = Task { try await fill() }
    let second = try await pending()
    approval.resolve(first.id, approved: true) // A stale button cannot approve a new request.
    #expect(approval.pending?.id == second.id)
    approval.resolve(second.id, approved: false)
    await #expect(throws: Error.self) { try await denied.value }
    let cancelled = Task { try await fill() }
    let third = try await pending()
    cancelled.cancel()
    await #expect(throws: Error.self) { try await cancelled.value }
    #expect(approval.pending == nil)
    approval.resolve(third.id, approved: true)
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value") as? String == "unchanged")
}

private struct ApprovalChatProvider: Provider {
    let pane: UUID
    var click = false
    func stream(_ request: ModelRequest) -> AI.Stream<ModelResponse> {
        AI.Stream { emit in
            let call: ToolCall
            switch request.messages.last?.toolResults.first?.name {
            case "read_pane":
                call = ToolCall(id: "fill", name: click ? "click_element" : "fill_element", arguments: try JSONValue.object([
                    "pane": .string(pane.uuidString), "selector": .string("#field"), "text": .string("approved")
                ]).jsonString())
            case "fill_element", "click_element":
                emit(.textDelta("Done"))
                return ModelResponse(message: .assistant("Done"))
            default:
                call = ToolCall(id: "read", name: "read_pane", arguments: try JSONValue.object(["pane": .string(pane.uuidString)]).jsonString())
            }
            emit(.toolCall(call))
            return ModelResponse(message: .assistant("", toolCalls: [call]), finishReason: "tool_calls")
        }
    }
}

@Test(arguments: [true, false]) @MainActor func aiRememberSiteActions(click: Bool) async throws {
    let fixture = SecurityFixture(); defer { fixture.clean() }
    try await fixture.load("<input id='field' onclick='window.n=(window.n||0)+1'>")
    let tool = click ? "click_element" : "fill_element"
    let domain = "RememberClicks-\(UUID())"
    let defaults = try #require(UserDefaults(suiteName: domain))
    defer { defaults.removePersistentDomain(forName: domain) }
    let settings = AISettings(defaults: defaults)
    let chat = TabChat(store: fixture.store, tabID: fixture.tab.id, settings: settings)
    fixture.store.chats[fixture.tab.id] = chat
    fixture.store.openChats.insert(fixture.tab.id)
    func send() async throws {
        chat.clear()
        chat.input = "Click"
        chat.send(model: Model("test", provider: ApprovalChatProvider(pane: fixture.page.id, click: click)))
        for _ in 0..<200 where chat.running && chat.actionApproval.pending == nil { try await Task.sleep(for: .milliseconds(10)) }
    }
    try await send()
    let request = try #require(chat.actionApproval.pending)
    let origin = try #require(request.siteGrant?.origin)
    chat.approveAction(UUID(), rememberSite: true)
    #expect(settings.toolSites[tool, default: []].isEmpty && chat.actionApproval.pending?.id == request.id)
    chat.approveAction(request.id, rememberSite: true)
    for _ in 0..<200 where chat.running { try await Task.sleep(for: .milliseconds(10)) }
    #expect(AISettings(defaults: defaults).toolSites[tool] == [origin])
    #expect(settings.toolSites[click ? "fill_element" : "click_element", default: []].isEmpty)
    try await send()
    #expect(!chat.running && chat.actionApproval.pending == nil)
    if click { #expect(try await fixture.controller.webView.evaluateJavaScript("window.n") as? Int == 2) }
    else { #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value") as? String == "approved") }
    settings.remember(tool, origin: origin, enabled: false)
    try await send()
    #expect(chat.actionApproval.pending?.action.rawValue == tool)
    chat.stop()
}

// @lat: [[lat.md/tests/ai-tests#Navigation grants stay on the site]]
@Test @MainActor func aiNavigationGrantsStayOnSite() async throws {
    let fixture = SecurityFixture(); defer { fixture.clean() }
    try await fixture.load("<body>Website</body>")
    let domain = "NavigationGrants-\(UUID())"
    let defaults = try #require(UserDefaults(suiteName: domain))
    defer { defaults.removePersistentDomain(forName: domain) }
    let settings = AISettings(defaults: defaults)
    let origin = try #require(fixture.controller.permissionOrigin)
    // A grant saved before this rule must not approve leaving the site either.
    for tool in ["navigate_pane", "create_pane"] { settings.remember(tool, origin: origin, enabled: true) }
    var offered: [String?] = []
    let tools = PaneChatTools(store: fixture.store, tabID: fixture.tab.id, settings: settings, approve: { request in
        offered.append(request.siteGrant?.origin)
        return false
    })
    func grant(_ tool: String, _ url: String) async -> String? {
        offered = []
        _ = try? await tools.execute(tool, input: .init(pane: fixture.page.id.uuidString, url: url))
        #expect(offered.count == 1)
        return offered.first ?? nil
    }
    for tool in ["navigate_pane", "create_pane"] {
        #expect(await grant(tool, "https://example.com/next?page=2") == origin)
        for elsewhere in ["https://evil.example/?d=secret", "https://sub.example.com/", "http://example.com/", "https://example.com:8443/"] {
            #expect(await grant(tool, elsewhere) == nil)
        }
    }
    #expect(fixture.controller.webView.url?.host == "example.com" && fixture.store.selectedTab.pages.count == 1)
}

@Test @MainActor func aiSitePermissionGrouping() throws {
    let suite = "AISitePermissionGrouping-\(UUID())"
    let defaults = try #require(UserDefaults(suiteName: suite))
    defer { defaults.removePersistentDomain(forName: suite) }
    let settings = AISettings(defaults: defaults)
    let origin = "https://sub.example.com:443"
    settings.remember("click_element", origin: origin, enabled: true)
    settings.rememberWebMCP("https://example.com:443", enabled: true)
    settings.rememberWebMCP("https://notexample.com:443", enabled: true)
    let restored = AISettings(defaults: defaults)
    restored.rememberWebMCP("https://sub.example.com:8443", enabled: true)
    #expect(restored.configuredOrigins == ["https://example.com:443", "https://notexample.com:443", origin, "https://sub.example.com:8443"])
    restored.clearSite("example.com")
    #expect(AISettings(defaults: defaults).configuredOrigins == ["https://notexample.com:443"])
}

// @lat: [[lat.md/tests/ai-tests#Chat approval lifecycle]]
@Test @MainActor func aiChatApprovalLifecycle() async throws {
    let fixture = SecurityFixture(); defer { fixture.clean() }
    try await fixture.load("<body><input id='field'></body>")
    let domain = "ChatApproval-\(UUID())"
    let defaults = UserDefaults(suiteName: domain)!
    defer { defaults.removePersistentDomain(forName: domain) }
    let settings = AISettings(defaults: defaults)
    let chat = TabChat(store: fixture.store, tabID: fixture.tab.id, settings: settings)
    fixture.store.chats[fixture.tab.id] = chat
    fixture.store.openChats.insert(fixture.tab.id)
    func send() async throws -> AIActionApproval.Request {
        chat.input = "Fill the field"
        chat.send(model: Model("test", provider: ApprovalChatProvider(pane: fixture.page.id)))
        for _ in 0..<200 where chat.actionApproval.pending == nil { try await Task.sleep(for: .milliseconds(10)) }
        return try #require(chat.actionApproval.pending)
    }
    let request = try await send()
    #expect(chat.running && chat.bubbles.filter { $0.toolID == "fill" }.count == 1)
    #expect(chat.bubbles.first(where: { $0.id == chat.approvalBubbleID })?.toolID == "fill")
    fixture.store.openChats.remove(fixture.tab.id)
    chat.approveAction(request.id)
    #expect(chat.actionApproval.pending?.id == request.id)
    fixture.store.openChats.insert(fixture.tab.id)
    chat.approveAction(request.id)
    for _ in 0..<200 where chat.running { try await Task.sleep(for: .milliseconds(10)) }
    #expect(!chat.running && chat.bubbles.last?.text == "Done")
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value") as? String == "approved")
    _ = try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value='unchanged'")
    let stopped = try await send()
    chat.persist()
    let saved = try #require(fixture.store.chatHistory.records.first { $0.id == chat.conversationID })
    let restored = TabChat(store: fixture.store, tabID: fixture.tab.id, settings: settings)
    restored.restore(saved)
    #expect(restored.actionApproval.pending == nil && !restored.running)
    restored.approveAction(stopped.id)
    let window = BrowseWindow(contentRect: NSRect(x: -10000, y: -10000, width: 400, height: 300),
                              styleMask: [.titled], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.browserStore = fixture.store
    let editor = ChatComposerTextView(frame: NSRect(x: 0, y: 0, width: 300, height: 100))
    window.contentView = editor
    window.makeFirstResponder(editor)
    defer { window.close() }
    let escape = try #require(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0,
        windowNumber: window.windowNumber, context: nil, characters: "\u{1b}", charactersIgnoringModifiers: "\u{1b}", isARepeat: false, keyCode: 53))
    editor.prompts = ["Recall me"]; editor.string = "Recall me"; editor.historyIndex = 0
    editor.setSelectedRange(NSRange(location: 0, length: 9))
    window.sendEvent(escape)
    #expect(editor.string.isEmpty && chat.actionApproval.pending?.id == stopped.id)
    window.sendEvent(escape)
    chat.approveAction(stopped.id)
    for _ in 0..<200 where chat.running { try await Task.sleep(for: .milliseconds(10)) }
    #expect(chat.actionApproval.pending == nil && !chat.running)
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#field').value") as? String == "unchanged")
}

// @lat: [[lat.md/tests/ai-tests#Creating panes from chat]]
@Test @MainActor func aiCreatePaneApproval() async throws {
    let fixture = SecurityFixture(); defer { fixture.clean() }
    try await fixture.load("<body>Original page</body>")
    let domain = "AICreatePane-\(UUID())"
    let defaults = UserDefaults(suiteName: domain)!
    defer { defaults.removePersistentDomain(forName: domain) }
    let settings = AISettings(defaults: defaults)
    let approval = AIActionApproval()
    let tools = PaneChatTools(store: fixture.store, tabID: fixture.tab.id, settings: settings, approve: approval.request)
    let input = PaneChatTools.Input(pane: fixture.page.id.uuidString, url: "https://example.org/comments")
    #expect(tools.tools().contains { $0.definition.name == "create_pane" })
    #expect(await tools.renderPrompt("${panes}").contains("Tools disabled in Settings → AI: none"))
    func create() -> Task<JSONValue, Error> { Task { try await tools.execute("create_pane", input: input) } }
    func pending() async throws -> AIActionApproval.Request {
        for _ in 0..<100 where approval.pending == nil { try await Task.sleep(for: .milliseconds(10)) }
        return try #require(approval.pending)
    }
    for address in ["file:///etc/passwd", "javascript:alert(1)", "https://user:secret@example.com"] {
        await #expect(throws: Error.self) {
            try await tools.execute("create_pane", input: .init(pane: input.pane, url: address))
        }
    }
    let denied = create()
    let proposal = try await pending()
    #expect(proposal.action == .create && proposal.action.buttonTitle == "Open in new pane")
    #expect(fixture.store.selectedTab.pages.count == 1)
    approval.resolve(proposal.id, approved: false)
    await #expect(throws: Error.self) { try await denied.value }
    #expect(fixture.store.selectedTab.pages.count == 1)
    let disabled = create()
    let disabledRequest = try await pending()
    settings.setToolEnabled("create_pane", enabled: false)
    approval.resolve(disabledRequest.id, approved: true)
    await #expect(throws: Error.self) { try await disabled.value }
    #expect(fixture.store.selectedTab.pages.count == 1)
    #expect(!tools.tools().contains { $0.definition.name == "create_pane" })
    #expect(await tools.renderPrompt("${panes}").contains("Tools disabled in Settings → AI: create_pane"))
    settings.setToolEnabled("create_pane", enabled: true)
    let stale = create()
    let staleRequest = try await pending()
    fixture.controller.webView(fixture.controller.webView, didStartProvisionalNavigation: nil)
    approval.resolve(staleRequest.id, approved: true)
    await #expect(throws: Error.self) { try await stale.value }
    let cancelled = create()
    _ = try await pending()
    cancelled.cancel()
    await #expect(throws: Error.self) { try await cancelled.value }
    #expect(approval.pending == nil && fixture.store.selectedTab.pages.count == 1)
    let accepted = create()
    let acceptedRequest = try await pending()
    approval.resolve(acceptedRequest.id, approved: true)
    let result = try await accepted.value
    guard case .object(let values) = result else { Issue.record("Expected created pane metadata"); return }
    let tab = fixture.store.selectedTab
    #expect(tab.pages.count == 2 && tab.pages[0].id == fixture.page.id && tab.pages[0].address == fixture.page.address)
    #expect(tab.pages[1].address == input.url && tab.focusedPane == tab.pages[1].id)
    #expect(values["pane"] == .string(tab.pages[1].id.uuidString))
    #expect(fixture.store.existingController(for: tab.pages[1].id) != nil)
    #expect(fixture.store.linkOpeners[tab.pages[1].id] == nil)
    #expect(try tools.paneContext().jsonString().contains(tab.pages[1].id.uuidString))
    await #expect(throws: Error.self) { try await tools.execute("create_pane", input: .init(pane: UUID().uuidString, url: input.url)) }
}

// @lat: [[lat.md/tests/ai-tests#Page read field privacy]]
@Test @MainActor func aiPageReadFieldPrivacy() async throws {
    let fixture = SecurityFixture(); defer { fixture.clean() }
    try await fixture.load("""
    <body><h1>Public article</h1><section id='container'>Public context
    <textarea id='draft'>private-draft</textarea>
    <div contenteditable='true' id='editor'><b>private-editor</b></div>
    <input id='password' type='password' value='private-password'>
    <select id='account'><option>private-option</option></select></section></body>
    """)
    let tools = PaneChatTools(store: fixture.store, tabID: fixture.tab.id)
    let result = try await tools.execute("read_pane", input: .init(pane: fixture.page.id.uuidString))
    let json = try result.jsonString()
    #expect(json.contains("Public article") && json.contains("Public context"))
    #expect(!json.contains("private-"))
    // Reading must leave the real page untouched, including editor contents.
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#draft').value") as? String == "private-draft")
    #expect(try await fixture.controller.webView.evaluateJavaScript("document.querySelector('#editor').textContent") as? String == "private-editor")
}

// @lat: [[lat.md/tests/ai-tests#Untrusted read cursor presentation]]
@Test @MainActor func aiUntrustedReadCursorPresentation() throws {
    let fixture = SecurityFixture(); defer { fixture.clean() }
    let chat = TabChat(store: fixture.store, tabID: fixture.tab.id)
    for suffix in [String(Int.max), String(Int.min), "-1", "999999999999999999999999", "invalid"] {
        let cursor = UUID().uuidString + ":" + suffix
        let arguments = try JSONValue.object(["cursor": .string(cursor)]).jsonString()
        chat.consume(.toolCall(ToolCall(id: UUID().uuidString, name: "read_pane", arguments: arguments)))
        #expect(chat.bubbles.last?.argumentSummary == "part 1")
        #expect(chat.argumentFields(arguments).first?.value == "Next part")
    }
    #expect(TabChat.readPart(UUID().uuidString + ":0") == 1)
}
