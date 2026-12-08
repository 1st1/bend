import SwiftUI
private typealias SiteViewState<Value> = SwiftUI.State<Value>

struct AISiteSettingsSection: View {
    @ObservedObject var settings: AISettings
    @SiteViewState private var search = ""
    private struct SiteRow: Hashable {
        let origin: String
        let tools: [AIPaneTool]
        let web: Bool
    }
    private var rows: [SiteRow] {
        settings.configuredOrigins.map { origin in
            SiteRow(origin: origin, tools: AIPaneTool.allCases.filter { settings.toolSites[$0.rawValue]?.contains(origin) == true },
                    web: settings.webMCPSites.contains(origin))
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
            TextField("Search origins", text: $search)
            let query = search.trimmingCharacters(in: .whitespacesAndNewlines)
            let sites = rows.filter { row in
                query.isEmpty || row.origin.localizedCaseInsensitiveContains(query)
            }
            if sites.isEmpty {
                Text(query.isEmpty ? "No saved site permissions" : "No matching sites").foregroundStyle(.secondary)
            } else {
                Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 0) {
                    GridRow {
                        Text("Origin").frame(maxWidth: .infinity, alignment: .leading)
                        Text("Tools").frame(maxWidth: .infinity, alignment: .leading)
                        Text("WebMCP").frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .font(.caption.bold())
                    .foregroundStyle(.secondary)
                    .padding(.vertical, 8)
                    ForEach(sites, id: \.self) { row in
                        let origin = row.origin
                        Divider().gridCellUnsizedAxes(.horizontal)
                        GridRow {
                            Text(verbatim: origin).textSelection(.enabled)
                            if row.tools.isEmpty { Text("Default").foregroundStyle(.secondary) } else {
                                VStack(alignment: .leading, spacing: 6) {
                                    ForEach(row.tools) { tool in
                                        grant(tool.title, resetLabel: "Reset \(tool.title) for \(origin)") {
                                            settings.remember(tool.rawValue, origin: origin, enabled: false)
                                        }
                                    }
                                }
                            }
                            if !row.web { Text("Default").foregroundStyle(.secondary) } else {
                                grant("Allowed", resetLabel: "Reset WebMCP for \(origin)") {
                                    settings.rememberWebMCP(origin, enabled: false)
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
