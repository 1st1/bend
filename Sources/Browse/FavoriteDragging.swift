import SwiftUI

struct FavoriteDragHandle: NSViewRepresentable {
    let store: BrowserStore
    let id: UUID
    let preview: TabReorderPreview
    let makeTile: () -> NSView

    func makeNSView(context: Context) -> FavoriteDragSourceView { FavoriteDragSourceView() }
    func updateNSView(_ view: FavoriteDragSourceView, context: Context) {
        view.store = store; view.id = id; view.preview = preview; view.makeTile = makeTile
    }
    static func dismantleNSView(_ view: FavoriteDragSourceView, coordinator: ()) { view.cancelDrag() }
}

@MainActor
final class FavoriteDragSourceView: SidebarDragSourceView {
    weak var store: BrowserStore?
    weak var preview: TabReorderPreview?
    var id: UUID?
    var makeTile: (() -> NSView)?
    private var origin: NSPoint?
    private var grab = NSPoint.zero
    private(set) var floatingTile: NSView?
    private var slots: [FavoriteDragSourceView] = []
    private var destination: UUID?

    override func hitTest(_ point: NSPoint) -> NSView? {
        // Let SwiftUI present the tile's existing context menu.
        if let event = NSApp.currentEvent, event.type == .rightMouseDown ||
            (event.type == .leftMouseDown && event.modifierFlags.contains(.control)) { return nil }
        return super.hitTest(point)
    }

    override func mouseDown(with event: NSEvent) {
        cancelDrag()
        origin = event.locationInWindow
    }

    override func mouseDragged(with event: NSEvent) {
        guard let origin, let store, let id, let preview, let content = window?.contentView,
              store.favorites.contains(where: { $0.id == id }) else { cancelDrag(); return }
        if floatingTile == nil {
            guard crossedThreshold(from: origin, to: event.locationInWindow), let tile = makeTile?() else { return }
            let frame = content.convert(bounds, from: self)
            let down = content.convert(origin, from: nil)
            grab = NSPoint(x: down.x - frame.minX, y: down.y - frame.minY)
            func collect(_ view: NSView) {
                if let handle = view as? FavoriteDragSourceView, handle.preview === preview {
                    slots.append(handle)
                } else { view.subviews.forEach(collect) }
            }
            collect(content)
            tile.frame = frame
            content.addSubview(tile, positioned: .above, relativeTo: nil)
            floatingTile = tile
            preview.draggedID = id
            beginTracking()
        }
        update(at: event.locationInWindow)
    }

    private func update(at point: NSPoint) {
        guard let tile = floatingTile, let content = tile.superview, let store, let id else { return }
        SidebarTabRow.positionDragPreview(tile, at: content.convert(point, from: nil), grabPoint: grab)
        destination = slots.first { slot in
            slot.window === window && !slot.isHiddenOrHasHiddenAncestor &&
                slot.bounds.insetBy(dx: -3.5, dy: -3.5).intersection(slot.visibleRect).contains(slot.convert(point, from: nil))
        }?.id
        let ids = store.favorites.map(\.id)
        guard let destination, let from = ids.firstIndex(of: id), let to = ids.firstIndex(of: destination),
              from != to else { preview?.clear(); return }
        preview?.show(ids: ids, source: id, target: destination, after: from < to)
    }

    override func mouseUp(with event: NSEvent) {
        guard origin != nil, let id else { return }
        let wasDragging = floatingTile != nil
        if wasDragging { update(at: event.locationInWindow) }
        let target = destination
        cancelDrag()
        if wasDragging {
            if let target { _ = store?.moveFavorite(id, toSlotOf: target) }
        } else if bounds.contains(convert(event.locationInWindow, from: nil)) { store?.openFavorite(id) }
    }

    override func cancelDrag() {
        if floatingTile != nil {
            preview?.clear(); preview?.draggedID = nil
            floatingTile?.removeFromSuperview(); floatingTile = nil
            window?.contentView?.layoutSubtreeIfNeeded()
        }
        origin = nil; destination = nil; slots.removeAll()
        endTracking()
    }
}
