import Foundation

/// Host coordinates use a top-left origin. The visible clip is taken before displacement:
/// a lifted row moves visually, but its stationary midpoint still controls reordering.
public struct SidebarDragRow {
    public let id: UUID
    public let frame: CGRect
    public let clip: CGRect
    public let offset: CGFloat
    public init(id: UUID, frame: CGRect, clip: CGRect, offset: CGFloat) {
        self.id = id; self.frame = frame; self.clip = clip; self.offset = offset
    }
}
public enum SidebarDragKind: String { case join, before, after }
public struct SidebarDragHit {
    public let kind: SidebarDragKind
    public let id: UUID
    public let frame: CGRect
}
public enum SidebarDragPolicy {
    public static func canJoinCanvas(source: UUID?, selected: UUID, zoomed: UUID?) -> Bool {
        return zoomed == nil && selected != source
    }
    /// Source may be absent when a pane is entering the sidebar as a new tab.
    public static func slotOffset(index: Int, source: Int, target: Int, after: Bool) -> Int {
        guard target >= 0, source != target else { return 0 }
        let destination = target - (source >= 0 && source < target ? 1 : 0) + (after ? 1 : 0)
        if index == source { return destination - index }
        let base = index - (source >= 0 && source < index ? 1 : 0)
        return base + (base >= destination ? 1 : 0) - index
    }

    public static func tabPlacement(rows: [SidebarDragRow], point: CGPoint, source: UUID) -> SidebarDragHit? {
        let candidates = rows.map { row in
            SidebarDragRow(id: row.id, frame: row.frame.intersection(row.clip), clip: row.clip, offset: row.offset)
        }.filter { row in row.id != source && !row.frame.isEmpty }.sorted { a, b in a.frame.midY < b.frame.midY }
        for row in candidates {
            let frame = row.frame.offsetBy(dx: 0, dy: row.offset)
            let zone = frame.insetBy(dx: 0, dy: frame.height * 0.2)
            if zone.contains(point) { return SidebarDragHit(kind: .join, id: row.id, frame: frame) }
        }
        for row in candidates {
            if point.y < row.frame.midY { return SidebarDragHit(kind: .before, id: row.id, frame: row.frame) }
        }
        guard let last = candidates.last else { return nil }
        return SidebarDragHit(kind: .after, id: last.id, frame: last.frame)
    }

    /// The source ID denotes a pending return; a join never targets the source row.
    public static func hoverTarget(join: UUID?, source: UUID, sameWindow: Bool, selected: UUID, previewed: UUID?) -> UUID? {
        if let join { return join }
        return sameWindow && selected == previewed ? source : nil
    }
    public static func hoverDelay(returning: Bool) -> Int { return returning ? 500 : 400 }
    public static func acceptsHover(target: UUID, pending: UUID?, source: UUID, tracking: Bool, sourceExists: Bool,
                                    sameWindow: Bool, selected: UUID, previewed: UUID?, join: UUID?, targetExists: Bool) -> Bool {
        guard tracking, sourceExists, target == pending else { return false }
        if target == source { return sameWindow && selected == previewed }
        return targetExists && join == target
    }
}
