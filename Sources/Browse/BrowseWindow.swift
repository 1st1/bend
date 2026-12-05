import AppKit

// @lat: [[lat.md/architecture/pane-transfers#Pane drag and drop]]
@MainActor
class BrowseWindow: NSWindow {
    weak var browserStore: BrowserStore?
    private(set) var dispatchingNativeMouseDown = false
    private enum PaneGesture {
        case idle
        case tracking(PaneDragSourceView)
        case awaitingRelease
    }
    private var paneGesture: PaneGesture = .idle
    fileprivate var pendingPaneSource: PaneDragSourceView?
    private let paneMouseTarget = PaneMouseTargetView()
    var activePaneDrag: PaneDragSourceView? {
        if case .tracking(let source) = paneGesture { return source }
        return nil
    }
    var capturesPaneGesture: Bool {
        if case .idle = paneGesture { return false }
        return true
    }

    private weak var chatHeaderPress: ChatHeaderNativeButton?

    // @lat: [[lat.md/architecture/session#Session lifecycle#Recent tab switching]]
    /// Handles Control-Tab; the argument is true for Control-Shift-Tab.
    var onRecentTabShortcut: ((_ backward: Bool) -> Void)?
    weak var shortcuts: CommandShortcuts?
    private var cycleModifiers: NSEvent.ModifierFlags = []

    func handleRecentTabKey(_ event: NSEvent) -> Bool {
        guard event.type == .keyDown, let onRecentTabShortcut,
              let key = event.keyCode == 48 ? "\t" : event.characters(byApplyingModifiers: []) else { return false }
        let binding = CommandBinding(key, event.modifierFlags)
        for command in RecentTabCommand.allCases {
            let configured = shortcuts.map { $0.binding(for: command.rawValue) } ?? command.defaultBinding
            guard configured == binding else { continue }
            cycleModifiers = event.modifierFlags.intersection([.control, .option, .command])
            onRecentTabShortcut(command == .previous)
            if cycleModifiers.isEmpty { browserStore?.endTabCycle() }
            return true
        }
        return false
    }

    /// AppKit offers key equivalents to the window's views first, and focused
    /// web content claims them for the page, so Control-Tab is taken here.
    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if handlePinnedCloseKey(event) || handleRecentTabKey(event) { return true }
        return super.performKeyEquivalent(with: event)
    }

    // Disabled menu items don't dispatch their shortcuts. Acknowledge only
    // the protected target here; leave normal closes to the responder chain.
    func handlePinnedCloseKey(_ event: NSEvent) -> Bool {
        guard event.type == .keyDown, let store = browserStore, store.selectedTab.isPinned,
              let key = event.characters(byApplyingModifiers: []) else { return false }
        let binding = CommandBinding(key, event.modifierFlags)
        let tab = store.selectedTab
        if binding == CommandBinding("w", .command), store.isPanePinned(tab.focusedPane) {
            store.blockedPinClose.send((tab.id, tab.focusedPane))
        } else if binding == shortcuts?.binding(for: "close") {
            store.blockedPinClose.send((tab.id, nil))
        } else { return false }
        return true
    }

    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseDown,
           let button = contentView?.superview?.subviews.compactMap({ $0 as? ChatHeaderNativeButton }).last(where: {
               $0.presentationActive && !$0.isHiddenOrHasHiddenAncestor && $0.bounds.contains($0.convert(event.locationInWindow, from: nil))
           }) {
            chatHeaderPress = button
            button.mouseDown(with: event)
            return
        }
        if let button = chatHeaderPress {
            if event.type == .leftMouseDragged { button.mouseDragged(with: event); return }
            if event.type == .leftMouseUp {
                chatHeaderPress = nil
                button.mouseUp(with: event)
                return
            }
        }
        InputDiagnostics.record(.window, event: event)
        if event.type == .flagsChanged, !event.modifierFlags.isSuperset(of: cycleModifiers) {
            cycleModifiers = []
            browserStore?.endTabCycle()
        }
        switch event.type {
        case .leftMouseDown:
            cancelPaneDrag()
            paneGesture = .idle
            // Floating chrome occludes native pane/window drag regions below it.
            if FloatingSidebarTrackingView.covers(event.locationInWindow, in: self) {
                forwardToAppKit(event)
                return
            }
            if let source = paneHandle(at: event.locationInWindow) {
                // Let AppKit perform native activation and window ordering.
                // Its mouse-down view must outlive any SwiftUI title handle.
                installPaneMouseTarget()
                pendingPaneSource = source
                defer { pendingPaneSource = nil }
                forwardToAppKit(event)
                return
            }
        case .leftMouseDragged:
            if capturesPaneGesture {
                forwardToAppKit(event)
                return
            }
        case .leftMouseUp:
            if capturesPaneGesture {
                forwardToAppKit(event)
                return
            }
        case .keyDown where event.keyCode == 53 && browserStore?.tabCycle != nil:
            browserStore?.cancelTabCycle()
            return
        case .keyDown where event.keyCode == 53 && capturesPaneGesture:
            cancelPaneDrag()
            return
        case .keyDown where event.keyCode == 53:
            if event.modifierFlags.intersection([.command, .control, .option, .shift]).isEmpty,
               (firstResponder as? ChatComposerTextView)?.clearRecalledPrompt() == true { return }
            if event.modifierFlags.intersection([.command, .control, .option, .shift]).isEmpty,
               attachedSheet == nil, (firstResponder as? NSTextInputClient)?.hasMarkedText() != true,
               let store = browserStore, store.openChats.contains(store.selectedTab.id),
               let chat = store.chats[store.selectedTab.id], chat.running {
                chat.stop()
                return
            }
        default: break
        }
        forwardToAppKit(event)
    }

    // Native tracking uses a stable, window-owned target instead of a title
    // handle that SwiftUI may hide, remove, or replace during the gesture.
    func forwardToAppKit(_ event: NSEvent) {
        InputDiagnostics.record(.appKit, event: event)
        let previous = dispatchingNativeMouseDown
        dispatchingNativeMouseDown = event.type == .leftMouseDown
        defer {
            dispatchingNativeMouseDown = previous
            InputDiagnostics.record(.appKitReturned, event: event)
        }
        super.sendEvent(event)
    }

    private func installPaneMouseTarget() {
        guard let frameView = contentView?.superview else { return }
        if paneMouseTarget.superview !== frameView {
            paneMouseTarget.removeFromSuperview()
            paneMouseTarget.frame = frameView.bounds
            paneMouseTarget.autoresizingMask = [.width, .height]
            frameView.addSubview(paneMouseTarget)
        }
    }

    fileprivate func beginPaneGesture(with event: NSEvent) {
        guard let source = pendingPaneSource else { return }
        InputDiagnostics.transition(.paneOwnership, .started, event: event, view: source)
        source.mouseDown(with: event)
        if source.mouseDownPoint != nil && source.window === self {
            paneGesture = .tracking(source)
            source.trackingWindow = self
        } else {
            source.cancelDrag()
            paneGesture = .awaitingRelease
        }
        InputDiagnostics.record(.paneConsumed, event: event, view: source)
    }

    fileprivate func continuePaneGesture(with event: NSEvent) {
        InputDiagnostics.record(.paneConsumed, event: event, view: activePaneDrag)
        activePaneDrag?.mouseDragged(with: event)
    }

    fileprivate func endPaneGesture(with event: NSEvent) {
        InputDiagnostics.record(.paneConsumed, event: event, view: activePaneDrag)
        // Release ownership before the drop can rebuild or close either window.
        let source = activePaneDrag
        paneGesture = .idle
        InputDiagnostics.transition(.paneOwnership, .finished, event: event, view: source, window: self)
        source?.mouseUp(with: event)
    }

    func releasePaneDrag(_ source: PaneDragSourceView) {
        if activePaneDrag === source {
            paneGesture = .awaitingRelease
            InputDiagnostics.transition(.paneOwnership, .cancelled, view: source, window: self)
        }
    }

    private func cancelPaneDrag() {
        let source = activePaneDrag
        if capturesPaneGesture { InputDiagnostics.transition(.paneOwnership, .cancelled, view: source, window: self) }
        if capturesPaneGesture { paneGesture = .awaitingRelease }
        source?.cancelDrag()
    }

    override func becomeKey() {
        super.becomeKey()
        InputDiagnostics.transition(.windowKey, .started, window: self)
    }
    override func resignKey() {
        InputDiagnostics.transition(.windowKey, .finished, window: self)
        cancelPaneDrag(); super.resignKey()
    }
    override func makeFirstResponder(_ responder: NSResponder?) -> Bool {
        InputDiagnostics.transition(.firstResponder, .requested, view: responder as? NSView, window: self)
        let accepted = super.makeFirstResponder(responder)
        InputDiagnostics.transition(.firstResponder, accepted ? .allowed : .denied, view: responder as? NSView, window: self)
        return accepted
    }
    override func close() {
        InputDiagnostics.transition(.windowClose, .started, window: self)
        cancelPaneDrag(); paneGesture = .idle; super.close()
    }

    private func paneHandle(at point: NSPoint) -> PaneDragSourceView? {
        guard let contentView else { return nil }
        func find(in view: NSView) -> PaneDragSourceView? {
            guard !view.isHiddenOrHasHiddenAncestor else { return nil }
            if let source = view as? PaneDragSourceView {
                guard source.window === self, let store = source.store,
                      source.tabID == store.selectedTab.id,
                      store.selectedTab.pages.contains(where: { $0.id == source.pageID }),
                      source.bounds.intersection(source.visibleRect).contains(source.convert(point, from: nil)) else { return nil }
                return source
            }
            for child in view.subviews.reversed() {
                if let source = find(in: child) { return source }
            }
            return nil
        }
        return find(in: contentView)
    }
}

// This view stays in the native window frame across tab/pane replacements. It
// only participates in hit testing for a validated pane press, so ordinary
// content, toolbar, hover, and scrolling events retain their normal targets.
@MainActor
final class PaneMouseTargetView: NSView {
    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func hitTest(_ point: NSPoint) -> NSView? {
        guard let window = window as? BrowseWindow,
              window.dispatchingNativeMouseDown, window.pendingPaneSource != nil else { return nil }
        return super.hitTest(point)
    }

    override func mouseDown(with event: NSEvent) {
        (window as? BrowseWindow)?.beginPaneGesture(with: event)
    }
    override func mouseDragged(with event: NSEvent) {
        (window as? BrowseWindow)?.continuePaneGesture(with: event)
    }
    override func mouseUp(with event: NSEvent) {
        (window as? BrowseWindow)?.endPaneGesture(with: event)
    }
}

enum RecentTabCommand: String, CaseIterable {
    case next = "nextRecentTab", previous = "previousRecentTab"
    var title: String { self == .next ? "Next Recent Tab" : "Previous Recent Tab" }
    var defaultBinding: CommandBinding { CommandBinding("\t", self == .next ? .control : [.control, .shift]) }
}
