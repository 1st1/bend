import AppKit
import SwiftUI
import Combine

struct ChatHeaderButton: NSViewRepresentable {
    let symbol: String
    let label: String
    var visibleTitle: String? = nil
    var badgeCount: Int?
    var badgeChecked = false
    var controlWidth: CGFloat = 28
    var enabled = true
    var trailingInset: CGFloat = 10
    var verticalOffset: CGFloat = 0
    var onLeft = false
    var panelWidth: CGFloat = BrowserStore.defaultChatWidth
    var chat: TabChat? = nil
    let action: () -> Void
    func makeNSView(context: Context) -> ChatHeaderButtonAnchor {
        let button = ChatHeaderNativeButton()
        button.isBordered = false
        button.imagePosition = .imageOnly
        button.setButtonType(.momentaryChange)
        button.target = button
        button.action = #selector(ChatHeaderNativeButton.invoke)
        return ChatHeaderButtonAnchor(button: button)
    }
    func updateNSView(_ anchor: ChatHeaderButtonAnchor, context: Context) {
        anchor.onLeft = onLeft
        anchor.panelWidth = panelWidth
        anchor.trailingInset = trailingInset
        anchor.verticalOffset = verticalOffset
        anchor.controlWidth = controlWidth
        let button = anchor.button
        button.symbol = symbol
        button.title = visibleTitle ?? ""
        button.badgeCount = badgeCount
        button.badgeChecked = badgeChecked
        button.toolTip = label
        button.setAccessibilityLabel(label)
        button.isEnabled = enabled
        button.callback = action
        button.refreshAppearance()
        anchor.observePresentation(store: chat?.store, tabID: chat?.tabID)
        anchor.placeButton()
    }
    static func dismantleNSView(_ anchor: ChatHeaderButtonAnchor, coordinator: ()) { anchor.button.removeFromSuperview() }
}

final class ChatHeaderNativeButton: NSButton {
    var symbol = ""
    var badgeCount: Int?
    var badgeChecked = false
    var callback: (() -> Void)?
    var presentationActive = true
    override func hitTest(_ point: NSPoint) -> NSView? {
        presentationActive && super.hitTest(point) != nil ? self : nil
    }
    private var hovered = false
    private let glyph = NSImageView()
    private let caption = NSTextField(labelWithString: "")
    private let badge = ChatToolCountPill()
    private lazy var content: NSStackView = {
        let stack = NSStackView(views: [glyph, caption, badge])
        stack.orientation = .horizontal
        stack.alignment = .centerY
        stack.spacing = 5
        caption.font = .systemFont(ofSize: 12)
        glyph.imageScaling = .scaleProportionallyDown
        glyph.widthAnchor.constraint(equalToConstant: 14).isActive = true
        glyph.heightAnchor.constraint(equalToConstant: 14).isActive = true
        stack.setAccessibilityElement(false)
        glyph.setAccessibilityElement(false)
        caption.setAccessibilityElement(false)
        badge.setAccessibilityElement(false)
        addSubview(stack)
        stack.translatesAutoresizingMaskIntoConstraints = false
        let horizontal = badgeCount == nil ? stack.centerXAnchor.constraint(equalTo: centerXAnchor)
            : stack.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -ChatToolCountPill.outerInset)
        NSLayoutConstraint.activate([horizontal, stack.centerYAnchor.constraint(equalTo: centerYAnchor)])
        return stack
    }()
    // The stack draws the label; the button still handles actions and accessibility.
    override func draw(_ dirtyRect: NSRect) {}
    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) { if isEnabled && presentationActive { highlight(true) } }
    override func mouseDragged(with event: NSEvent) {
        highlight(isEnabled && bounds.contains(convert(event.locationInWindow, from: nil)))
    }
    override func mouseUp(with event: NSEvent) {
        let activate = presentationActive && isEnabled && isHighlighted && bounds.contains(convert(event.locationInWindow, from: nil))
        highlight(false)
        if activate { _ = sendAction(action, to: target) }
    }
    @objc func invoke() { callback?() }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for area in trackingAreas { removeTrackingArea(area) }
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self))
    }
    override func mouseEntered(with event: NSEvent) { hovered = true; refreshAppearance() }
    override func mouseExited(with event: NSEvent) { hovered = false; refreshAppearance() }
    func refreshAppearance() {
        _ = content
        let color: NSColor = !isEnabled ? .tertiaryLabelColor : hovered ? .labelColor : .secondaryLabelColor
        glyph.image = symbol.isEmpty ? nil : NSImage(systemSymbolName: symbol, accessibilityDescription: nil)?
            .withSymbolConfiguration(.init(pointSize: 13, weight: .regular))
        glyph.contentTintColor = color
        glyph.isHidden = symbol.isEmpty
        caption.stringValue = title
        caption.textColor = color
        caption.isHidden = title.isEmpty
        badge.text = "\(badgeCount ?? 0)" + (badgeChecked ? " ✓" : "")
        badge.checked = badgeChecked
        badge.isHidden = badgeCount == nil
        wantsLayer = true
        layer?.cornerRadius = 14
        layer?.backgroundColor = (hovered && isEnabled ? NSColor.labelColor.withAlphaComponent(0.06) : .clear).cgColor
    }
}

final class ChatToolCountPill: NSView {
    // Concentric capsule ends inside the 28-point toolbar button.
    static let outerInset: CGFloat = 3
    private static let height = 28 - 2 * outerInset
    static func buttonWidth(count: Int, checked: Bool) -> CGFloat {
        let title = ("WebMCP" as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: 12)])
        return 12 + ceil(title.width) + 5 + pillWidth("\(count)" + (checked ? " ✓" : "")) + outerInset
    }
    var text = "" { didSet { if text != oldValue { invalidateIntrinsicContentSize(); needsDisplay = true } } }
    var checked = false { didSet { if checked != oldValue { needsDisplay = true } } }
    private static let attributes: [NSAttributedString.Key: Any] = [
            .font: NSFont.monospacedDigitSystemFont(ofSize: 10, weight: .semibold),
            .foregroundColor: NSColor.labelColor
    ]
    private static func pillWidth(_ text: String) -> CGFloat {
        max(height, ceil((text as NSString).size(withAttributes: attributes).width) + 10)
    }
    override var intrinsicContentSize: NSSize {
        NSSize(width: Self.pillWidth(text), height: Self.height)
    }
    override func draw(_ dirtyRect: NSRect) {
        let fill = checked ? NSColor.systemGreen.withAlphaComponent(0.45) : NSColor.labelColor.withAlphaComponent(0.154)
        fill.setFill()
        NSBezierPath(roundedRect: bounds, xRadius: bounds.midY, yRadius: bounds.midY).fill()
        let size = (text as NSString).size(withAttributes: Self.attributes)
        (text as NSString).draw(at: NSPoint(x: bounds.midX - size.width / 2, y: bounds.midY - size.height / 2),
                  withAttributes: Self.attributes)
    }
}

// The unified toolbar overlays SwiftUI content in this strip. Mount the actual
// control above it while the SwiftUI anchor owns its lifetime; the window owns its stable position.
final class ChatHeaderButtonAnchor: NSView {
    let button: ChatHeaderNativeButton
    var trailingInset: CGFloat = 10
    var verticalOffset: CGFloat = 0
    var onLeft = false
    var panelWidth: CGFloat = BrowserStore.defaultChatWidth
    var controlWidth: CGFloat = 28
    private weak var observedStore: BrowserStore?
    private var observedTabID: UUID?
    private var presentationObservation: AnyCancellable?
    private var presented = true

    func observePresentation(store: BrowserStore?, tabID: UUID?) {
        guard observedStore !== store || observedTabID != tabID else { return }
        observedStore = store; observedTabID = tabID
        presentationObservation = nil
        guard let store, let tabID else { return }
        presentationObservation = store.$openChats.combineLatest(store.$session.map(\.selectedTab))
            .sink { [weak self] open, selected in
                self?.setPresented(open.contains(tabID) && selected == tabID, animated: selected == tabID)
            }
    }

    func setPresented(_ visible: Bool, animated: Bool) {
        guard presented != visible else { return }
        presented = visible
        button.presentationActive = visible
        button.highlight(false)
        if visible {
            button.layer?.removeAllAnimations()
            button.alphaValue = 1
            placeButton()
            reveal(animated: animated)
            return
        }
        button.layer?.removeAnimation(forKey: "chatReveal")
        let destination = NSPoint(x: button.frame.minX + (onLeft ? -24 : 24), y: button.frame.minY)
        guard animated, window != nil, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else {
            button.alphaValue = 0; button.isHidden = true
            return
        }
        NSAnimationContext.runAnimationGroup { context in
            context.duration = 0.08
            context.timingFunction = CAMediaTimingFunction(name: .easeOut)
            button.animator().alphaValue = 0
            button.animator().setFrameOrigin(destination)
        } completionHandler: { [weak self] in
            guard let self, !self.presented else { return }
            self.button.isHidden = true
        }
    }

    private func reveal(animated: Bool) {
        button.wantsLayer = true
        button.alphaValue = 1
        guard animated, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { return }
        let fade = CABasicAnimation(keyPath: "opacity")
        fade.fromValue = 0
        fade.toValue = 1
        fade.duration = 0.16
        fade.timingFunction = CAMediaTimingFunction(name: .easeOut)
        button.layer?.add(fade, forKey: "chatReveal")
    }

    init(button: ChatHeaderNativeButton) { self.button = button; super.init(frame: .zero) }
    required init?(coder: NSCoder) { return nil }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        NotificationCenter.default.removeObserver(self, name: NSWindow.didResizeNotification, object: nil)
        if let window {
            NotificationCenter.default.addObserver(self, selector: #selector(windowResized), name: NSWindow.didResizeNotification, object: window)
        }
        placeButton()
    }
    @objc private func windowResized(_ notification: Notification) { placeButton() }
    override func layout() { super.layout(); placeButton() }
    override func setFrameOrigin(_ newOrigin: NSPoint) { super.setFrameOrigin(newOrigin); placeButton() }
    override func setFrameSize(_ newSize: NSSize) { super.setFrameSize(newSize); placeButton() }
    func placeButton() {
        guard presented else { return }
        guard let frameView = window?.contentView?.superview else { button.removeFromSuperview(); return }
        let newlyAttached = button.superview !== frameView
        if newlyAttached { frameView.addSubview(button, positioned: .above, relativeTo: nil) }
        // Pin to the configured chat edge, independent of transition transforms.
        let rightEdge = onLeft ? frameView.bounds.minX + panelWidth : frameView.bounds.maxX
        button.frame = NSRect(x: rightEdge - trailingInset - controlWidth,
                               y: frameView.bounds.maxY - Chrome.headerCenterY - 14 - verticalOffset,
                              width: controlWidth, height: 28)
        button.isHidden = isHiddenOrHasHiddenAncestor
        if newlyAttached { reveal(animated: true) }
    }
}
