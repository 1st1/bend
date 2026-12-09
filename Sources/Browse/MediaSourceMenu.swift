import AppKit
import SwiftUI

@MainActor
final class MediaSourceMenu: NSObject {
    private var onSelect: ((String) -> Void)?

    func makeMenu(sources: [SidebarMediaSource], selectedID: String?,
                  favicon: (UUID) -> NSImage?, onSelect: @escaping (String) -> Void) -> NSMenu {
        self.onSelect = onSelect
        let menu = NSMenu()
        menu.autoenablesItems = false
        for source in sources {
            let label = "\(source.state.title) — \(source.state.site)"
            let title = label.count > 70 ? String(label.prefix(70)) + "…" : label
            let item = NSMenuItem(title: title,
                                  action: #selector(selectSource(_:)), keyEquivalent: "")
            if title != label { item.toolTip = label }
            item.target = self
            item.representedObject = source.id
            item.state = source.id == selectedID ? .on : .off
            let original = favicon(source.paneID) ?? NSImage(systemSymbolName: "music.note", accessibilityDescription: nil)
            item.image = original?.copy() as? NSImage
            item.image?.size = NSSize(width: 16, height: 16)
            // This public macOS 27 property is optional at runtime. KVC keeps
            // the macOS 26 SDK buildable; 1 is NSMenuItemImageVisibilityVisible.
            if item.responds(to: NSSelectorFromString("setPreferredImageVisibility:")) {
                item.setValue(1, forKey: "preferredImageVisibility")
            }
            menu.addItem(item)
        }
        return menu
    }

    @objc private func selectSource(_ item: NSMenuItem) {
        guard let id = item.representedObject as? String else { return }
        onSelect?(id)
    }
}

struct MediaSourceMenuButton: NSViewRepresentable {
    let label: String
    let value: String
    var onHover: (Bool) -> Void = { _ in }
    let makeMenu: (MediaSourceMenu) -> NSMenu

    func makeNSView(context: Context) -> Button {
        let button = Button()
        button.isBordered = false
        button.title = ""
        button.target = button
        button.action = #selector(Button.openMenu)
        return button
    }
    func updateNSView(_ button: Button, context: Context) {
        button.makeMenu = makeMenu
        button.onHover = onHover
        button.toolTip = label
        button.setAccessibilityLabel(label)
        button.setAccessibilityValue(value)
    }

    final class Button: NSButton {
        var makeMenu: ((MediaSourceMenu) -> NSMenu)?
        var onHover: ((Bool) -> Void)?
        private var hoverArea: NSTrackingArea?

        override func updateTrackingAreas() {
            super.updateTrackingAreas()
            if let hoverArea { removeTrackingArea(hoverArea) }
            let area = NSTrackingArea(rect: .zero, options: [.inVisibleRect, .activeAlways, .mouseEnteredAndExited],
                                      owner: self, userInfo: nil)
            addTrackingArea(area)
            hoverArea = area
        }
        override func mouseEntered(with event: NSEvent) {
            super.mouseEntered(with: event)
            onHover?(true)
        }
        override func mouseExited(with event: NSEvent) {
            super.mouseExited(with: event)
            onHover?(false)
        }
        override func draw(_ dirtyRect: NSRect) {} // SwiftUI draws the favicon pill.
        @objc func openMenu() {
            guard window != nil, let makeMenu else { return }
            let presenter = MediaSourceMenu()
            let menu = makeMenu(presenter)
            withExtendedLifetime(presenter) {
                menu.popUp(positioning: nil, at: NSPoint(x: bounds.minX, y: isFlipped ? bounds.maxY + 2 : bounds.minY - 2), in: self)
            }
            // Menu tracking may consume the exit event.
            onHover?(window.map { $0.isVisible && !isHiddenOrHasHiddenAncestor &&
                visibleRect.contains(convert($0.mouseLocationOutsideOfEventStream, from: nil)) } ?? false)
        }
    }
}
