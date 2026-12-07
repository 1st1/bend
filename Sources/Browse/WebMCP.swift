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
    // Tools follow the page's live registry within an origin; routes, reloads
    // and re-registration never invalidate them. Matches WebsitePermission.origin.
    if (!['https:', 'http:'].includes(location.protocol) || expectedOrigin !==
        `${location.protocol}//${location.hostname}:${location.port || (location.protocol === 'https:' ? 443 : 80)}`)
      throw new Error('The pane is no longer on ' + expectedOrigin + '.');
    const entries = new Map();
    const add = (name, tool, execute) => {
      if (typeof name !== 'string' || !name || typeof execute !== 'function') return;
      if (entries.has(name)) throw new Error('Ambiguous page tool: ' + name);
      entries.set(name, {tool, execute});
    };
    const legacy = window.webMCP?.availableTools ??
      (typeof mcp !== 'undefined' ? mcp?.availableTools : null);
    for (const registry of [window.__bendWebMCPTools, legacy]) {
      if (!(registry instanceof Map)) continue;
      for (const [name, tool] of registry) {
        if (typeof tool?.execute === 'function') add(name, tool, tool.execute.bind(tool));
      }
    }
    const context = document.modelContext;
    if (context?.getTools && context.executeTool) {
      for (const tool of await context.getTools()) {
        if (tool.source === window && tool.origin === location.origin)
          add(tool.name, tool, args => context.executeTool(tool, args));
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

    static let preview = prelude + "\nreturn encode(Array.from(entries, ([name, {tool}]) => ({name, description: tool.description || ''})));"
    static let list = prelude + descriptors

    static let call = prelude + #"""

    const current = entries.get(toolName);
    if (!current) throw new Error('The page does not currently register a tool named ' + toolName + '.');
    const result = await current.execute(JSON.parse(inputJSON));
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
        var registry: [(Tool, @MainActor () -> String?)] = []
        var names = Set<String>()
        for page in tab.pages {
            guard !Task.isCancelled else { return [] }
            guard let controller = store.existingController(for: page.id), controller.webMCPEnabled(in: settings),
                  let origin = controller.permissionOrigin else { continue }
            // A tool is keyed by pane, origin and name. It is resolved in the
            // live document at call time, so only consent and origin can block it.
            let blocked: @MainActor @Sendable () -> String? = { [weak store, weak controller] in
                guard let store, let controller, !store.isPrivate, store.existingController(for: page.id) === controller,
                      store.session.workspaces.flatMap(\.tabs).first(where: { $0.id == tabID })?.pages.contains(where: { $0.id == page.id }) == true
                else { return "This pane is no longer available." }
                guard controller.permissionOrigin == origin else { return "This tool belongs to \(origin), but its pane is now on another site." }
                return controller.webMCPGranted(in: settings) ? nil : "WebMCP is no longer enabled for \(origin). Do not retry this tool."
            }
            guard let json = try? await controller.webView.callAsyncJavaScript(list,
                arguments: ["expectedOrigin": origin], in: nil, contentWorld: .page) as? String,
                  json.utf8.count <= 128_000, blocked() == nil,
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
                    description: "\(entry.description) (Page: \(origin), pane: \(page.id.uuidString))", parameters: schema)
                if local, (try? LocalDeferredTool(definition)) == nil { continue }
                let tool = Tool(definition: definition) { @MainActor [weak controller] arguments, _ in
                    try Task.checkCancellation()
                    // A reload or navigation by an earlier step may still be in flight.
                    for _ in 0..<100 where controller?.webView.isLoading == true { try await Task.sleep(for: .milliseconds(100)) }
                    let problem = blocked()
                    guard problem == nil, let controller else { throw AIError.configuration(problem ?? "This pane is no longer available.") }
                    let input = try arguments.jsonString()
                    guard case .object = arguments, input.utf8.count <= 8192 else { throw AIError.configuration("Invalid or oversized page tool arguments.") }
                    let result = try await controller.webView.callAsyncJavaScript(call, arguments: [
                        "expectedOrigin": origin, "toolName": entry.name, "inputJSON": input
                    ], in: nil, contentWorld: .page)
                    try Task.checkCancellation()
                    if let problem = blocked() { throw AIError.configuration(problem) }
                    guard let json = result as? String, json.utf8.count <= 128_000 else {
                        throw AIError.invalidResponse("The WebMCP response is invalid.")
                    }
                    return ToolOutput(value: try JSONDecoder().decode(JSONValue.self, from: Data(json.utf8)))
                }
                registry.append((tool, blocked))
            }
        }
        return registry.compactMap { $0.1() == nil ? $0.0 : nil }
    }
}

extension PageController {
    func webMCPEnabled(in settings: AISettings) -> Bool { !webView.isLoading && webMCPGranted(in: settings) }
    /// Consent alone, so a call that itself reloads the page can still return.
    func webMCPGranted(in settings: AISettings) -> Bool {
        guard !isPrivate, !isStartPage, let origin = permissionOrigin else { return false }
        return webMCPEnabledRevision == aiNavigationRevision || settings.webMCPSites.contains(origin)
    }
}
