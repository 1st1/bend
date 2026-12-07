import SwiftUI
import BrowseCore

private typealias FavoriteState<Value> = SwiftUI.State<Value>

// @lat: [[lat.md/architecture/favorites#Sidebar favorites]]
struct SidebarFavorites: View {
    @ObservedObject var store: BrowserStore
    @FavoriteState private var editingLabel: SidebarFavorite?
    @FavoriteState private var draft = ""
    @StateObject private var preview = TabReorderPreview()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.layoutDirection) private var direction

    init(store: BrowserStore) { self.store = store }

    var body: some View {
        let selectedID = store.selectedSidebarFavorite(in: store.selectedTab)?.id
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 7), count: 3), spacing: 7) {
            ForEach(store.favorites) { favorite in
                let target = store.favoriteTarget(favorite.id)
                let selected = favorite.id == selectedID
                let tile = Button { store.openFavorite(favorite.id) } label: {
                    Group {
                        if let data = favorite.iconPNG, let image = NSImage(data: data) {
                            Image(nsImage: image).resizable().interpolation(.high).scaledToFit()
                        } else {
                            Text(String((URL(string: favorite.address)?.host ?? favorite.title).prefix(1)).uppercased())
                                .font(.system(size: 17, weight: .medium)).foregroundStyle(.secondary)
                        }
                    }
                    .frame(width: 20, height: 20)
                    .mask {
                        if favorite.label != nil {
                            LinearGradient(stops: [.init(color: .white, location: 0.34),
                                                   .init(color: .white.opacity(0.11), location: 1)],
                                           startPoint: .top, endPoint: .bottom)
                        } else { Color.white }
                    }
                    .accessibilityHidden(true)
                    .frame(maxWidth: .infinity).frame(height: 44)
                    .overlay(alignment: .bottom) {
                        if let label = favorite.label {
                            Text(label)
                                .font(.system(size: 8.8, weight: .medium))
                                .foregroundStyle(.white.opacity(0.79))
                                .shadow(color: .black.opacity(0.13), radius: 3, y: -0.8)
                                .lineLimit(1).truncationMode(.tail)
                                .padding(.horizontal, 4).padding(.bottom, 7.1)
                        }
                    }
                }
                .buttonStyle(FavoriteTileStyle(selected: selected))
                let index = store.favorites.firstIndex { $0.id == favorite.id } ?? 0
                let next = index + preview.offsets[favorite.id, default: 0]
                let columns = CGFloat(next % 3 - index % 3) * (direction == .rightToLeft ? -1 : 1)
                tile
                .opacity(preview.draggedID == favorite.id ? 0 : 1)
                .visualEffect { content, geometry in
                    content.offset(x: columns * (geometry.size.width + 7),
                                   y: CGFloat(next / 3 - index / 3) * (geometry.size.height + 7))
                }
                .animation(reduceMotion || preview.draggedID == nil ? nil : .easeOut(duration: 0.15), value: next)
                // Keep hit targets in layout coordinates as their tiles slide.
                .overlay {
                    FavoriteDragHandle(store: store, id: favorite.id, preview: preview) {
                        let view = NSHostingView(rootView: tile.background(.regularMaterial,
                            in: RoundedRectangle(cornerRadius: Chrome.sidebarItemCornerRadius)))
                        view.sizingOptions = []
                        return view
                    }
                }
                .modifier(FavoriteHoverPreview(store: store, favorite: favorite, tab: target?.tab,
                    enabled: preview.draggedID == nil && editingLabel == nil))
                .accessibilityLabel([favorite.label ?? favorite.title, favorite.googleAccountEmail].compactMap { $0 }.joined(separator: ", "))
                .accessibilityValue(selected ? "Selected" : "")
                .accessibilityIdentifier("favorite-\(favorite.id)")
                .background(WindowDragArea(excluded: true))
                .contextMenu {
                    Button(favorite.label == nil ? "Add Label…" : "Edit Label…") {
                        draft = favorite.label ?? ""
                        editingLabel = favorite
                    }
                    if GoogleFavoriteService(address: favorite.address) != nil {
                        Button("Google Account…") { store.customizeFavorite(favorite.id) }
                    }
                    Button("Remove from Favorites") { store.removeFavorite(favorite.id) }
                    if let target {
                        Button("Duplicate tab") { store.duplicateTab(target.tab.id) }
                        Button("Close tab") { store.closeTab(target.tab.id) }.disabled(target.tab.isPinned)
                    }
                }
            }
        }.sheet(item: $editingLabel) { favorite in
            VStack(alignment: .leading, spacing: 12) {
                Text("Favorite label").font(.headline)
                TextField("Label", text: $draft).textFieldStyle(.roundedBorder)
                Text("Leave blank to show only the icon.").font(.caption).foregroundStyle(.secondary)
                HStack {
                    Spacer()
                    Button("Cancel") { editingLabel = nil }.keyboardShortcut(.cancelAction)
                    Button("Save") {
                        store.setFavoriteLabel(draft, for: favorite.id)
                        editingLabel = nil
                    }.keyboardShortcut(.defaultAction)
                }
            }.padding(20).frame(width: 300)
        }
    }

}

private struct FavoriteHoverPreview: ViewModifier {
    let store: BrowserStore
    let favorite: SidebarFavorite
    let tab: BrowserTab?
    let enabled: Bool
    @FavoriteState private var hovered = false

    func body(content: Content) -> some View {
        content.onHover { hovered = $0 }
            .onDisappear { hovered = false }
            .background {
                if let tab {
                    TabPreviewAnchor(store: store, tab: tab, hovered: hovered && enabled)
                        .accessibilityHidden(true)
                }
            }
            .help(tab == nil ? "\(favorite.label ?? favorite.title)\n\(favorite.googleAccountEmail ?? favorite.address)" : "")
    }
}

private struct FavoriteTileStyle: ButtonStyle {
    let selected: Bool

    func makeBody(configuration: Configuration) -> some View {
        Tile(configuration: configuration, selected: selected)
    }

    private struct Tile: View {
        let configuration: ButtonStyleConfiguration
        let selected: Bool
        @Environment(\.accessibilityReduceMotion) private var reduceMotion
        private var shape: RoundedRectangle {
            RoundedRectangle(cornerRadius: Chrome.sidebarItemCornerRadius)
        }

        var body: some View {
            configuration.label
                .background {
                    shape.fill(ChromeButtonStyle.highlightBackground)
                        .opacity(selected ? 0 : 1)
                }
                .modifier(TabSelectionMaterial(selected: selected, shape: shape))
                .contentShape(shape)
                .animation(reduceMotion ? nil : .easeOut(duration: 0.1), value: selected)
        }
    }
}
