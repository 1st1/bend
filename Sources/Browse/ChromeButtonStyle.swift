import AppKit
import SwiftUI

private typealias ButtonState<Value> = SwiftUI.State<Value>

// @lat: [[lat.md/architecture/pane-controls#Toolbar button styling]]
struct ChromeButtonStyle: ButtonStyle {
    static let highlightBackground = Color.primary.opacity(0.06)
    var prominent = false
    var pill = false
    var colorOnHover = false
    var foregroundColor: Color?

    func makeBody(configuration: Configuration) -> some View {
        styledLabel(configuration.label, pressed: configuration.isPressed)
    }

    func styledLabel(_ label: some View, pressed: Bool = false, nativeHover: Bool? = nil) -> some View {
        ChromeButton(label: label, pressed: pressed, nativeHover: nativeHover, prominent: prominent, pill: pill, colorOnHover: colorOnHover, foregroundColor: foregroundColor)
    }

    private struct ChromeButton<Label: View>: View {
        let label: Label
        let pressed: Bool
        let nativeHover: Bool?
        let prominent: Bool
        let pill: Bool
        let colorOnHover: Bool
        let foregroundColor: Color?
        @ButtonState<Bool> private var hovered = false
        @Environment(\.isEnabled) private var enabled
        @Environment(\.accessibilityReduceMotion) private var reduceMotion
        @Environment(\.colorSchemeContrast) private var contrast

        private var highlighted: Bool { enabled && ((nativeHover ?? hovered) || pressed) }
        // Hierarchical styles retain the system's material/vibrancy treatment.
        // Fixed RGB colors here made enabled controls resemble disabled ones.
        private var iconStyle: HierarchicalShapeStyle {
            if !enabled { return .tertiary }
            return highlighted || contrast == .increased ? .primary : .secondary
        }

        var body: some View {
            label
                .font(.system(size: prominent ? 14 : 12, weight: .regular))
                .imageScale(.medium)
                .symbolRenderingMode(.monochrome)
                .foregroundStyle(foregroundColor.map { AnyShapeStyle($0) } ?? AnyShapeStyle(iconStyle))
                .saturation(colorOnHover && !highlighted ? 0 : 1)
                .padding(.horizontal, pill ? 6 : 0)
                .frame(width: pill ? nil : (prominent ? 28 : 24), height: prominent ? 28 : 24)
                .background {
                    Capsule()
                        .fill(ChromeButtonStyle.highlightBackground.opacity(highlighted ? 1 : 0))
                        .frame(width: pill ? nil : (prominent ? 28 : 22), height: prominent ? 28 : 22)
                        // Fade only the hover fill. Animating hierarchical
                        // foreground styles can crossfade text through clear.
                        .animation(reduceMotion ? nil : .easeOut(duration: 0.1), value: highlighted)
                }
                .contentShape(Rectangle())
                .onHover { hovered = $0 }
                // Native menu tracking can swallow the mouse-exit event.
                // Clear the cached hover on both sides of that tracking loop.
                .onReceive(NotificationCenter.default.publisher(for: NSMenu.didBeginTrackingNotification)) { _ in
                    hovered = false
                }
                .onReceive(NotificationCenter.default.publisher(for: NSMenu.didEndTrackingNotification)) { _ in
                    hovered = false
                }
        }
    }
}
