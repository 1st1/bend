import AppKit
import WebKit

// @lat: [[lat.md/architecture/link-navigation#Link hover preview]]
@MainActor
extension PageController {
    override func webView(_ sender: WKWebView, didHoverLink url: URL?) {
        guard sender === webView else { return }
        let preview = Self.displayURL(url?.absoluteString ?? "")
        if webView.hoveredLink != preview { webView.hoveredLink = preview }
    }

    static func displayURL(_ url: String) -> String {
        // Keep URLs encoded and remove invisible direction/control characters;
        // page-supplied text must not visually reorder the destination.
        let visible = url.prefix(4096).unicodeScalars.filter {
            !CharacterSet.controlCharacters.contains($0) &&
            ![0x061C, 0x200E, 0x200F, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E,
              0x2066, 0x2067, 0x2068, 0x2069].contains($0.value)
        }
        return String(String.UnicodeScalarView(visible))
    }
}

@MainActor
final class LinkHoverPreview: NSView {
    private let label = NSTextField(labelWithString: "")
    var url: String {
        get { label.stringValue }
        set {
            label.stringValue = newValue
            isHidden = newValue.isEmpty
            needsLayout = true
        }
    }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.cornerRadius = 5
        layer?.backgroundColor = NSColor(white: 0.12, alpha: 0.94).cgColor
        layer?.borderColor = NSColor.white.withAlphaComponent(0.12).cgColor
        layer?.borderWidth = 0.5
        label.font = .systemFont(ofSize: 12)
        label.textColor = NSColor(white: 0.94, alpha: 1)
        label.lineBreakMode = .byTruncatingMiddle
        label.maximumNumberOfLines = 1
        label.setAccessibilityElement(false)
        addSubview(label)
        setAccessibilityElement(false)
        isHidden = true
    }

    required init?(coder: NSCoder) { return nil }

    func place(in bounds: NSRect, avoiding pointer: NSPoint? = nil) {
        let available = bounds.insetBy(dx: min(8, bounds.width / 2), dy: 0)
        // The cell includes internal text-layout padding that neither the
        // attributed string width nor drawingRect reports. Round up so a
        // fractional fitting width cannot trigger middle truncation.
        let fittingWidth = label.cell?.cellSize.width ?? label.intrinsicContentSize.width
        let width = min(ceil(fittingWidth) + 14, available.width)
        var placement = NSRect(x: available.minX, y: bounds.minY + 8, width: width, height: 22)
        let clearance: CGFloat = 12
        // Always compare against the preferred left position, not the current
        // frame, so a stationary cursor cannot make the preview bounce sides.
        if let pointer, placement.insetBy(dx: -clearance, dy: -clearance).contains(pointer) {
            placement.origin.x = available.maxX - width
            if placement.insetBy(dx: -clearance, dy: -clearance).contains(pointer) {
                // A long URL may span both corners. Truncate into whichever
                // side has more room, keeping a gap around the cursor.
                let leftSpace = max(0, pointer.x - clearance - available.minX)
                let rightSpace = max(0, available.maxX - pointer.x - clearance)
                if rightSpace >= leftSpace {
                    placement.size.width = min(width, rightSpace)
                    placement.origin.x = available.maxX - placement.width
                } else {
                    placement.size.width = min(width, leftSpace)
                    placement.origin.x = available.minX
                }
            }
        }
        frame = placement
        label.frame = NSRect(x: 7, y: 3, width: max(0, placement.width - 14), height: 16)
    }

    override func hitTest(_ point: NSPoint) -> NSView? { nil }
}
