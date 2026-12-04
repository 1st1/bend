import SwiftUI
import AI

private typealias ViewState<Value> = SwiftUI.State<Value>

// Shared by the composer and preferred-model setting.
struct AIModelPicker: View {
    let models: [GatewayModel]
    private var availableModels: [GatewayModel] { [LocalAIProvider.catalogEntry] + models.filter { $0.id != LocalAIProvider.modelID } }
    @Binding var selection: String
    let connection: String
    @Binding var tuning: [String: ModelTuning]
    @ViewState private var presented = false
    private var label: String {
        guard !selection.isEmpty else { return "Select model" }
        let model = availableModels.first { $0.id == selection }
        let controls = AIModelControls(modelID: selection, connection: connection, advertisedEfforts: model?.advertisedEfforts)
        let options = tuning[selection] ?? .init()
        var title = (model?.name ?? selection).replacingOccurrences(
            of: #" \(([^()]+)\)$"#, with: " / $1", options: .regularExpression)
        if controls.fast && options.fast { title += " / Fast" }
        if !controls.efforts.isEmpty {
            let effort = options.effort.flatMap { controls.efforts.contains($0) ? $0 : nil }
            title += " · " + AIModelControls.effortTitle(effort)
        }
        return title
    }
    var body: some View {
        Button { presented = true } label: {
            HStack(spacing: 5) {
                Text(label).lineLimit(1).truncationMode(.middle)
                Image(systemName: "chevron.down").font(.system(size: 8, weight: .semibold))
            }.font(.system(size: 11)).padding(.horizontal, 5).frame(height: 24)
        }
        .buttonStyle(ChromeButtonStyle(pill: true))
        .accessibilityLabel("Model").accessibilityValue(label)
        .help(label)
        .popover(isPresented: $presented, arrowEdge: .bottom) {
            AIModelSearch(models: availableModels, selection: $selection, connection: connection, tuning: $tuning) { presented = false }
        }
    }
}

private struct AIModelSearch: View {
    let models: [GatewayModel]
    @Binding var selection: String
    let connection: String
    @Binding var tuning: [String: ModelTuning]
    let dismiss: () -> Void
    @ViewState private var detail: GatewayModel?
    @ViewState private var focusDetail = false
    @ViewState private var hoverTarget: String?
    @ViewState private var query = ""
    @ViewState private var highlighted: String?
    private var matches: [GatewayModel] {
        let words = query.split(whereSeparator: \.isWhitespace)
        return models.filter { model in
            words.allSatisfy { (model.id + " " + (model.name ?? "")).localizedCaseInsensitiveContains(String($0)) }
        }
    }
    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            modelList.frame(width: 320)
            if let model = detail {
                Divider()
                AIModelControlPicker(model: model, controls: controls(for: model), selections: $tuning,
                                     focusOnSelection: focusDetail, back: { detail = nil },
                                     selectModel: { selection = model.id }, dismiss: dismiss)
                    .frame(width: 190)
                    .id(model.id)
            }
        }
        .fixedSize(horizontal: true, vertical: true)
    }
    private func controls(for model: GatewayModel) -> AIModelControls {
        AIModelControls(modelID: model.id, connection: connection, advertisedEfforts: model.advertisedEfforts)
    }
    private var modelList: some View {
        ScrollViewReader { proxy in
            VStack(spacing: 0) {
                AIModelSearchField(text: $query, move: { delta in
                    move(delta)
                    proxy.scrollTo(highlighted)
                }, submit: {
                    if let model = matches.first(where: { $0.id == highlighted }) ?? matches.first { choose(model) }
                }, dismiss: dismiss).frame(height: 24).padding(10)
                Divider()
                ScrollView {
                    LazyVStack(spacing: 2) {
                        ForEach(matches) { model in
                            Button { choose(model) } label: {
                                HStack(spacing: 8) {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(model.name ?? model.id).font(.system(size: 12))
                                        Text(model.id).font(.system(size: 10)).foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    if selection == model.id { Image(systemName: "checkmark").font(.system(size: 11)) }
                                    if controls(for: model).available {
                                        Image(systemName: "chevron.right").font(.system(size: 10)).foregroundStyle(.secondary)
                                    }
                                }.padding(8).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .background(highlighted == model.id ? Color.accentColor.opacity(0.15) : .clear, in: RoundedRectangle(cornerRadius: 6))
                            .onHover { inside in
                                if inside {
                                    highlighted = model.id
                                    hoverTarget = model.id
                                } else if hoverTarget == model.id {
                                    hoverTarget = nil
                                }
                            }
                            .id(model.id)
                        }
                        if matches.isEmpty {
                            Text(models.isEmpty ? "No models loaded. Refresh in Settings → AI." : "No matching models")
                                .font(.callout).foregroundStyle(.secondary).padding(20)
                        }
                    }.padding(6)
                }.frame(height: 320)
                .onAppear { highlighted = matches.contains(where: { $0.id == selection }) ? selection : matches.first?.id; proxy.scrollTo(highlighted, anchor: .center) }
                .onChange(of: query) { _, _ in
                    hoverTarget = nil
                    detail = nil
                    highlighted = matches.first?.id
                    proxy.scrollTo(highlighted, anchor: .top)
                }
            }
        }
        .task(id: hoverTarget) {
            guard let id = hoverTarget, let model = models.first(where: { $0.id == id }) else { return }
            do { try await Task.sleep(for: .milliseconds(200)) } catch { return }
            focusDetail = false
            detail = controls(for: model).available ? model : nil
        }
        .onExitCommand(perform: dismiss)
    }
    private func move(_ delta: Int) {
        guard !matches.isEmpty else { highlighted = nil; return }
        hoverTarget = nil
        detail = nil
        let current = matches.firstIndex(where: { $0.id == highlighted }) ?? 0
        highlighted = matches[min(matches.count - 1, max(0, current + delta))].id
    }
    private func choose(_ model: GatewayModel) {
        hoverTarget = nil
        focusDetail = true
        selection = model.id
        if controls(for: model).available { detail = model }
        else { dismiss() }
    }
}

enum AIPaneTool: String, CaseIterable, Identifiable {
    case read = "read_pane", navigate = "navigate_pane", create = "create_pane"
    case click = "click_element", fill = "fill_element"
    case selection = "get_selected_text", screenshot = "take_screenshot"
    case systemInfo = "get_system_info", location = "get_current_location"
    var id: String { rawValue }
    var title: String {
        switch self {
        case .read: "Read page"
        case .navigate: "Navigate panes"
        case .create: "Open a new pane"
        case .click: "Click elements"
        case .fill: "Fill text fields"
        case .selection: "Selected text"
        case .screenshot: "Page screenshot"
        case .systemInfo: "System info"
        case .location: "Current location"
        }
    }
    var summary: String {
        switch self {
        case .read: "Read page text and find interactive elements."
        case .navigate: "Open a web address in an existing pane."
        case .create: "Open a web address beside an existing pane in this tab."
        case .click: "Click links, buttons, and other page elements."
        case .fill: "Enter text in ordinary fields without submitting."
        case .selection: "Read selected webpage text. Form and editor selections require approval."
        case .screenshot: "Share the visible webpage image after approval, including any visible personal information."
        case .systemInfo: "Share macOS and Bend versions, date, time, and timezone after approval."
        case .location: "Share current coordinates and accuracy after approval and macOS permission."
        }
    }
}
