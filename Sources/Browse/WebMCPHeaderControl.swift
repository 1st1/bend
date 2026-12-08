import SwiftUI
import WebKit

private typealias ViewState<Value> = SwiftUI.State<Value>

struct WebMCPHeaderControl: View {
    let chat: TabChat
    @ObservedObject var store: BrowserStore
    @ObservedObject var settings: AISettings
    let onLeft: Bool
    let panelWidth: CGFloat
    let trailingInset: CGFloat
    let focusInput: () -> Void
    @ViewState private var expanded = false
    @ViewState private var catalog: Catalog?

    private struct Entry: Decodable, Identifiable, Equatable {
        let name: String
        let description: String
        var id: String { name }
    }
    private struct Page: Equatable {
        let pane: UUID
        let revision: UUID
        let url: URL
        let origin: String
    }
    private struct Catalog: Equatable {
        let page: Page
        let tools: [Entry]
    }

    private var controller: PageController? {
        guard !store.isPrivate, store.selectedTab.id == chat.tabID, store.openChats.contains(chat.tabID) else { return nil }
        return store.existingController(for: store.selectedTab.focusedPane)
    }
    private var page: Page? {
        guard let controller, !controller.webView.isLoading, !controller.isStartPage,
              let url = controller.webView.url, let origin = controller.permissionOrigin else { return nil }
        return Page(pane: store.selectedTab.focusedPane, revision: controller.aiNavigationRevision, url: url, origin: origin)
    }

    var body: some View {
        let target = page
        let entries = catalog?.page == target ? catalog?.tools ?? [] : []
        ZStack {
            if let target, !entries.isEmpty {
                button(target: target, entries: entries)
                    .onDisappear { expanded = false }
            }
        }
        .task(id: store.selectedTab.focusedPane) { await observeCatalog() }
    }

    private func button(target: Page, entries: [Entry]) -> some View {
        let enabled = controller?.webMCPEnabled(in: settings) == true
        let title = "WebMCP \(entries.count), \(enabled ? "enabled" : "disabled")"
        let width = ChatToolCountPill.buttonWidth(count: entries.count, checked: enabled)
        let secondRow = onLeft && panelWidth < 260
        return ChatHeaderButton(symbol: "", label: title, visibleTitle: "WebMCP", badgeCount: entries.count, badgeChecked: enabled, controlWidth: width,
            trailingInset: secondRow ? 10 : trailingInset, verticalOffset: secondRow ? 30 : 0,
            onLeft: onLeft, panelWidth: panelWidth, chat: chat, action: { expanded.toggle() })
            .frame(width: width, height: 28)
            .popover(isPresented: $expanded, arrowEdge: .bottom) {
                VStack(alignment: .leading, spacing: 10) {
                    Text(verbatim: target.origin).font(.headline).textSelection(.enabled)
                    ScrollView {
                        VStack(alignment: .leading, spacing: 8) {
                            ForEach(entries) { entry in
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(verbatim: entry.name).bold()
                                    Text(verbatim: entry.description).foregroundStyle(.secondary)
                                }
                            }
                        }.frame(maxWidth: .infinity, alignment: .leading)
                    }.frame(maxHeight: 220)
                    Divider()
                    if !enabled {
                        Button("Enable WebMCP") { change(.once, for: target) }
                    }
                    if !settings.webMCPSites.contains(target.origin) {
                        Button("Always enable for this origin") { change(.always, for: target) }
                    }
                    if enabled {
                        Button("Disable WebMCP") { change(.disable, for: target) }
                    }
                }.padding(14).frame(width: 300, alignment: .leading)
            }
            .onChange(of: expanded) { _, open in if !open { focusInput() } }
    }

    private func observeCatalog() async {
        // The widget registry is a plain Map with no change notification.
        // Keep observing even when empty: sites can register tools after load.
        while !Task.isCancelled {
            if let current = page, let controller {
                let value = try? await controller.webView.callAsyncJavaScript(WebMCP.preview,
                    arguments: ["expectedOrigin": current.origin], in: nil, contentWorld: .page)
                guard !Task.isCancelled else { return }
                if page == current {
                    let list = (value as? String).flatMap { try? JSONDecoder().decode([Entry].self, from: Data($0.utf8)) }
                    let next = Catalog(page: current, tools: list ?? [])
                    if catalog != next { catalog = next }
                }
            } else if catalog != nil { catalog = nil }
            do { try await Task.sleep(for: .seconds(2)) } catch { return }
        }
    }

    private enum Change { case once, always, disable }
    private func change(_ choice: Change, for displayed: Page) {
        defer { expanded = false }
        guard page == displayed, let controller else { return }
        switch choice {
        case .once: controller.webMCPEnabledRevision = displayed.revision
        case .always: settings.rememberWebMCP(displayed.origin, enabled: true)
        case .disable:
            controller.webMCPEnabledRevision = nil
            settings.rememberWebMCP(displayed.origin, enabled: false)
        }
    }
}
