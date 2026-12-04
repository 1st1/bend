import WebKit
import AI

// @lat: [[lat.md/architecture/ai#Page-declared tools]]
enum WebMCP {
    @MainActor static func install(in controller: WKUserContentController) {
        guard !controller.userScripts.contains(where: { $0.source == registration }) else { return }
        controller.addUserScript(WKUserScript(source: registration, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    // Keep registrations in the document that owns the callbacks. No native
    // message handler or browser capabilities are exposed to page JavaScript.
    static let registration = #"""
    (() => {
      if (!isSecureContext || !['https:', 'http:'].includes(location.protocol) ||
          document.modelContext || navigator.modelContext) return;
      const tools = new Map();
      const register = (tool, options = {}) => {
        if (!tool || typeof tool.name !== 'string' || !tool.name || typeof tool.execute !== 'function')
          throw new TypeError('Invalid WebMCP tool');
        if (options.signal?.aborted) return;
        if (tools.has(tool.name)) throw new Error('Tool already registered');
        const entry = {...tool};
        tools.set(entry.name, entry);
        options.signal?.addEventListener('abort', () => {
          if (tools.get(entry.name) === entry) tools.delete(entry.name);
        }, {once:true});
      };
      const context = {
        registerTool: async (tool, options) => register(tool, options),
        unregisterTool: name => tools.delete(name),
        clearContext: () => tools.clear(),
        provideContext: ({tools: next = []}) => { tools.clear(); next.forEach(tool => register(tool)); }
      };
      Object.defineProperty(document, 'modelContext', {value:context, configurable:true});
      Object.defineProperty(navigator, 'modelContext', {value:context, configurable:true});
      Object.defineProperty(window, '__bendWebMCPTools', {value:tools});
    })();
    """#

    private static let prelude = #"""
    if (location.href !== expectedURL || !['https:', 'http:'].includes(location.protocol))
      throw new Error('Page changed. Discover page tools again.');
    const entries = new Map();
    const add = (name, tool, execute, identity) => {
      if (typeof name !== 'string' || !name || typeof execute !== 'function') return;
      if (entries.has(name)) throw new Error('Ambiguous page tool: ' + name);
      entries.set(name, {tool, execute, identity});
    };
    const legacy = window.webMCP?.availableTools ??
      (typeof mcp !== 'undefined' ? mcp?.availableTools : null);
    for (const registry of [window.__bendWebMCPTools, legacy]) {
      if (!(registry instanceof Map)) continue;
      for (const [name, tool] of registry) {
        if (typeof tool?.execute === 'function') add(name, tool, tool.execute.bind(tool), tool.execute);
      }
    }
    const context = document.modelContext;
    if (context?.getTools && context.executeTool) {
      for (const tool of await context.getTools()) {
        if (tool.source === window && tool.origin === location.origin)
          add(tool.name, tool, args => context.executeTool(tool, args), context);
      }
    }
    const encode = value => {
      const json = JSON.stringify(value ?? null);
      if (!json || json.length > 128000) throw new Error('WebMCP response is too large or not JSON.');
      return json;
    };
    """#

    private static let descriptors = #"""
    return encode(Array.from(entries, ([name, {tool}]) => ({
      name, description: tool.description || '', inputSchema: tool.inputSchema ?? {type:'object',properties:{}}
    })));
    """#

    // Toolbar inspection must not replace a running agent's discovery snapshot.
    static let preview = prelude + "\nreturn encode(Array.from(entries, ([name, {tool}]) => ({name, description: tool.description || ''})));"
    static let list = prelude + "\nwindow.__bendWebMCPSnapshot = {entries, expectedURL, discoveryID};\n" + descriptors

    static let call = prelude + #"""

    const snapshot = window.__bendWebMCPSnapshot;
    const current = entries.get(toolName);
    if (!current || snapshot?.discoveryID !== discoveryID || snapshot.expectedURL !== expectedURL ||
        snapshot.entries.get(toolName)?.identity !== current.identity)
      throw new Error('This page tool changed. Send a new message to refresh the available tools.');
    const result = await snapshot.entries.get(toolName).execute(JSON.parse(inputJSON));
    if (result?.isError) throw new Error(encode(result.content));
    return encode(result);
    """#

    private struct Entry: Decodable {
        let name: String
        let description: String
        let inputSchema: JSONValue
    }

    @MainActor static func tools(store: BrowserStore?, tabID: UUID, settings: AISettings, local: Bool) async -> [Tool] {
        guard let store, !store.isPrivate,
              let tab = store.session.workspaces.flatMap(\.tabs).first(where: { $0.id == tabID }) else { return [] }
        var registry: [(Tool, @MainActor () -> Bool)] = []
        var names = Set<String>()
        for page in tab.pages {
            guard !Task.isCancelled else { return [] }
            guard let controller = store.existingController(for: page.id), controller.webMCPEnabled(in: settings),
                  let url = controller.webView.url else { continue }
            let revision = controller.aiNavigationRevision
            let snapshot = UUID().uuidString
            let current: @MainActor @Sendable () -> Bool = { [weak store, weak controller] in
                guard let store, let controller, !store.isPrivate, controller.webMCPEnabled(in: settings),
                      store.existingController(for: page.id) === controller, controller.aiNavigationRevision == revision,
                      controller.webView.url == url else { return false }
                return store.session.workspaces.flatMap(\.tabs).first(where: { $0.id == tabID })?.pages.contains(where: { $0.id == page.id }) == true
            }
            guard let json = try? await controller.webView.callAsyncJavaScript(list,
                arguments: ["expectedURL": url.absoluteString, "discoveryID": snapshot], in: nil, contentWorld: .page) as? String,
                  json.utf8.count <= 128_000, current(),
                  let entries = try? JSONDecoder().decode([Entry].self, from: Data(json.utf8)) else { continue }
            for entry in entries {
                guard case .object(let fields) = entry.inputSchema, entry.name.utf8.count <= 256 else { continue }
                // The widget also accepts a bare map of parameter names to schemas.
                let schema: JSONValue = fields["type"]?.string == nil
                    ? .object(["type": .string("object"), "properties": entry.inputSchema]) : entry.inputSchema
                guard schema["type"] == .string("object") else { continue }
                let stem = "webmcp_" + String(entry.name.utf8.prefix(48).map {
                    (65...90).contains($0) || (97...122).contains($0) || (48...57).contains($0) || $0 == 45
                        ? Character(UnicodeScalar($0)) : "_"
                })
                var alias = stem, suffix = 2
                while !names.insert(alias).inserted { alias = "\(stem)_\(suffix)"; suffix += 1 }
                let definition = ToolDefinition(name: alias,
                    description: "\(entry.description) (Page: \(url.host ?? ""), pane: \(page.id.uuidString))", parameters: schema)
                if local, (try? LocalDeferredTool(definition)) == nil { continue }
                let tool = Tool(definition: definition) { @MainActor [weak controller] arguments, _ in
                    try Task.checkCancellation()
                    guard current(), let controller else { throw AIError.configuration("This page tool is no longer enabled or its page changed.") }
                    let input = try arguments.jsonString()
                    guard case .object = arguments, input.utf8.count <= 8192 else { throw AIError.configuration("Invalid or oversized page tool arguments.") }
                    let result = try await controller.webView.callAsyncJavaScript(call, arguments: [
                        "expectedURL": url.absoluteString, "discoveryID": snapshot, "toolName": entry.name, "inputJSON": input
                    ], in: nil, contentWorld: .page)
                    try Task.checkCancellation()
                    guard current(), let json = result as? String, json.utf8.count <= 128_000 else {
                        throw AIError.invalidResponse("Page access changed or the WebMCP response is invalid.")
                    }
                    return ToolOutput(value: try JSONDecoder().decode(JSONValue.self, from: Data(json.utf8)))
                }
                registry.append((tool, current))
            }
        }
        return registry.compactMap { $0.1() ? $0.0 : nil }
    }
}

extension PageController {
    func webMCPEnabled(in settings: AISettings) -> Bool {
        guard !isPrivate, !isStartPage, !webView.isLoading, let origin = permissionOrigin else { return false }
        return webMCPEnabledRevision == aiNavigationRevision || settings.webMCPSites.contains(origin)
    }
}
