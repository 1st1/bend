import SwiftUI
import WebKit
import BrowseCore

// Use the property-wrapper type explicitly: some Command Line Tools SDKs
// expose a same-named State macro without shipping its macro plugin.
private typealias ViewState<Value> = SwiftUI.State<Value>

enum Chrome {
    static let sidebarTabFontSize: CGFloat = 12
    static let faviconCornerRadius: CGFloat = 2
    static let sidebarTabHeight: CGFloat = 34
    static let sidebarTabSpacing: CGFloat = 7
    static let sidebarItemCornerRadius = sidebarTabHeight / 2
    // Match the fixed centerline of the native unified-toolbar traffic lights.
    static let headerCenterY: CGFloat = 26
    static let paneInset: CGFloat = PaneGeometry.gap
    static let paneHeaderHeight = 2 * (headerCenterY - paneInset)
    static let sidebarControlSpacing: CGFloat = 2
    static let sidebarHorizontalInset: CGFloat = 10
    static let sidebarScrollFadeHeight: CGFloat = 24
    static let sidebarTopPadding: CGFloat = 20
    static let accent = Color(red: 0.66, green: 0.81, blue: 0.73)
    static let muted = Color.white.opacity(0.42)
}

struct BrowserView: View {
    @ObservedObject var store: BrowserStore
    var shellOnly = false
    @ViewState<SidebarScrollStatus> private var sidebarScrollStatus = .init()
    @ViewState private var mediaPlayerHeight: CGFloat = 0
    @ViewState private var sidebarHeaderHeight: CGFloat = 52
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 0) {
            if store.sidebarSide == .right { chatSidebar }
            if store.sidebarVisible && store.sidebarSide == .left { dockedSidebar }
            Group {
                if shellOnly {
                    GeometryReader { proxy in
                        let tab = store.selectedTab
                        let layout = store.zoomedPanes[tab.id].map(PaneLayout.pane) ?? tab.layout
                        let geometry = PaneGeometry(layout: layout, viewport: proxy.size)
                        ForEach(geometry.panes) { placement in
                            RoundedRectangle(cornerRadius: 12).fill(Color(nsColor: .windowBackgroundColor))
                                .frame(width: placement.frame.width, height: placement.frame.height)
                                .position(x: placement.frame.midX, y: placement.frame.midY)
                        }
                    }.clipped().accessibilityHidden(true)
                } else { MountedTabContent(store: store) }
            }
            .padding(Chrome.paneInset)
            .background {
                if #unavailable(macOS 26.0) {
                    WindowMaterial(material: .underWindowBackground).allowsHitTesting(false)
                }
            }
            if store.sidebarVisible && store.sidebarSide == .right { dockedSidebar }
            if store.sidebarSide == .left { chatSidebar }
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: store.openChats)
        .onChange(of: store.sidebarSide) { _, _ in store.sidebarFloating = false }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: store.sidebarVisible)
        .overlay(alignment: store.sidebarSide == .left ? .topLeading : .topTrailing) {
            if !store.sidebarVisible && store.sidebarFloating {
                sidebar(floating: true)
                    .frame(width: store.sidebarWidth)
                    .frame(maxHeight: .infinity)
                    .background(PaneChromeBackground(cornerRadius: 14, appearance: store.windowGlass))
                    .clipShape(RoundedRectangle(cornerRadius: 14))
                    .shadow(color: .black.opacity(0.35), radius: 14, x: 4, y: 4)
                    .padding(store.sidebarSide == .left ? .leading : .trailing, FloatingSidebarTrackingView.inset)
                    .padding(.top, FloatingSidebarTrackingView.inset)
                    .padding(.bottom, FloatingSidebarTrackingView.inset)
                    .transition(.move(edge: store.sidebarSide == .left ? .leading : .trailing).combined(with: .opacity))
            }
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.18), value: store.sidebarFloating)
        .transaction(value: store.session.selectedTab) { transaction in
            transaction.animation = nil
            transaction.disablesAnimations = true
        }
        .overlay { FloatingSidebarTracking(store: store).accessibilityHidden(true) }
        .background(PaneShadowPlane(store: store).allowsHitTesting(false).accessibilityHidden(true))
        .background {
            if #available(macOS 26.0, *) {
                Color.black.opacity(store.windowGlass.darkening).allowsHitTesting(false)
            }
        }
        .preferredColorScheme(.dark)
        .sheet(item: $store.favoriteCustomization) { request in
            FavoriteCustomizationView(store: store, request: request)
        }
    }

    @ViewBuilder private var chatSidebar: some View {
        if !store.isPrivate, store.openChats.contains(store.selectedTab.id), let chat = store.chats[store.selectedTab.id] {
            ChatSidebar(chat: chat, panelWidth: store.chatWidth, onLeft: store.sidebarSide == .right,
                composerAppearance: store.floatingPanelGlass, bubbleTransparency: store.aiBubbleTransparency,
                close: { store.openChats.remove(chat.tabID) },
                settings: { store.onSettingsRequested?(.ai) })
                .id(chat.tabID)
                .frame(width: store.chatWidth)
                .overlay(alignment: store.sidebarSide == .right ? .trailing : .leading) {
                    SidebarResizeHandle(store: store, isChat: true).frame(width: 8)
                        .background(WindowDragArea(excluded: true))
                        .offset(x: store.sidebarSide == .right ? 4 : -4)
                }
                .zIndex(1)
                .background(WindowDragArea(excluded: true))
                .transition(.move(edge: store.sidebarSide == .right ? .leading : .trailing).combined(with: .opacity))
        }
    }

    private var dockedSidebar: some View {
        sidebar(floating: false).frame(width: store.sidebarWidth)
            .overlay(alignment: store.sidebarSide == .left ? .trailing : .leading) {
                SidebarResizeHandle(store: store).frame(width: 8)
                    .background(WindowDragArea(excluded: true))
                    .offset(x: store.sidebarSide == .left ? 4 : -4)
            }
            .transition(reduceMotion ? .identity : .move(edge: store.sidebarSide == .left ? .leading : .trailing).combined(with: .opacity))
            .zIndex(1)
    }

    private func sidebar(floating: Bool) -> some View {
        // The docked canvas contributes its own gap after the sidebar.
        let leadingInset = Chrome.sidebarHorizontalInset - (!floating && store.sidebarSide == .right ? Chrome.paneInset : 0)
        let trailingInset = Chrome.sidebarHorizontalInset - (!floating && store.sidebarSide == .left ? Chrome.paneInset : 0)
        return VStack(alignment: .leading, spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: Chrome.sidebarTabSpacing) {
                    ForEach(store.sidebarTabs) { tab in
                        SidebarTabRow(store: store, tab: tab)
                            .modifier(TabReorderOffset(preview: store.tabReorderPreview, id: tab.id))
                            // Hit targets stay in layout coordinates while their visible rows move.
                            .background(PaneSidebarTarget(store: store, destination: .tab(tab.id)))
                    }

                }.padding(.leading, leadingInset).padding(.trailing, trailingInset)
                    .padding(.top, sidebarHeaderHeight + Chrome.sidebarTopPadding)
                    .padding(.bottom, Chrome.sidebarScrollFadeHeight + mediaPlayerHeight)
            }
            .onScrollGeometryChange(for: SidebarScrollStatus.self) { geometry in
                SidebarScrollStatus(visibleRect: geometry.visibleRect, tabCount: store.sidebarTabs.count,
                                    topInset: sidebarHeaderHeight + Chrome.sidebarTopPadding, bottomOcclusion: mediaPlayerHeight,
                                    topOcclusion: sidebarHeaderHeight)
            } action: { _, status in
                sidebarScrollStatus = status
            }
            .clipped()
            .mask {
                ToolbarScrollFade(height: sidebarHeaderHeight,
                    contentPadding: Chrome.sidebarTopPadding,
                    clearHeight: store.favorites.isEmpty && !store.isPrivate ? 0 : max(0, sidebarHeaderHeight - Chrome.sidebarScrollFadeHeight),
                    bottomFadeHeight: Chrome.sidebarScrollFadeHeight)
            }
            .overlay(alignment: .top) {
                if sidebarScrollStatus.above > 0 {
                    SidebarOverflowPill(count: sidebarScrollStatus.above, above: true).padding(.top, sidebarHeaderHeight + 2)
                }
            }
            .overlay(alignment: .bottom) {
                if sidebarScrollStatus.below > 0 {
                    SidebarOverflowPill(count: sidebarScrollStatus.below, above: false).padding(.bottom, 6 + mediaPlayerHeight)
                }
            }
            .contentShape(Rectangle())
            .contentMargins(.top, sidebarHeaderHeight, for: .scrollIndicators)
            .contentMargins(.bottom, mediaPlayerHeight, for: .scrollIndicators)
            .overlay(alignment: .bottom) {
                SidebarMediaPlayer(coordinator: store.mediaCoordinator, store: store, floating: floating)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { mediaPlayerHeight = $0 }
            }
            AppUpdateButton()
                .padding(.leading, leadingInset).padding(.trailing, trailingInset)
            if let error = store.persistenceError {
                Label(error, systemImage: "exclamationmark.triangle")
                    .font(.system(size: 10)).foregroundStyle(.orange).padding(20)
            }
        }
        // An empty regular-tab list has no intrinsic width. Keep the sidebar
        // and its overlaid toolbar/favorites at the width offered by the host.
        .frame(maxWidth: .infinity)
        .overlay(alignment: .top) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: Chrome.sidebarControlSpacing) {
                    if floating && store.sidebarSide == .left && !store.isFullScreen { Color.clear.frame(width: 66) }
                    Spacer(minLength: 0)
                    DownloadsButton(downloads: store.downloads)
                    iconButton(store.sidebarSide == .left ? "sidebar.left" : "sidebar.right", floating ? "Keep sidebar open · ⌘⇧S" : "Toggle sidebar · ⌘⇧S", prominent: true) { store.sidebarVisible.toggle() }
                        .background(WindowDragArea(excluded: true))
                }.padding(.leading, leadingInset).padding(.trailing, trailingInset)
                    .frame(height: 2 * (Chrome.headerCenterY - (floating ? FloatingSidebarTrackingView.inset : 0)))
                    .padding(.top, !floating && store.sidebarWidth < 180 && !store.isFullScreen ? 33 : 0)
                    .zIndex(1)

                if store.isPrivate {
                    Label("Private Browsing", systemImage: "eye.slash")
                        .font(.system(size: 12, weight: .medium)).foregroundStyle(.secondary)
                        .padding(.horizontal, 20).padding(.vertical, 8)
                }
                if !store.favorites.isEmpty {
                    SidebarFavorites(store: store)
                        .padding(.leading, leadingInset).padding(.trailing, trailingInset)
                        .padding(.top, 6 / 1.6)
                }
            }
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { sidebarHeaderHeight = $0 }
        }
        .overlay(WindowDragArea())
        .background {
            if let workspace = store.session.workspaces.first(where: { $0.tabs.contains { $0.id == store.session.selectedTab } }) {
                PaneSidebarTarget(store: store, destination: .workspace(workspace.id))
            }
        }
        .background {
            if #unavailable(macOS 26.0) {
                if !floating { WindowMaterial(material: .sidebar).allowsHitTesting(false) }
            }
        }
        .coordinateSpace(.named(TabPreviewAnchor.sidebarSpace))
    }

}

struct SidebarTabRow: View {
    @ObservedObject var store: BrowserStore
    let tab: BrowserTab
    var isDragPreview = false
    @Environment(\.hidesDraggedTabContent) private var hidesContent
    @ViewState<Bool> private var hovered = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @MainActor static func dragPreview(store: BrowserStore, tab: BrowserTab) -> NSView {
        let view = NSHostingView(rootView: SidebarTabRow(store: store, tab: tab, isDragPreview: true)
            .background(.regularMaterial, in: Capsule())
            .accessibilityHidden(true))
        view.sizingOptions = []
        return view
    }

    @MainActor static func positionDragPreview(_ row: NSView, at pointer: NSPoint, grabPoint: NSPoint) {
        row.setFrameOrigin(NSPoint(x: pointer.x - grabPoint.x, y: pointer.y - grabPoint.y))
    }

    var body: some View {
        #if DEBUG
        TabPerformanceCounters.record(\.sidebarRowBodies, store: store)
        #endif
        let selected = isDragPreview || tab.id == store.session.selectedTab
        return HStack(spacing: 8) {
            Button {
                if OptionKeyState.optionAtClick { store.toggleTabPinned(tab.id) }
                else { store.select(tab.id) }
            } label: {
                HStack(spacing: 9) {
                    SidebarTabIcon(store: store, tab: tab)
                        .frame(width: SidebarTabIconView.slotSize.width, height: SidebarTabIconView.slotSize.height)
                        .accessibilityHidden(true)
                    FadingTabTitle(title: tab.title)
                        .font(.system(size: Chrome.sidebarTabFontSize, weight: selected ? .medium : .regular))
                    if tab.pages.count > 1 && store.sidebarWidth >= 160 {
                        Text("\(tab.pages.count)").font(.system(size: 9, design: .monospaced)).foregroundStyle(Chrome.muted)
                    }
                }.frame(maxHeight: .infinity).contentShape(Rectangle())
            }.buttonStyle(.plain)
            .opacity(hidesContent ? 0 : 1)
            .accessibilityValue(tab.pages.count > 1 ? "\(tab.pages.count) panes" : "")
            .overlay {
                if !isDragPreview {
                    TabDragHandle(store: store, tabID: tab.id, title: tab.title, reduceMotion: reduceMotion)
                        .accessibilityHidden(true)
                }
            }
            if selected || hovered || tab.isPinned || isDragPreview {
                PinCloseButton(pinned: tab.isPinned, tab: true,
                               setPinned: { store.setTabPinned(tab.id, pinned: $0) },
                               close: { store.closeTab(tab.id) })
                    .opacity(hidesContent ? 0 : 1)
                    .transition(.opacity)
            }
        }
        .padding(.horizontal, 11).frame(height: Chrome.sidebarTabHeight)
        .background {
            Capsule().fill(ChromeButtonStyle.highlightBackground)
                .opacity(!hidesContent && hovered && !selected ? 1 : 0)
        }
        .modifier(TabSelectionMaterial(selected: selected && !hidesContent, shape: Capsule()))
        .contentShape(Capsule())
        .onHover { hovered = $0 }
        .background {
            if !isDragPreview {
                TabPreviewAnchor(store: store, tab: tab, hovered: hovered && !hidesContent)
                    .accessibilityHidden(true)
            }
        }
        .onDisappear { hovered = false }
        .animation(reduceMotion ? nil : .easeOut(duration: 0.1), value: hovered)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.1), value: selected)
        .background(WindowDragArea(excluded: true))
        .contextMenu {
            SidebarTabMenu(store: store, tab: tab)
        }
    }

}

struct SidebarTabMenu: View {
    @ObservedObject var store: BrowserStore
    let tab: BrowserTab
    @ObservedObject private var shortcuts: CommandShortcuts

    init(store: BrowserStore, tab: BrowserTab, shortcuts: CommandShortcuts? = nil) {
        self.store = store
        self.tab = tab
        self.shortcuts = shortcuts ?? (NSApp.delegate as? AppDelegate)?.shortcuts ?? Self.fallbackShortcuts
    }

    private static let fallbackShortcuts = CommandShortcuts()

    var body: some View {
        Button("New tab") { store.newTab() }
            .keyboardShortcut(shortcuts.newTabBinding?.keyboardShortcut)
        Button("Duplicate tab") { store.duplicateTab(tab.id) }
            .keyboardShortcut(shortcuts.binding(for: "duplicate")?.keyboardShortcut)
        if let favorite = store.favorite(for: tab) {
            Button("Remove from Favorites") { store.removeFavorite(favorite.id) }
                .keyboardShortcut(shortcuts.binding(for: "favorite")?.keyboardShortcut)
        } else if !store.isPrivate {
            Button(store.favorites.count >= SidebarFavorite.limit ? "Add to Favorites (9 maximum)" : "Add to Favorites") {
                store.requestFavorite(tab.id)
            }.keyboardShortcut(shortcuts.binding(for: "favorite")?.keyboardShortcut)
                .disabled(!store.canFavorite(tab))
        }
        Button(tab.isPinned ? "Unpin tab" : "Pin tab") { store.toggleTabPinned(tab.id) }
            .keyboardShortcut(shortcuts.binding(for: "pinTab")?.keyboardShortcut)
        if tab.isPinned {
            Button("Return to Pinned URL") {
                if store.session.selectedTab != tab.id { store.select(tab.id) }
                store.returnToPinnedURL(tab.focusedPane)
            }.keyboardShortcut(shortcuts.binding(for: "returnPinned")?.keyboardShortcut)
                .disabled(store.pinnedReturnAddress(tab.focusedPane) == nil)
        }
        Divider()
        Button("Close tab") { store.closeTab(tab.id) }
            .keyboardShortcut(shortcuts.binding(for: "close")?.keyboardShortcut)
            .disabled(tab.isPinned)
        ForEach(BrowserStore.SidebarCloseGroup.allCases, id: \.self) { group in
            Button(group.rawValue) { store.closeTabs(group, relativeTo: tab.id) }
                .keyboardShortcut(shortcuts.binding(for: group.commandID)?.keyboardShortcut)
                .disabled(store.closeTargets(group, relativeTo: tab.id).isEmpty)
        }
    }
}

private struct FadingTabTitle: View {
    let title: String
    @ViewState<CGFloat> private var textWidth = 0

    var body: some View {
        GeometryReader { geometry in
            Text(title)
                .lineLimit(1)
                .fixedSize(horizontal: true, vertical: false)
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { textWidth = $0 }
                .frame(width: geometry.size.width, height: geometry.size.height, alignment: .leading)
                .clipped()
                .mask {
                    if textWidth > geometry.size.width {
                        HStack(spacing: 0) {
                            Rectangle()
                            LinearGradient(colors: [.black, .clear], startPoint: .leading, endPoint: .trailing)
                                .frame(width: min(24, geometry.size.width))
                        }
                    } else {
                        Rectangle()
                    }
                }
        }
        .frame(height: 18)
    }
}

struct TabCanvasRoot: View {
    @ObservedObject var store: BrowserStore
    let tab: BrowserTab

    var body: some View {
        GeometryReader { geometry in
            PaneCanvas(store: store, tab: tab, viewport: geometry.size)
        }
    }
}

private struct PaneCanvas: View {
    @ObservedObject var store: BrowserStore
    let tab: BrowserTab
    let viewport: CGSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var animation: Animation? { reduceMotion ? nil : .easeOut(duration: 0.18) }

    var body: some View {
        let zoomed = store.zoomedPanes[tab.id]
        let layout = zoomed.map(PaneLayout.pane) ?? tab.layout
        let geometry = PaneGeometry(layout: layout, viewport: viewport)
        let clipped = geometry.clippedPaneIDs(in: viewport)
        let regions = geometry.overflowRegions(layout: layout, in: viewport)
        let livePages = Set(store.session.workspaces.flatMap(\.tabs).first { $0.id == tab.id }?.pages.map(\.id) ?? [])
        ZStack(alignment: .topLeading) {
            ForEach(geometry.panes) { placement in
                if livePages.contains(placement.id), let page = tab.pages.first(where: { $0.id == placement.id }) {
                    let hidden = clipped.contains(page.id)
                    let visibleFrame = placement.frame.intersection(CGRect(origin: .zero, size: viewport))
                    let frame = hidden ? placement.frame : visibleFrame
                    Group {
                        if let sleeping = store.sleepingPanes[page.id], tab.id != store.session.selectedTab {
                            if let data = sleeping.snapshot, let image = NSImage(data: data) {
                                Image(nsImage: image).resizable().scaledToFit().accessibilityHidden(true)
                            } else { Color.clear }
                        } else {
                            BrowserPane(store: store, controller: store.controller(for: page), tab: tab, pageID: page.id)
                        }
                    }
                        .frame(width: frame.width, height: frame.height)
                        .opacity(hidden ? 0 : 1)
                        .allowsHitTesting(!hidden)
                        .accessibilityHidden(hidden)
                        .transition(reduceMotion ? .identity : .asymmetric(
                            insertion: .modifier(active: PaneReveal(progress: 0, axis: placement.insertionAxis),
                                                 identity: PaneReveal(progress: 1, axis: placement.insertionAxis)),
                            removal: .identity))
                        .position(x: frame.midX, y: frame.midY)
                        .id(page.id)
                }
            }
            ForEach(geometry.dividers) { divider in
                PaneDivider(placement: divider, paneIDs: tab.pages.map(\.id), tabID: tab.id) { store.resize(divider.id, fraction: $0, geometry: geometry) }
                    .frame(width: divider.frame.width, height: divider.frame.height)
                    .position(x: divider.frame.midX, y: divider.frame.midY)
            }
        }
        .frame(width: geometry.size.width, height: geometry.size.height)
        .animation(animation, value: tab.pages.count)
        .animation(animation, value: store.paneMoveRevision)
        .frame(width: viewport.width, height: viewport.height, alignment: .topLeading)
        .clipped()
        .overlay(alignment: .topLeading) {
            ForEach(regions) { region in
                PaneSpacePlaceholder(count: region.paneIDs.count, canSeparate: tab.pages.count > 1) {
                    store.separatePanes(region.paneIDs, from: tab.id)
                }
                .frame(width: region.frame.width, height: region.frame.height)
                .clipped()
                .position(x: region.frame.midX, y: region.frame.midY)
            }
        }
        .onChange(of: clipped) { _, ids in
            guard !ids.isEmpty else { return }
            for page in tab.pages where ids.contains(page.id) {
                guard let web = store.existingController(for: page.id)?.webView,
                      let responder = web.window?.firstResponder as? NSView,
                      responder === web || responder.isDescendant(of: web) else { continue }
                web.window?.makeFirstResponder(nil)
            }
        }
    }
}

// @lat: [[lat.md/architecture/pane-layout#Layouts that do not fit]]
struct PaneSpacePlaceholder: View {
    let count: Int
    let canSeparate: Bool
    let separate: () -> Void

    private var message: AttributedString {
        var text = AttributedString(count == 1 ? "1 pane doesn’t fit. " : "\(count) panes don’t fit. ")
        if canSeparate {
            var link = AttributedString("Open in separate tabs")
            link.link = URL(string: "bend-action://separate-panes")
            text.append(link)
        } else {
            text.append(AttributedString("Widen the window to show it."))
        }
        return text
    }

    var body: some View {
        Text(message)
            .font(.callout)
            .foregroundStyle(.secondary)
            .tint(.blue)
            .multilineTextAlignment(.center)
            .environment(\.openURL, OpenURLAction { _ in
                separate()
                return .handled
            })
            .padding(8)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(WindowDragArea(excluded: true))
    }
}

private struct PaneReveal: AnimatableModifier {
    nonisolated var progress: CGFloat
    let axis: SplitAxis
    nonisolated var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    func body(content: Content) -> some View {
        content.mask(alignment: .topLeading) {
            GeometryReader { geometry in
                Rectangle().frame(width: geometry.size.width * (axis == .horizontal ? progress : 1),
                                  height: geometry.size.height * (axis == .vertical ? progress : 1))
            }
        }
        .opacity(progress)
    }
}

private struct WindowMaterial: NSViewRepresentable {
    let material: NSVisualEffectView.Material

    func makeNSView(context: Context) -> NSVisualEffectView {
        let view = NSVisualEffectView()
        view.material = material
        view.blendingMode = .behindWindow
        view.state = .followsWindowActiveState
        return view
    }

    func updateNSView(_ view: NSVisualEffectView, context: Context) {
        view.material = material
    }
}

struct TabSelectionMaterial<SelectionShape: Shape>: ViewModifier {
    let selected: Bool
    let shape: SelectionShape

    @ViewBuilder
    func body(content: Content) -> some View {
        if #available(macOS 26.0, *) {
            content.glassEffect(selected ? .regular.interactive() : .identity, in: shape)
        } else if selected {
            content.background(.regularMaterial, in: shape)
        } else {
            content
        }
    }
}

// @lat: [[lat.md/architecture/pane-materials#Pane materials]]
struct PaneChromeBackground: View {
    var cornerRadius: CGFloat = 0
    var roundsTopCorners = true
    var roundsBottomCorners = true
    var topRimClipping: CGFloat = 0
    var bottomRimClipping: CGFloat = 0
    var appearance: GlassAppearance = .headerDefault

    var body: some View {
        let shape = UnevenRoundedRectangle(
            topLeadingRadius: roundsTopCorners ? cornerRadius : 0,
            bottomLeadingRadius: roundsBottomCorners ? cornerRadius : 0,
            bottomTrailingRadius: roundsBottomCorners ? cornerRadius : 0,
            topTrailingRadius: roundsTopCorners ? cornerRadius : 0)
        Group {
            if appearance.style == .solid {
                shape.fill(LinearGradient(colors: [appearance.solidColor.headerGradientTop.color,
                                                    appearance.solidColor.headerGradientBottom.color],
                                          startPoint: .top, endPoint: .bottom))
            } else if #available(macOS 26.0, *) {
                Color.clear.glassEffect(appearance.material, in: shape)
                    .padding(.top, -topRimClipping)
                    .padding(.bottom, -bottomRimClipping)
                    .clipped()
            } else {
                shape.fill(.regularMaterial)
            }
        }
        // Darken only the material, preserving foreground control contrast.
        .overlay { if appearance.style != .solid { shape.fill(.black.opacity(appearance.darkening)) } }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

// A stacked body must not contribute a second rim at the header boundary.
// Move its glass top behind the entire header; the body clip hides that edge.
struct PaneBodyBackground: View {
    var cornerRadius: CGFloat = 0

    var body: some View {
        PaneChromeBackground(cornerRadius: cornerRadius, roundsTopCorners: false,
                             topRimClipping: Chrome.paneHeaderHeight)
    }
}

// Interpolate layout values before laying out native title handles and buttons.
// A platform frame animation otherwise leaves embedded native views at their final position.
private struct AnimatedPaneHeader<Content: View>: View, Animatable {
    nonisolated var leadingInset: CGFloat
    nonisolated var controlsWidth: CGFloat
    @ViewBuilder var content: (CGFloat) -> Content

    nonisolated var animatableData: AnimatablePair<CGFloat, CGFloat> {
        get { AnimatablePair(leadingInset, controlsWidth) }
        set { leadingInset = newValue.first; controlsWidth = newValue.second }
    }

    var body: some View {
        content(controlsWidth).padding(.leading, leadingInset)
    }
}

struct BrowserPane: View {
    // The 24-point buttons have a 36-point center pitch across group boundaries.
    private static let controlGroupSpacing: CGFloat = 12
    @ObservedObject var store: BrowserStore
    @ObservedObject var controller: PageController
    let tab: BrowserTab
    let pageID: UUID
    var isDragCanvas = false
    @ViewState<CGFloat> private var headerHeight: CGFloat = Chrome.paneHeaderHeight
    @ViewState<Bool> private var titleHovered = false
    @ViewState<Bool> private var paneHovered = false
    @ViewState<CGFloat> private var windowControlsWidth: CGFloat = 36
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var focused: Bool { tab.focusedPane == pageID }
    private var pinned: Bool { tab.pages.first { $0.id == pageID }?.isPinned == true }
    private var activeHeaderTint: NSColor? {
        guard focused, store.paneHighlight.style == .titleTint else { return nil }
        return store.paneHighlight.titleTintColor.nsColor.withAlphaComponent(store.paneHighlight.titleTintIntensity)
    }
    private var usesSharedHeader: Bool {
        if #available(macOS 26.0, *) { return !controller.isStartPage && controller.error == nil }
        return false
    }
    private var hasLeftChat: Bool {
        store.sidebarSide == .right && !store.isPrivate &&
            store.openChats.contains(tab.id) && store.chats[tab.id] != nil
    }
    private var hostsWindowControls: Bool {
        let zoomed = store.zoomedPanes[tab.id]
        return (!store.sidebarVisible || store.sidebarSide == .right) && pageID == (zoomed ?? tab.layout.paneIDs.first)
    }

    var body: some View {
        #if DEBUG
        TabPerformanceCounters.record(\.browserPaneBodies, store: store)
        #endif
        return ClippedPaneContent(content: decoratedPane, store: store, tabID: tab.id, pageID: pageID,
                           onHover: { paneHovered = $0 })
    }

    private var decoratedPane: some View {
        paneContent
        .overlay {
            RoundedRectangle(cornerRadius: 12)
                .fill(.black)
                .opacity(focused || store.paneHighlight.style != .transparency ? 0 : store.inactivePaneDimAmount)
                .animation(reduceMotion ? nil : .easeInOut(duration: 0.1), value: focused)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
    }

    @ViewBuilder
    private var wakePreview: some View {
        if let image = controller.wakeSnapshot {
            Image(nsImage: image).resizable().scaledToFit().allowsHitTesting(false).accessibilityHidden(true)
        }
    }

    @ViewBuilder
    private var paneContent: some View {
        if #available(macOS 26.0, *), !controller.isStartPage, controller.error == nil {
            WebSurface(webView: controller.webView, topContentInset: headerHeight,
                       headerAppearance: store.paneHeaderGlass, topRimClipping: store.paneHeaderTopRimClipping,
                       bottomRimClipping: store.paneHeaderBottomRimClipping,
                       activeHeaderTint: activeHeaderTint, isDragCanvas: isDragCanvas)
                .overlay { wakePreview }
                .background(PaneChromeBackground(cornerRadius: 12, topRimClipping: store.paneHeaderTopRimClipping))
                .overlay(alignment: .top) {
                    header
                        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { headerHeight = $0 }
                }
        } else {
            VStack(spacing: 0) {
                header
                    .background(PaneChromeBackground(cornerRadius: 11, roundsBottomCorners: false,
                                                    topRimClipping: store.paneHeaderTopRimClipping,
                                                    bottomRimClipping: store.paneHeaderBottomRimClipping,
                                                    appearance: store.paneHeaderGlass))
                pageContent
                    .overlay { wakePreview }
                    .background(PaneBodyBackground())
            }
        }
    }

    private var header: some View {
        AnimatedPaneHeader(
            leadingInset: hostsWindowControls && !store.isFullScreen && !hasLeftChat ? 66 + Self.controlGroupSpacing : 0,
            controlsWidth: hostsWindowControls && !store.sidebarVisible ? windowControlsWidth : 0
        ) { controlsWidth in
            HStack(spacing: 0) {
                HStack(spacing: Chrome.sidebarControlSpacing) {
                    if tab.id == store.session.selectedTab { DownloadsButton(downloads: store.downloads) }
                    iconButton(store.sidebarSide == .left ? "sidebar.left" : "sidebar.right", "Show sidebar · ⌘⇧S", prominent: true) { store.sidebarVisible = true }
                        .background(WindowDragArea(excluded: true))
                }
                .padding(.trailing, Self.controlGroupSpacing)
                .fixedSize()
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { windowControlsWidth = $0 }
                .frame(width: controlsWidth, alignment: .trailing)
                .clipped()
                .opacity(hostsWindowControls && !store.sidebarVisible ? 1 : 0)
                .allowsHitTesting(hostsWindowControls && !store.sidebarVisible)
                .accessibilityHidden(!hostsWindowControls || store.sidebarVisible)
                HStack(spacing: 0) {
                    HStack(spacing: 7) {
                        ZStack {
                            pageIcon.opacity(titleHovered ? 0 : 1)
                            Image(systemName: "arrow.up.and.down.and.arrow.left.and.right")
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(.white.opacity(0.75))
                                .opacity(titleHovered ? 1 : 0)
                        }.frame(width: 14, height: 14).accessibilityHidden(true)
                        if store.isPrivate {
                            Image(systemName: "eye.slash").help("Private Browsing")
                                .accessibilityLabel("Private Browsing")
                        }
                        Text(controller.title).font(.system(size: 11, weight: .medium)).lineLimit(1)
                            .truncationMode(.tail)
                            .foregroundStyle(.white.opacity(focused ? 0.9 : 0.55))
                    }
                    .padding(.horizontal, 7).frame(height: 24)
                    .background(ChromeButtonStyle.highlightBackground.opacity(titleHovered ? 1 : 0), in: Capsule())
                    .animation(reduceMotion ? nil : .easeInOut(duration: 0.1), value: titleHovered)
                    .overlay(PaneDragHandle(store: store, tabID: tab.id, pageID: pageID, title: controller.title,
                        onHover: { titleHovered = $0 }))
                    .layoutPriority(1)
                    Spacer(minLength: 0)
                        .frame(maxHeight: .infinity)
                }
                .frame(minWidth: 0, maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .padding(.trailing, Self.controlGroupSpacing)
                HStack(spacing: 0) {
                    HStack(spacing: Self.controlGroupSpacing) {
                        HStack(spacing: 0) {
                            iconButton("chevron.left", "Back · ⌘[") {
                                store.focus(pageID); store.goBack(from: pageID)
                            }.disabled(!store.canGoBack(from: pageID))
                            iconButton("chevron.right", "Forward · ⌘]") {
                                store.focus(pageID); controller.webView.goForward()
                            }.disabled(controller.isStartPage || !controller.canGoForward)
                        }
                        HStack(spacing: 0) {
                            iconButton(controller.isLoading ? "xmark" : "arrow.clockwise", controller.isLoading ? "Stop loading" : "Reload · ⌘R") {
                                store.focus(pageID)
                                if controller.isLoading { controller.webView.stopLoading() }
                                else if !controller.isStartPage { controller.webView.reload() }
                            }.disabled(controller.isStartPage)
                            WebsitePermissionMenu(page: controller, settings: store.websiteSettings,
                                                  extensions: store.extensions, pageID: pageID,
                                                  clearWebsiteData: store.clearWebsiteData) {
                                store.focus(pageID); store.onSettingsRequested?(.extensions)
                            }
                        }
                    }
                    .opacity(focused || paneHovered ? 1 : 0)
                    .allowsHitTesting(focused || paneHovered)
                    .accessibilityHidden(!focused && !paneHovered)
                    .animation(reduceMotion ? nil : .easeInOut(duration: 0.1), value: focused || paneHovered)
                    .background {
                        if focused || paneHovered { WindowDragArea(excluded: true, identifier: "paneNavigationControls") }
                    }
                    HStack(spacing: 0) {
                        if tab.pages.count > 1 {
                            let maximized = store.zoomedPanes[tab.id] == pageID
                            iconButton(maximized ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right",
                                       maximized ? "Restore split layout · ⌘⇧↩" : "Maximize pane · ⌘⇧↩",
                                       foregroundColor: maximized ? .accentColor : nil) { store.toggleZoom(pageID) }
                                .accessibilityAddTraits(maximized ? .isSelected : [])
                        }
                    }
                    .opacity(focused || paneHovered ? 1 : 0)
                    .allowsHitTesting(focused || paneHovered)
                    .accessibilityHidden(!focused && !paneHovered)
                    .animation(reduceMotion ? nil : .easeInOut(duration: 0.1), value: focused || paneHovered)
                    .background {
                        if focused || paneHovered { WindowDragArea(excluded: true) }
                    }
                    if let address = store.pinnedReturnAddress(pageID) {
                        iconButton("arrow.uturn.backward", "Return to Pinned URL", foregroundColor: .accentColor) {
                            store.returnToPinnedURL(pageID)
                        }
                        .help("Return to Pinned URL: \(address)")
                        .background(WindowDragArea(excluded: true, identifier: "pinnedReturnControl"))
                    }
                    PinCloseButton(pinned: pinned, setPinned: { store.setPanePinned(pageID, pinned: $0) },
                                   close: { store.closePane(pageID) })
                        .opacity(pinned || focused || paneHovered ? 1 : 0)
                        .allowsHitTesting(pinned || focused || paneHovered)
                        .accessibilityHidden(!pinned && !focused && !paneHovered)
                        .animation(reduceMotion ? nil : .easeInOut(duration: 0.1), value: pinned || focused || paneHovered)
                        .background {
                            if pinned || focused || paneHovered { WindowDragArea(excluded: true) }
                        }
                }.fixedSize()
            }
        }
        .padding(.horizontal, 12).frame(height: Chrome.paneHeaderHeight)
        // Retained pane hosts do not inherit the window shell's animation transaction.
        // Animate the inset itself rather than inserting/removing a spacer view.
        .animation(reduceMotion || tab.id != store.session.selectedTab ? nil : .easeInOut(duration: 0.2), value: hasLeftChat)
        .animation(reduceMotion || tab.id != store.session.selectedTab ? nil : .easeInOut(duration: 0.2), value: store.sidebarVisible)
        .background(WindowDragArea(onPress: { store.focus(pageID) }))
        .background {
            store.paneHighlight.titleTintColor.color
                .opacity(!usesSharedHeader && focused && store.paneHighlight.style == .titleTint ? store.paneHighlight.titleTintIntensity : 0)
                .animation(reduceMotion ? nil : .easeInOut(duration: 0.1), value: focused)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
        .overlay(alignment: .bottom) {
            if controller.isLoading {
                GeometryReader { geo in
                    Rectangle().fill(Color(nsColor: .controlAccentColor))
                        .frame(width: geo.size.width * controller.progress, height: 2)
                }.frame(height: 2).allowsHitTesting(false)
            }
        }
    }

    @ViewBuilder
    private var pageIcon: some View {
        if controller.isStartPage {
            Image(systemName: controller.address == "bend://log" ? "sparkles" : controller.address == "bend://history" ? "clock" : "square.grid.2x2")
                .font(.system(size: 11)).foregroundStyle(Chrome.muted)
        } else if let favicon = controller.favicon {
            Image(nsImage: favicon).resizable().scaledToFit()
                .frame(width: 14, height: 14)
                .clipShape(RoundedRectangle(cornerRadius: Chrome.faviconCornerRadius))
        } else {
            Text(String((URL(string: controller.address)?.host ?? controller.title).prefix(1)).uppercased())
                .font(.system(size: 9, weight: .semibold)).foregroundStyle(Chrome.muted)
                .frame(width: 14, height: 14)
                .background(.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 3))
        }
    }

    @ViewBuilder
    private var pageContent: some View {
        if let error = controller.error {
            VStack(spacing: 14) {
                Image(systemName: "wifi.exclamationmark").font(.system(size: 27)).foregroundStyle(Chrome.accent)
                Text("Couldn’t open this page").font(.system(size: 18, weight: .medium))
                Text(error).font(.system(size: 12)).foregroundStyle(Chrome.muted).multilineTextAlignment(.center)
                HStack {
                    Button("Try again") { controller.navigate(controller.address) }.buttonStyle(.bordered)
                    if controller.httpFallbackURL != nil {
                        Button("Proceed without TLS") { controller.proceedWithoutTLS() }.buttonStyle(.bordered)
                    }
                    if controller.certificateFailure != nil {
                        Button("Continue anyway") { controller.continueDespiteCertificateError() }
                            .buttonStyle(.bordered)
                    }
                }
                if let failure = controller.certificateFailure {
                    Text("Only continue if you trust \(failure.exception.host). This exception lasts until you close the pane.")
                        .font(.system(size: 12)).foregroundStyle(Chrome.muted)
                        .multilineTextAlignment(.center)
                }
            }.padding(30).frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if controller.isStartPage {
            NativePageBody(store: store, address: controller.address, navigate: controller.navigate,
                           focus: { store.focus(pageID) })
        } else {
            WebSurface(webView: controller.webView, activeHeaderTint: activeHeaderTint, isDragCanvas: isDragCanvas)
        }
    }
}

struct NativePageBody: View {
    let store: BrowserStore
    let address: String
    let navigate: (String) -> Void
    let focus: () -> Void

    var body: some View {
        if address == "bend://log" {
            ChangelogView { store.newTab(address: $0.absoluteString) }
        } else if address == "bend://chats" {
            ChatHistoryView(store: store, history: store.chatHistory)
        } else if address == "bend://history" {
            HistoryView(store: store, navigate: navigate)
        } else {
            StartPage().onTapGesture(perform: focus)
        }
    }
}

// Clip the completed pane, including both glass backgrounds and their compositing
// layers. Applying the pane background outside this host leaves it unmasked.
private struct ClippedPaneContent<Content: View>: NSViewRepresentable {
    let content: Content
    let store: BrowserStore
    let tabID: UUID
    let pageID: UUID
    var onHover: ((Bool) -> Void)?
    @Environment(\.self) private var environment

    func makeNSView(context: Context) -> ClippedPaneHost {
        let host = ClippedPaneHost(content: AnyView(content.environment(\.self, environment)))
        host.store = store; host.tabID = tabID; host.pageID = pageID
        host.onPaneHover = onHover
        InputDiagnostics.transition(.paneRoot, .created, view: host, tabID: tabID)
        return host
    }

    static func dismantleNSView(_ host: ClippedPaneHost, coordinator: ()) {
        host.stopHoverTracking()
        InputDiagnostics.transition(.paneRoot, .removed, view: host, tabID: host.tabID)
    }

    func updateNSView(_ host: ClippedPaneHost, context: Context) {
        host.store = store; host.tabID = tabID; host.pageID = pageID
        host.onPaneHover = onHover
        InputDiagnostics.transition(.paneRoot, .replaced, view: host, tabID: tabID)
        host.content.rootView = AnyView(content.environment(\.self, environment))
    }
}

// @lat: [[lat.md/architecture/pane-controls#Pane navigation controls]]
final class ClippedPaneHost: PaneDropHost {
    let content: NSHostingView<AnyView>
    var onPaneHover: ((Bool) -> Void)?
    private var hoverTracking: NSTrackingArea?
    private(set) var isPaneHovered = false

    init(content rootView: AnyView) {
        content = NSHostingView(rootView: rootView)
        super.init(frame: .zero)
        wantsLayer = true
        clipsToBounds = true
        layer?.cornerRadius = 12
        layer?.cornerCurve = .continuous
        layer?.masksToBounds = true
        content.sizingOptions = []
        content.safeAreaRegions = []
        content.frame = bounds
        content.autoresizingMask = [.width, .height]
        addSubview(content)
    }

    required init?(coder: NSCoder) { return nil }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let hoverTracking { removeTrackingArea(hoverTracking) }
        let area = NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self)
        addTrackingArea(area); hoverTracking = area
        refreshHover()
    }

    override func mouseEntered(with event: NSEvent) { refreshHover() }
    override func mouseExited(with event: NSEvent) { setPaneHovered(false) }
    override func layout() { super.layout(); refreshHover() }
    override func viewDidHide() { super.viewDidHide(); setPaneHovered(false) }
    override func viewDidUnhide() { super.viewDidUnhide(); refreshHover() }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        NotificationCenter.default.removeObserver(self, name: NSWindow.didBecomeKeyNotification, object: nil)
        NotificationCenter.default.removeObserver(self, name: NSWindow.didResignKeyNotification, object: nil)
        if let window {
            for name in [NSWindow.didBecomeKeyNotification, NSWindow.didResignKeyNotification] {
                NotificationCenter.default.addObserver(self, selector: #selector(windowFocusChanged), name: name, object: window)
            }
        }
        refreshHover()
    }

    @objc private func windowFocusChanged(_ notification: Notification) { refreshHover() }

    private func refreshHover() {
        let hovered = window.map { window in
            window.isKeyWindow && !isHiddenOrHasHiddenAncestor && store?.session.selectedTab == tabID &&
                visibleRect.contains(convert(window.mouseLocationOutsideOfEventStream, from: nil))
        } ?? false
        setPaneHovered(hovered)
    }

    private func setPaneHovered(_ hovered: Bool) {
        guard hovered != isPaneHovered else { return }
        isPaneHovered = hovered
        // Native layout/hiding may occur during a SwiftUI update. Deliver only
        // the latest hover state on the next turn to avoid reentrant updates.
        Task { @MainActor [weak self] in
            guard let self, self.isPaneHovered == hovered else { return }
            self.onPaneHover?(hovered)
        }
    }

    func stopHoverTracking() {
        NotificationCenter.default.removeObserver(self)
        if let hoverTracking { removeTrackingArea(hoverTracking); self.hoverTracking = nil }
        setPaneHovered(false)
        onPaneHover = nil
    }
}

private struct WebSurface: NSViewRepresentable {
    let webView: WKWebView
    var topContentInset: CGFloat = 0
    var headerAppearance: GlassAppearance?
    var topRimClipping: CGFloat = BrowserStore.defaultHeaderTopRimClipping
    var bottomRimClipping: CGFloat = BrowserStore.defaultHeaderBottomRimClipping
    var activeHeaderTint: NSColor?
    var isDragCanvas = false

    func makeNSView(context: Context) -> WebSurfaceHost {
        let host = WebSurfaceHost()
        host.update(webView: webView, topContentInset: topContentInset, headerAppearance: headerAppearance,
                    topRimClipping: topRimClipping, bottomRimClipping: bottomRimClipping, activeHeaderTint: activeHeaderTint,
                    isDragCanvas: isDragCanvas)
        return host
    }

    func updateNSView(_ nsView: WebSurfaceHost, context: Context) {
        nsView.update(webView: webView, topContentInset: topContentInset, headerAppearance: headerAppearance,
                      topRimClipping: topRimClipping, bottomRimClipping: bottomRimClipping, activeHeaderTint: activeHeaderTint,
                      isDragCanvas: isDragCanvas)
    }
}

// @lat: [[lat.md/architecture/windows#Application shell]]
private struct StartPage: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @ViewState private var showsMore = false
    @ViewState private var moreButtonHovered = false

    private static let shortcutGroups: [[(String, String)]] = [
        [
            ("Open location", "⌘L"),
            ("New tab", "⌘T"),
            ("New window", "⌘N"),
            ("Close pane", "⌘W"),
            ("Close tab", "⇧⌘W"),
            ("Reopen closed pane or tab", "⇧⌘T")
        ],
        [
            ("Split right", "⌘D"),
            ("Split below", "⇧⌘D"),
            ("Zoom pane", "⇧⌘↩"),
            ("Toggle sidebar", "⇧⌘S")
        ],
        [
            ("Back", "⌘["),
            ("Forward", "⌘]"),
            ("Reload page", "⌘R"),
            ("Find in page", "⌘F"),
            ("Find next", "⌘G"),
            ("Find previous", "⇧⌘G"),
            ("Zoom in", "⌘+"),
            ("Zoom out", "⌘−"),
            ("Actual size", "⌘0")
        ],
        [
            ("Show history", "⌘Y"),
            ("Settings", "⌘,")
        ]
    ]

    var body: some View {
        GeometryReader { geometry in
            ScrollView {
                VStack(spacing: 22) {
                    ForEach(0..<(showsMore ? Self.shortcutGroups.count : 2), id: \.self) { group in
                        VStack(spacing: 10) {
                            ForEach(Self.shortcutGroups[group].indices, id: \.self) { index in
                                let shortcut = Self.shortcutGroups[group][index]
                                HStack(alignment: .firstTextBaseline, spacing: 24) {
                                    Text(shortcut.0)
                                    Spacer(minLength: 0)
                                    Text(shortcut.1)
                                        .monospaced()
                                        .fixedSize()
                                }
                                .accessibilityElement(children: .combine)
                            }
                        }
                        .transition(reduceMotion ? .identity : .opacity.combined(with: .offset(y: -8)))
                    }
                    Button {
                        withAnimation(reduceMotion ? nil : .smooth(duration: 0.28)) {
                            showsMore.toggle()
                        }
                    } label: {
                        HStack(spacing: 6) {
                            // Keep both labels mounted so their width and local
                            // position stay stable while the whole pill moves.
                            ZStack {
                                Text("See more").opacity(showsMore ? 0 : 1)
                                Text("See less").opacity(showsMore ? 1 : 0)
                            }
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel(showsMore ? "See less" : "See more")
                            Image(systemName: "chevron.down")
                                .font(.system(size: 10, weight: .medium))
                                .rotationEffect(.degrees(showsMore ? 180 : 0))
                        }
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(.white.opacity(moreButtonHovered ? 0.65 : 0.48))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(.white.opacity(moreButtonHovered ? 0.08 : 0.045), in: Capsule())
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    // Animate the capsule and its contents in one coordinate space.
                    .geometryGroup()
                    .onHover { moreButtonHovered = $0 }
                    .accessibilityValue(showsMore ? "Expanded" : "Collapsed")
                    .frame(maxWidth: .infinity)
                }
                .font(.system(size: 13))
                .foregroundStyle(Chrome.muted)
                .frame(maxWidth: 320)
                .padding(28)
                .frame(maxWidth: .infinity, minHeight: geometry.size.height)
                .contentShape(Rectangle())
            }
        }
    }
}

@MainActor
private func iconButton(_ symbol: String, _ help: String, prominent: Bool = false, foregroundColor: Color? = nil, action: @escaping () -> Void) -> some View {
    Button(action: action) { Image(systemName: symbol) }
        .buttonStyle(ChromeButtonStyle(prominent: prominent, foregroundColor: foregroundColor)).help(help).accessibilityLabel(help)
}
