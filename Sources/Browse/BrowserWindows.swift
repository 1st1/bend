import AppKit
import SwiftUI
import BrowseCore

// @lat: [[lat.md/architecture/windows#Browser windows]]
@MainActor
final class BrowserWindows {
    let sharedStore: BrowserStore
    private let root: URL
    private(set) var windows: [BrowserWindowSession] = []
    private weak var lastActive: BrowserWindowSession?
    var onSettings: ((SettingsSection) -> Void)?
    weak var shortcuts: CommandShortcuts? {
        didSet { for context in windows { context.window.shortcuts = shortcuts } }
    }
    private var terminating = false

    init(root: URL? = nil, persistentExtensions: Bool = true) {
        self.root = root ?? AppProfile.current.supportDirectory
        sharedStore = BrowserStore(sessionFile: self.root.appendingPathComponent("session.json"),
                                   persistentExtensions: persistentExtensions)
        sharedStore.onCloseAllWindows = { [weak self] in try self?.closeAllForPrivacy() }
    }

    var active: BrowserWindowSession? {
        windows.first { $0.window.isKeyWindow } ?? lastActive ?? windows.last
    }

    func restore(show: Bool = true) {
        guard windows.isEmpty else { return }
        let file = root.appendingPathComponent("windows.json")
        let saved = (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode([String].self, from: $0) }
        let ids = saved?.filter { $0 == "main" || UUID(uuidString: $0) != nil } ?? []
        var seen: Set<String> = []
        for id in ids.isEmpty ? ["main"] : ids where seen.insert(id).inserted {
            _ = create(id: id, fresh: false, show: show, shellFirst: show && windows.isEmpty)
        }
    }

    @discardableResult
    func newWindow(show: Bool = true) -> BrowserWindowSession {
        let result = create(id: UUID().uuidString, fresh: true, show: show)
        save()
        if show { result.store.requestAddress() }
        return result
    }

    @discardableResult
    func newPrivateWindow(show: Bool = true) -> BrowserWindowSession {
        let result = create(id: UUID().uuidString, fresh: true, show: show, isPrivate: true)
        if show { result.store.requestAddress() }
        return result
    }

    private func create(id: String, fresh: Bool, show: Bool, isPrivate: Bool = false, address: String = "bend://start", shellFirst: Bool = false, popupView: FocusWebView? = nil) -> BrowserWindowSession {
        let store = id == "main" ? sharedStore : BrowserStore(
            sessionFile: root.appendingPathComponent("Windows/\(id).json"), sharedStore: sharedStore, isPrivate: isPrivate)
        if fresh {
            let tab = BrowserTab(title: "New tab", pages: [Page(address: address)])
            store.session.workspaces = [Workspace(name: "Tabs", tabs: [tab])]
            store.session.selectedTab = tab.id
            if let popupView { _ = store.controller(for: tab.pages[0], popupView: popupView) }
        }
        let previous = active?.window
        let context = BrowserWindowSession(id: id, store: store, shellFirst: shellFirst)
        context.window.shortcuts = shortcuts
        context.onFocus = { [weak self, weak context] in self?.lastActive = context }
        context.onClose = { [weak self, weak context] in
            guard let self, let context else { return }
            self.windows.removeAll { $0 === context }
            if self.lastActive === context { self.lastActive = self.windows.last }
            // Retain the final closed window for the next launch. Explicit quit
            // saves the whole open set before AppKit tears down any windows.
            if !self.terminating, self.windows.contains(where: { !$0.store.isPrivate }) {
                context.store.clearArchivedNavigation()
                self.save()
            }
        }
        if !isPrivate {
            store.onNewWindowDrop = { [weak self, weak store] tab, pane, point in
                guard let self, let store else { return false }
                return self.detach(tab: tab, pane: pane, from: store, at: point) != nil
            }
        }
        store.onNewLinkWindow = { [weak self] address in self?.openLinkInNewWindow(address, isPrivate: isPrivate) }
        store.onNewPopupWindow = { [weak self] configuration, address in
            guard let self else { return nil }
            let view = FocusWebView(frame: .zero, configuration: configuration)
            _ = create(id: UUID().uuidString, fresh: true, show: true, isPrivate: isPrivate, address: address, popupView: view)
            save()
            return view
        }
        if popupView != nil {
            let popupID = store.selectedTab.pages[0].id
            store.closeSolePopupWindow = { [weak context] id in
                guard id == popupID, let context,
                      context.store.session.workspaces.flatMap(\.tabs).flatMap(\.pages).map(\.id) == [id] else { return false }
                context.window.close()
                return true
            }
        }
        store.onSettingsRequested = { [weak self] section in self?.onSettings?(section) }
        store.onEmptiedByTransfer = { [weak self, weak context] destination in
            guard let self, let context, self.windows.count > 1,
                  self.windows.contains(where: { $0 === context }),
                  let target = self.windows.first(where: { $0.store === destination }) else { return }
            if context.window.isVisible { target.window.makeKeyAndOrderFront(nil) }
            context.window.close()
        }
        windows.append(context)
        lastActive = context
        if fresh, let previous {
            context.window.cascadeTopLeft(from: NSPoint(x: previous.frame.minX + 24, y: previous.frame.maxY - 24))
        }
        if show {
            context.window.makeKeyAndOrderFront(nil)
            if shellFirst {
                // Submit the restored chrome before synchronous WebKit setup blocks the main thread.
                context.window.displayIfNeeded()
                CATransaction.flush()
                context.finishLaunchShell()
            }
        }
        return context
    }

    func openLinkInNewWindow(_ address: String, isPrivate: Bool = false) {
        let context = create(id: UUID().uuidString, fresh: true, show: false, isPrivate: isPrivate, address: address)
        context.window.makeKeyAndOrderFront(nil)
        save()
    }

    // @lat: [[lat.md/architecture/pane-transfers#Dragging into a new window]]
    @discardableResult
    func detach(tab tabID: UUID, pane paneID: UUID?, from source: BrowserStore, at point: NSPoint) -> BrowserWindowSession? {
        guard !source.isPrivate, let original = windows.first(where: { $0.store === source }),
              let tab = source.session.workspaces.flatMap(\.tabs).first(where: { $0.id == tabID }),
              paneID == nil || tab.pages.contains(where: { $0.id == paneID }) else { return nil }
        let visible = NSScreen.screens.first { $0.frame.contains(point) }?.visibleFrame
            ?? original.window.screen?.visibleFrame ?? original.window.frame
        let size = NSSize(width: min(original.window.frame.width, visible.width),
                          height: min(original.window.frame.height, visible.height))
        let frame = NSRect(x: min(max(point.x - 160, visible.minX), visible.maxX - size.width),
                           y: min(max(point.y + 124 - size.height, visible.minY), visible.maxY - size.height),
                           width: size.width, height: size.height)
        let context = create(id: UUID().uuidString, fresh: true, show: false)
        context.window.setFrame(frame, display: false)
        guard source.transfer(tab: tabID, pane: paneID, to: context.store, at: .emptyWindow) else {
            context.window.close()
            return nil
        }
        context.window.makeKeyAndOrderFront(nil)
        save()
        return context
    }

    func save(includingNavigationHistory: Bool = false) {
        sharedStore.save(includingNavigationHistory: includingNavigationHistory)
        for context in windows where context.store !== sharedStore {
            context.store.save(includingNavigationHistory: includingNavigationHistory)
        }
        let restorable = windows.filter { !$0.store.isPrivate }
        guard !restorable.isEmpty else { return }
        do {
            try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
            try JSONEncoder().encode(restorable.map(\.id)).write(to: root.appendingPathComponent("windows.json"), options: .atomic)
        } catch { sharedStore.persistenceError = "Open windows could not be saved: \(error.localizedDescription)" }
    }

    // @lat: [[lat.md/architecture/privacy#Closing all browsing windows]]
    func closeAllForPrivacy() throws {
        let closing = windows
        for context in closing {
            context.existingAddressPanel?.dismiss(restoreFocus: false)
            context.store.clearOpenTabsForPrivacy()
            context.window.close()
        }
        // The retained root may belong to a window closed earlier. Clear its fallback
        // session too, otherwise an empty window manifest would restore those old tabs.
        sharedStore.clearOpenTabsForPrivacy()
        if let error = sharedStore.persistenceError { throw NSError(domain: "BendPrivacy", code: 1, userInfo: [NSLocalizedDescriptionKey: error]) }
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        try JSONEncoder().encode(["main"]).write(to: root.appendingPathComponent("windows.json"), options: .atomic)
    }

    func prepareToQuit() { terminating = true; sharedStore.downloads.shutdown(); save(includingNavigationHistory: true) }
}

@MainActor
final class BrowserWindowSession: NSObject, NSWindowDelegate {
    let id: String
    let store: BrowserStore
    let window: BrowseWindow
    private(set) var existingAddressPanel: AddressPanelController?
    var addressPanel: AddressPanelController {
        if let existingAddressPanel { return existingAddressPanel }
        let panel = AddressPanelController(store: store, parentWindow: window)
        panel.onRecentTabShortcut = { [weak window] event in
            window?.handlePinnedCloseKey(event) == true || window?.handleRecentTabKey(event) == true
        }
        existingAddressPanel = panel
        return panel
    }
    private(set) var tabSwitcher: TabSwitcherPanel?
    private var pendingSwitcher: Task<Void, Never>?
    var onFocus: (() -> Void)?
    var onClose: (() -> Void)?
    private var mountPages: (() -> Void)?

    init(id: String, store: BrowserStore, shellFirst: Bool = false) {
        self.id = id; self.store = store
        window = BrowseWindow(contentRect: NSRect(x: 0, y: 0, width: 1420, height: 880),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        super.init()
        window.browserStore = store
        window.title = AppProfile.current.name + (store.isPrivate ? " — Private Browsing" : "")
        window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true
        window.toolbarStyle = .unified
        // AppKit shares visibility between toolbars with the same identifier.
        // Fullscreen must hide only this window's toolbar, including for new windows.
        window.toolbar = NSToolbar(identifier: NSToolbar.Identifier("BrowseTitlebar-\(id)"))
        window.titlebarSeparatorStyle = .none
        window.isMovableByWindowBackground = true
        window.isOpaque = false; window.backgroundColor = .clear
        window.appearance = NSAppearance(named: .darkAqua)
        window.minSize = NSSize(width: 780, height: 500)
        window.delegate = self; window.isReleasedWhenClosed = false
        window.center()
        let frameName = AppProfile.current.frameName(id == "main" ? "BrowseMainWindow" : "BrowseWindow-\(id)")
        if !store.isPrivate {
            window.setFrameAutosaveName(frameName)
            window.setFrameUsingName(frameName)
        }
        if !shellFirst, #available(macOS 15.4, *) { store.extensions.attachWindow(window, store: store) }
        let content = NSHostingView(rootView: BrowserView(store: store, shellOnly: shellFirst).ignoresSafeArea())
        if shellFirst {
            mountPages = { content.rootView = BrowserView(store: store).ignoresSafeArea() }
        }
        if #available(macOS 26.0, *) { window.contentView = BrowserWindowGlass(store: store, content: content) }
        else { window.contentView = content }
        store.onAddressRequested = { [weak self] paneID in self?.addressPanel.show(for: paneID) }
        store.onTabCycleChanged = { [weak self] in self?.updateSwitcher() }
        let cycle: (Bool) -> Void = { [weak self] backward in self?.cycleRecentTabs(backward: backward) }
        window.onRecentTabShortcut = cycle
        InputDiagnostics.transition(.windowOpen, .created, window: window)
    }

    func finishLaunchShell() {
        guard let mountPages else { return }
        self.mountPages = nil
        if #available(macOS 15.4, *) {
            store.extensions.attachWindow(window, store: store)
            if window.isKeyWindow { store.extensions.focusWindow(window) }
        }
        mountPages()
        window.contentView?.layoutSubtreeIfNeeded()
    }
    /// Control-Tab: closes the location popup, since Control release is only observed by this window.
    func cycleRecentTabs(backward: Bool) {
        existingAddressPanel?.dismiss(restoreFocus: true)
        store.cycleRecentTabs(backward: backward)
    }

    private func updateSwitcher() {
        guard store.tabCycle != nil else {
            pendingSwitcher?.cancel(); pendingSwitcher = nil
            tabSwitcher?.dismiss()
            return
        }
        if let tabSwitcher, tabSwitcher.isVisible { tabSwitcher.update(); return }
        guard pendingSwitcher == nil else { return }
        pendingSwitcher = Task { @MainActor [weak self] in
            do { try await Task.sleep(for: .seconds(TabSwitcherPanel.presentationDelay)) } catch { return }
            guard let self, store.tabCycle != nil else { return }
            pendingSwitcher = nil
            let panel = tabSwitcher ?? TabSwitcherPanel(store: store, parentWindow: window)
            tabSwitcher = panel
            panel.present()
        }
    }

    func windowDidBecomeKey(_ notification: Notification) {
        onFocus?()
        if mountPages == nil, #available(macOS 15.4, *) { store.extensions.focusWindow(window) }
    }
    func windowDidResignKey(_ notification: Notification) {
        store.cancelTabCycle()
        if mountPages == nil, #available(macOS 15.4, *) { store.extensions.controller.didFocusWindow(nil) }
    }
    // @lat: [[lat.md/architecture/windows#Fullscreen chrome]]
    func window(_ window: NSWindow, willUseFullScreenPresentationOptions proposedOptions: NSApplication.PresentationOptions) -> NSApplication.PresentationOptions {
        proposedOptions.union(.autoHideToolbar)
    }
    func windowWillEnterFullScreen(_ notification: Notification) {
        existingAddressPanel?.dismiss(restoreFocus: false)
        // The empty unified toolbar is only for windowed traffic-light alignment.
        // Hide its row so fullscreen rollover uses AppKit's compact titlebar.
        window.toolbar?.isVisible = false
    }
    func windowDidEnterFullScreen(_ notification: Notification) {
        store.isFullScreen = true
    }
    func windowWillExitFullScreen(_ notification: Notification) {
        existingAddressPanel?.dismiss(restoreFocus: false)
    }
    func windowDidExitFullScreen(_ notification: Notification) {
        window.toolbar?.isVisible = true
        store.isFullScreen = false
    }
    func windowDidFailToEnterFullScreen(_ window: NSWindow) {
        window.toolbar?.isVisible = true
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        !store.session.workspaces.flatMap(\.tabs).contains { $0.isPinned }
    }

    func windowWillClose(_ notification: Notification) {
        existingAddressPanel?.dismiss(restoreFocus: false)
        store.cancelTabCycle()
        if #available(macOS 15.4, *) { store.extensions.detachWindow(window) }
        store.stopWindow()
        window.contentView = nil
        onClose?()
    }
}
