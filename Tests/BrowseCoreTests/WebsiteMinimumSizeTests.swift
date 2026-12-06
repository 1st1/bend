import BrowseCore
import Foundation
import Testing

// Opt-in native oracle for the website's generated layout rule.
@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_MINIMUM_SIZE_SAMPLES"] != nil))
func websiteMinimumSizeSamples() throws {
    let output = try #require(ProcessInfo.processInfo.environment["BEND_MINIMUM_SIZE_SAMPLES"])
    struct Sample: Encodable {
        let layout: PaneLayout
        let width: CGFloat
        let height: CGFloat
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
    let samples = (1...4).flatMap { layouts(leaves: $0) }.map { layout in
        let size = PaneGeometry(layout: layout, viewport: .zero).size
        return Sample(layout: layout, width: size.width, height: size.height)
    }
    try JSONEncoder().encode(samples).write(to: URL(fileURLWithPath: output))
}
