import SwiftUI
import BrowseCore

private typealias MediaViewState<Value> = SwiftUI.State<Value>

struct SidebarMediaPlayer: View {
    @ObservedObject var coordinator: WindowMediaCoordinator
    @ObservedObject var store: BrowserStore
    var floating = false
    @MediaViewState<Bool> private var hovered = false
    @MediaViewState private var sourceMenu = MediaSourceMenu()
    @MediaViewState private var previewID: String?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver

    var body: some View {
        if let source = coordinator.selected {
            let inline = source.state.videoID.map { previewID == source.id + ":" + $0 } == true
            VStack(spacing: 0) {
                HStack(spacing: 4) {
                    Button {
                        previewID = nil
                        store.revealPage(source.paneID)
                    } label: {
                        HStack(spacing: 7) {
                            if let page = store.existingController(for: source.paneID) {
                                SidebarMediaIcon(page: page)
                            } else { Image(systemName: "music.note").frame(width: 14, height: 14) }
                            Text(source.state.title)
                                .font(.system(size: 11, weight: .medium))
                                .foregroundStyle(.white.opacity(0.9))
                                .lineLimit(1).truncationMode(.tail)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain).help(source.state.title + " — Show playing pane")
                    if inline { sourcePicker(source) }
                    HStack(spacing: 4) {
                        videoMenu(source)
                        Button { coordinator.dismiss() } label: { Image(systemName: "xmark") }
                            .help("Dismiss player")
                    }
                    .buttonStyle(ChromeButtonStyle())
                    .opacity(hovered || voiceOver ? 1 : 0)
                    .allowsHitTesting(hovered || voiceOver)
                    .accessibilityHidden(!hovered && !voiceOver)
                    .animation(reduceMotion ? nil : .easeInOut(duration: 0.1), value: hovered)
                }
                .padding(.horizontal, store.sidebarWidth < 140 ? 6 : 12)
                .frame(height: Chrome.paneHeaderHeight)
                if let videoID = source.state.videoID, previewID == source.id + ":" + videoID,
                   let page = store.existingController(for: source.paneID) {
                    Color.black.aspectRatio(16.0 / 9, contentMode: .fit)
                        .overlay { SidebarLiveVideo(page: page, state: source.state) { previewID = nil } }
                        .overlay {
                            let visible = hovered || !source.state.playing || voiceOver
                            videoControls(source)
                                .opacity(visible ? 1 : 0)
                                .allowsHitTesting(visible)
                                .accessibilityHidden(!visible)
                                .animation(reduceMotion ? nil : .easeInOut(duration: 0.15), value: visible)
                        }
                        .id(previewID)
                }
                VStack(alignment: .leading, spacing: 7) {
                    if !inline {
                        Text(source.state.artist.isEmpty ? source.state.site : "\(source.state.artist) · \(source.state.site)")
                            .font(.system(size: 10)).foregroundStyle(.white.opacity(0.55)).lineLimit(1)
                            .truncationMode(.tail)
                            .frame(maxWidth: .infinity, alignment: .center)
                    }
                    SidebarMediaProgress(source: source, timeline: source.state.timeline, coordinator: coordinator)
                        .id(source.id + ":" + source.state.playerID)
                    if !inline { audioControls(source) }
                    if let error = coordinator.commandError {
                        Text(error).font(.system(size: 10)).foregroundStyle(.white.opacity(0.55))
                    }
                }
                .padding(.horizontal, store.sidebarWidth < 140 ? 6 : 10)
                .padding(.vertical, inline ? 5 : (store.sidebarWidth < 140 ? 6 : 10))
                .frame(maxWidth: .infinity, alignment: .leading)

            }
            .background { FloatingPanelBackground(appearance: store.floatingPanelGlass) }
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .contentShape(Rectangle())
            .onHover { hovered = $0 }
            .onChange(of: source.id + ":" + (source.state.videoID ?? "")) { _, _ in previewID = nil }
            .onDisappear { hovered = false; previewID = nil }
            .background(WindowDragArea(excluded: true))
            // The docked canvas supplies the inner gap; floating cards inset both edges.
            .padding(store.sidebarSide == .left ? .leading : .trailing, PaneGeometry.gap)
            .padding(store.sidebarSide == .left ? .trailing : .leading, floating ? PaneGeometry.gap : 0)
            .padding(.vertical, PaneGeometry.gap)
            .accessibilityElement(children: .contain)
            .accessibilityLabel("Now playing")
        }
    }

    @ViewBuilder private func videoMenu(_ source: SidebarMediaSource) -> some View {
        if let videoID = source.state.videoID {
            let key = source.id + ":" + videoID
            Menu {
                Button(previewID == key ? "Return Video to Tab" : "Move Video to Sidebar") {
                    previewID = previewID == key ? nil : key
                }
                Button("Pop Out Video") {
                    Task {
                        await coordinator.send("bendPopOut", to: source)
                        if coordinator.commandError == nil && previewID == key { previewID = nil }
                    }
                }.disabled(!source.state.actions.contains("bendPopOut"))
            } label: { Image(systemName: "video") }
            .menuStyle(.button).menuIndicator(.hidden).fixedSize()
            .help("Video options").accessibilityLabel("Video options")
        }
    }

    @ViewBuilder private func audioControls(_ source: SidebarMediaSource) -> some View {
        HStack(spacing: 0) {
            Spacer(minLength: 0)
            control("backward.end.fill", action: "previoustrack", help: "Previous track", source: source)
            control(source.state.playing ? "pause.fill" : "play.fill", action: source.state.playing ? "pause" : "play",
                    help: source.state.playing ? "Pause" : "Play", source: source)
            control("forward.end.fill", action: "nexttrack", help: "Next track", source: source)
            Spacer(minLength: 0)
        }.frame(maxWidth: .infinity)
        .overlay(alignment: .leading) { if store.sidebarWidth >= 200 { sourcePicker(source) } }
        if store.sidebarWidth < 200 { sourcePicker(source) }
    }

    private func videoControls(_ source: SidebarMediaSource) -> some View {
        let toggle = source.state.playing ? "pause" : "play"
        return HStack(spacing: 8) {
            videoSkip(-10, source: source)
            glassButton(toggle + ".fill", size: 46, label: source.state.playing ? "Pause" : "Play") {
                Task { await coordinator.send(toggle, to: source) }
            }.disabled(!source.state.actions.contains(toggle))
            videoSkip(10, source: source)
        }
    }

    private func videoSkip(_ seconds: Double, source: SidebarMediaSource) -> some View {
        glassButton(seconds < 0 ? "gobackward.10" : "goforward.10", size: 34,
                    label: seconds < 0 ? "Back 10 seconds" : "Forward 10 seconds") {
            guard let timeline = source.state.timeline else { return }
            let target = min(timeline.duration, max(0, timeline.position() + seconds))
            Task { await coordinator.send("seekto", to: source, value: target) }
        }.disabled(source.state.timeline == nil || !source.state.actions.contains("seekto"))
    }

    private func glassButton(_ icon: String, size: CGFloat, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: size * 0.46, weight: .semibold))
                .frame(width: size, height: size).contentShape(Circle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(.white)
        .glassEffect(.clear.tint(.black.opacity(0.20)).interactive(), in: Circle())
        .help(label).accessibilityLabel(label)
    }

    @ViewBuilder private func sourcePicker(_ selected: SidebarMediaSource) -> some View {
        if let next = coordinator.sources.first(where: { $0.id != selected.id }) {
            Button {
                sourceMenu.show(sources: coordinator.sources, selectedID: coordinator.selectedID,
                    favicon: { store.existingController(for: $0)?.favicon }) { id in
                    guard let item = coordinator.sources.first(where: { $0.id == id }) else { return }
                    coordinator.select(item)
                    store.revealPage(item.paneID)
                }
            } label: {
                HStack(spacing: 4) {
                    HStack(spacing: 3) {
                        sourceIcon(selected)
                        sourceIcon(next)
                    }
                    .fixedSize()
                    .frame(width: 27.5, alignment: .leading)
                    .mask(LinearGradient(stops: [
                        .init(color: .white, location: 0),
                        .init(color: .white, location: 0.7),
                        .init(color: .clear, location: 1)
                    ], startPoint: .leading, endPoint: .trailing))
                    Image(systemName: "chevron.down")
                        .font(.system(size: 8, weight: .semibold))
                }
                .frame(height: 24)
                .contentShape(Rectangle())
            }
            .buttonStyle(ChromeButtonStyle(pill: true, colorOnHover: true))
            .background(MediaSourceMenuAnchor(menu: sourceMenu))
            .fixedSize()
            .help("Switch player (\(coordinator.sources.count) players)")
            .accessibilityLabel("\(coordinator.sources.count) players")
            .accessibilityValue(selected.state.title)
        }
    }

    @ViewBuilder private func sourceIcon(_ source: SidebarMediaSource) -> some View {
        if let page = store.existingController(for: source.paneID) {
            SidebarMediaIcon(page: page)
        } else {
            Image(systemName: "music.note").frame(width: 14, height: 14)
        }
    }

    private func control(_ symbol: String, action: String, help: String, source: SidebarMediaSource) -> some View {
        Button { Task { await coordinator.send(action, to: source) } } label: { Image(systemName: symbol) }
            .buttonStyle(ChromeButtonStyle())
            .disabled(!source.state.actions.contains(action)).help(help).accessibilityLabel(help)
    }
}

private struct SidebarMediaProgress: View {
    let source: SidebarMediaSource
    let timeline: MediaTimeline?
    let coordinator: WindowMediaCoordinator
    @MediaViewState<Double?> private var scrubPosition: Double?

    var body: some View {
        TimelineView(.animation(minimumInterval: 0.25, paused: (timeline?.rate ?? 0) == 0 || scrubPosition != nil)) { _ in
            let position = timeline.map { min($0.duration, scrubPosition ?? $0.position()) } ?? 0
            VStack(spacing: 2) {
                if let timeline, source.state.actions.contains("seekto") {
                    MediaProgressSlider(value: Binding(get: { position }, set: { scrubPosition = $0 }), duration: timeline.duration) { editing in
                        if editing { scrubPosition = position }
                        else if let target = scrubPosition {
                            scrubPosition = nil
                            Task { await coordinator.send("seekto", to: source, value: target) }
                        }
                    }
                    .frame(height: 16)
                    .offset(y: -4)
                    .accessibilityLabel("Playback position")
                    .accessibilityValue("\(time(position)) of \(time(timeline.duration))")
                    .help("Seek")
                } else {
                    MediaProgressSlider(value: .constant(position), duration: timeline?.duration ?? 1, seekable: false) { _ in }
                        .frame(height: 16)
                        .offset(y: -4)
                        .accessibilityLabel("Playback progress")
                        .accessibilityValue(timeline.map { "\(time(position)) of \(time($0.duration))" } ?? "Timing unavailable")
                }
                HStack {
                    Text(timeline == nil ? "—" : time(position))
                    Spacer(minLength: 4)
                    Text(timeline.map { time($0.duration) } ?? "—")
                }
                .font(.system(size: 9).monospacedDigit())
                .foregroundStyle(.secondary)
                .padding(.top, -7)
            }
        }
        .onChange(of: source.state.title) { _, _ in scrubPosition = nil }
        .onChange(of: timeline?.duration) { _, _ in scrubPosition = nil }
    }

    private func time(_ value: Double) -> String {
        guard value.isFinite, value >= 0, value < Double(Int.max) else { return "—" }
        let seconds = Int(value)
        if seconds >= 3600 { return String(format: "%d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60) }
        return String(format: "%d:%02d", seconds / 60, seconds % 60)
    }
}

private struct SidebarMediaIcon: View {
    @ObservedObject var page: PageController
    var body: some View {
        if let image = page.favicon {
            Image(nsImage: image).resizable().scaledToFit().frame(width: 14, height: 14)
        } else { Image(systemName: "music.note").frame(width: 14, height: 14) }
    }
}
