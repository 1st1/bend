import BrowseCore
import Foundation
import Testing

// Opt-in native oracle for the website's generated layout rule.
@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_MINIMUM_SIZE_SAMPLES"] != nil))
func websiteMinimumSizeSamples() throws {
    let output = try #require(ProcessInfo.processInfo.environment["BEND_MINIMUM_SIZE_SAMPLES"])
    struct Sample: Encodable {
        let layout: PaneLayout
        let viewport: CGSize
        let size: CGSize
        let panes: [Pane]
        let dividers: [Divider]
    }
    struct Pane: Encodable {
        let id: UUID
        let frame: CGRect
        let insertionAxis: SplitAxis
    }
    struct Divider: Encodable {
        let id: UUID
        let axis: SplitAxis
        let frame: CGRect
        let firstLength, available, minimum, maximum: CGFloat
        let changes: [Change]
    }
    struct Change: Encodable {
        let length: CGFloat
        let fraction: Double
        let layout: PaneLayout
    }
    func layouts(leaves: Int) -> [PaneLayout] {
        guard leaves > 1 else { return [.pane(UUID())] }
        var result: [PaneLayout] = []
        for left in 1..<leaves {
            for a in layouts(leaves: left) {
                for b in layouts(leaves: leaves - left) {
                    for axis: SplitAxis in [.horizontal, .vertical] {
                        result.append(.split(id: UUID(), axis: axis, fraction: 0.5, first: a, second: b))
                    }
                }
            }
        }
        return result
    }
    let manual = PaneLayout.split(id: UUID(), axis: .horizontal, fraction: 0.67,
        first: .pane(UUID()), second: .pane(UUID()))
    let mixed = [true, false].map { automatic in
        PaneLayout.split(id: UUID(), axis: .horizontal, fraction: 0.5, first: manual,
            second: .pane(UUID()), isAutomatic: automatic)
    }
    let trees = (1...4).flatMap { layouts(leaves: $0) } + mixed
    let samples = trees.flatMap { layout in
        [CGSize.zero, CGSize(width: 1701, height: 1203)].map { viewport in
            let g = PaneGeometry(layout: layout, viewport: viewport)
            return Sample(layout: layout, viewport: viewport, size: g.size,
                panes: g.panes.map { Pane(id: $0.id, frame: $0.frame, insertionAxis: $0.insertionAxis) },
                dividers: g.dividers.map { d in
                    Divider(id: d.id, axis: d.axis, frame: d.frame, firstLength: d.firstLength,
                        available: d.available, minimum: d.minimum, maximum: d.maximum,
                        changes: [-1, d.firstLength + 39, d.available + 1].map { length in
                            let fraction = d.fraction(forLength: length)
                            return Change(length: length, fraction: fraction,
                                layout: layout.resizing(d.id, to: fraction, geometry: g))
                        })
                })
        }
    }
    try JSONEncoder().encode(samples).write(to: URL(fileURLWithPath: output))
}
