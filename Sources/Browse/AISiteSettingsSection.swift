import SwiftUI
import BrowseCore
private typealias SiteViewState<Value> = SwiftUI.State<Value>

struct AISiteSettingsSection: View {
    @ObservedObject var settings: AISettings
    @SiteViewState private var search = ""
    private func origins(_ values: Set<String>, for site: String) -> [String] {
        values.filter { URL(string: $0).flatMap(SiteDisplayDomain.label) == site }.sorted()
    }
    private struct SiteRow: Hashable {
        let site: String
        let tools: [String: [String]]
        let web: [String]
    }
    private var rows: [SiteRow] {
        settings.configuredSites.map { site in
            SiteRow(site: site, tools: settings.toolSites.mapValues { origins($0, for: site) }.filter { !$0.value.isEmpty },
                    web: origins(settings.webMCPSites, for: site))
        }
    }
    private func grant(_ title: String, resetLabel: String, reset: @escaping () -> Void) -> some View {
        HStack(spacing: 4) {
            Text(verbatim: title)
            Button(action: reset) {
                Image(systemName: "xmark.circle.fill")
                    .foregroundStyle(.secondary)
                    .frame(width: 22, height: 22)
                    .contentShape(Rectangle())
            }.buttonStyle(.plain)
                .help(resetLabel)
                .accessibilityLabel(resetLabel)
        }
    }
    var body: some View {
        Section("Site permissions") {
            TextField("Search domains or origins", text: $search)
            let query = search.trimmingCharacters(in: .whitespacesAndNewlines)
            let sites = rows.filter { row in
                query.isEmpty || row.site.localizedCaseInsensitiveContains(query)
                    || (row.web + row.tools.values.flatMap { $0 }).contains { $0.localizedCaseInsensitiveContains(query) }
            }
            if sites.isEmpty {
                Text(query.isEmpty ? "No saved site permissions" : "No matching sites").foregroundStyle(.secondary)
            } else {
                Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 0) {
                    GridRow {
                        Text("Domain").frame(maxWidth: .infinity, alignment: .leading)
                        Text("Tools").frame(maxWidth: .infinity, alignment: .leading)
                        Text("WebMCP").frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .font(.caption.bold())
                    .foregroundStyle(.secondary)
                    .padding(.vertical, 8)
                    ForEach(sites, id: \.self) { row in
                        let site = row.site
                        let tools = AIPaneTool.allCases.filter { row.tools[$0.rawValue] != nil }
                        Divider().gridCellUnsizedAxes(.horizontal)
                        GridRow {
                            Text(verbatim: site).textSelection(.enabled)
                            if tools.isEmpty { Text("Default").foregroundStyle(.secondary) } else {
                                VStack(alignment: .leading, spacing: 6) {
                                    ForEach(tools) { tool in
                                        let origins = row.tools[tool.rawValue] ?? []
                                        ForEach(origins, id: \.self) { origin in
                                            grant(origins.count == 1 ? tool.title : "\(tool.title) — \(origin)",
                                                  resetLabel: "Reset \(tool.title) for \(origin)") {
                                                settings.remember(tool.rawValue, origin: origin, enabled: false)
                                            }
                                        }
                                    }
                                }
                            }
                            if row.web.isEmpty { Text("Default").foregroundStyle(.secondary) } else {
                                VStack(alignment: .leading, spacing: 6) {
                                    ForEach(row.web, id: \.self) { origin in
                                        grant(row.web.count == 1 ? "Allowed" : origin, resetLabel: "Reset WebMCP for \(origin)") {
                                            settings.rememberWebMCP(origin, enabled: false)
                                        }
                                    }
                                }
                            }
                        }
                        .padding(.vertical, 10)
                    }
                }
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity)
            }
        }
    }
}
