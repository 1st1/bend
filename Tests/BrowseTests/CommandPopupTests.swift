import AppKit
import BrowseCore
import SwiftUI
import Testing
@testable import Browse

// @lat: [[lat.md/tests/commands-tests#Command popup actions]]
@Test @MainActor func commandPopupActions() throws {
    _ = NSApplication.shared
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("BendCommands-\(UUID())")
    let owner = BrowserWindows(root: root, persistentExtensions: false)
    owner.restore(show: false)
    let context = try #require(owner.active)
    let store = context.store
    let delegate = AppDelegate(browserWindows: owner)
    let oldMenu = NSApp.mainMenu
    defer {
        NSApp.mainMenu = oldMenu
        owner.prepareToQuit()
        for window in owner.windows { window.window.close() }
        try? FileManager.default.removeItem(at: root)
    }
    let pages = [Page(address: "https://example.com"), Page(address: "bend://guide")]
    var original = BrowserTab(title: "Split", pages: pages)
    original.focusedPane = pages[0].id
    original.layout = .split(id: UUID(), axis: .vertical, fraction: 0.35,
        first: .pane(pages[0].id), second: .pane(pages[1].id), isAutomatic: false)
    store.session.workspaces = [Workspace(name: "Tabs", tabs: [original])]
    store.session.selectedTab = original.id
    func command(_ id: String) throws -> PopupCommand {
        try #require(delegate.popupCommands().first { $0.id == id })
    }
    let commands = delegate.popupCommands()
    for group in BrowserStore.SidebarCloseGroup.allCases {
        #expect(try !command(group.commandID).isEnabled)
    }
    #expect(!commands.first(where: { $0.id == "explainSelection" })!.isEnabled)
    #expect(!commands.first(where: { $0.id == "summarizeSelection" })!.isEnabled)
    let historyIndex = try #require(commands.firstIndex { $0.id == "history" })
    #expect(commands[historyIndex + 1].id == "chat-history")
    try command("favorite").perform()
    #expect(store.favorite(for: store.selectedTab) != nil)
    #expect(try command("favorite").title == "Remove Tab from Favorites")
    try command("pinPane").perform()
    #expect(!((try command("close")).isEnabled))
    #expect(try command("pinTab").title == "Unpin Tab")
    #expect(try !command("returnPinned").isEnabled)
    let pinnedController = store.controller(for: store.selectedTab.pages[0])
    pinnedController.navigate("bend://history")
    #expect(try command("returnPinned").isEnabled)
    try command("returnPinned").perform()
    #expect(pinnedController.address == pages[0].address)
    pinnedController.webView.stopLoading()
    try command("duplicate").perform()
    let copy = store.selectedTab
    #expect(copy.id != original.id && copy.pages.map(\.address) == pages.map(\.address))
    #expect(Set(copy.pages.map(\.id)).isDisjoint(with: pages.map(\.id)))
    #expect(!copy.isPinned && copy.pages.allSatisfy { $0.favoriteID == nil })
    #expect(copy.focusedPane == copy.pages[0].id)
    if case .split(_, let axis, let fraction, _, _, let automatic) = copy.layout {
        #expect(axis == .vertical && fraction == 0.35 && automatic == false)
    } else { Issue.record("Duplicate lost its split layout") }
    #expect(store.session.workspaces[0].tabs.map(\.id) == [original.id, copy.id])
    store.select(original.id)
    try command("favorite").perform()
    try command("pinTab").perform()
    #expect(store.favorite(for: store.selectedTab) == nil && !store.selectedTab.isPinned)

    context.window.setFrameOrigin(NSPoint(x: -10000, y: -10000))
    context.window.makeKeyAndOrderFront(nil)
    delegate.installMenus()
    #expect(try command("copyPageURL").shortcut == "⌥⌘C")
    let pasteboard = NSPasteboard.withUniqueName()
    defer { pasteboard.releaseGlobally() }
    delegate.writePageAddress(to: pasteboard)
    #expect(pasteboard.string(forType: .string) == pinnedController.address)
    store.focus(pages[1].id)
    delegate.writePageAddress(to: pasteboard)
    #expect(pasteboard.string(forType: .string) == pages[1].address)
    store.focus(pages[0].id)
    let console = try #require(NSApp.mainMenu?.item(withTitle: "Develop")?.submenu?.item(withTitle: "Show JavaScript Console"))
    #expect(console.keyEquivalent.isEmpty)
    #expect(try command("chat").shortcut == "⇧⌘C")
    #expect(try command("close").shortcut == "⇧⌘W")
    #expect(try command("sidebar").shortcut == "⇧⌘S")
    #expect(try command("settings").shortcut == "⌘,")
    #expect(try command("print").shortcut == "⌘P")
    #expect(try command("history").shortcut == "⌘Y")
    #expect(try command("devTools").shortcut == "⇧⌘I")
    #expect(try command("duplicate").shortcut == nil)

    let menu = try #require(NSApp.mainMenu?.items.first { $0.title == "View" }?.submenu)
    let chatItem = try #require(menu.items.first { $0.action == #selector(AppDelegate.toggleChat) })
    #expect(chatItem.keyEquivalent == "c" && chatItem.keyEquivalentModifierMask == [.command, .shift])
    #expect(delegate.validateMenuItem(chatItem) && chatItem.title == "Show Chat")
    #expect(NSApp.sendAction(chatItem.action!, to: chatItem.target, from: chatItem))
    let chat = try #require(store.chats[store.selectedTab.id])
    #expect(store.openChats.contains(store.selectedTab.id))
    #expect(delegate.validateMenuItem(chatItem) && chatItem.title == "Hide Chat")
    #expect(NSApp.sendAction(chatItem.action!, to: chatItem.target, from: chatItem))
    #expect(!store.openChats.contains(store.selectedTab.id))
    #expect(store.chats[store.selectedTab.id] === chat)
    let item = try #require(menu.items.first { $0.title == "Show Commands…" })
    #expect(item.keyEquivalent == "p" && item.keyEquivalentModifierMask == [.command, .shift])
    let summarize = try #require(delegate.popupCommands().first { $0.id == "summarize" })
    #expect(summarize.title == "Summarize Page" && summarize.shortcut == nil)
    #expect(NSApp.sendAction(item.action!, to: item.target, from: item))
    let panel = try #require(context.window.childWindows?.first { context.addressPanel.owns($0) })
    func descendants<T: NSView>(_ type: T.Type, _ view: NSView) -> [T] {
        (view as? T).map { [$0] } ?? view.subviews.flatMap { descendants(type, $0) }
    }
    let content = try #require(panel.contentView)
    let input = try #require(descendants(NSTextField.self, content).first { $0.isEditable })
    let table = try #require(descendants(NSTableView.self, content).first)
    let expandedHeight = panel.frame.height
    let screen = try #require(context.window.screen ?? NSScreen.main)
    #expect(expandedHeight <= screen.visibleFrame.height / 2)
    #expect(table.numberOfRows == commands.count && input.stringValue.isEmpty)
    let hovered = try #require(commands.indices.first { $0 != table.selectedRow && commands[$0].isEnabled })
    table.scrollRowToVisible(hovered)
    let rect = table.rect(ofRow: hovered)
    let point = table.convert(NSPoint(x: rect.midX, y: rect.midY), to: nil)
    let move = try #require(NSEvent.mouseEvent(with: .mouseMoved, location: point, modifierFlags: [],
        timestamp: 0, windowNumber: panel.windowNumber, context: nil, eventNumber: 0, clickCount: 0, pressure: 0))
    table.mouseMoved(with: move)
    #expect(table.selectedRow == hovered && input.stringValue.isEmpty && panel.isVisible)
    input.stringValue = "sidebar"
    context.addressPanel.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification, object: input))
    #expect(table.numberOfRows == 1)
    #expect(panel.frame.height < expandedHeight)
    let shortcutRow = try #require(table.view(atColumn: 0, row: 0, makeIfNecessary: true))
    #expect(descendants(NSTextField.self, shortcutRow).contains { $0.stringValue == "⇧⌘S" })

    let editor = try #require(input.currentEditor() as? NSTextView)
    #expect(context.addressPanel.control(input, textView: editor, doCommandBy: #selector(NSResponder.moveDown(_:))))
    #expect(input.stringValue == "sidebar")
    let visible = store.sidebarVisible
    #expect(input.sendAction(input.action!, to: input.target))
    #expect(store.sidebarVisible != visible && !panel.isVisible)
    delegate.showCommands()
    input.stringValue = "no-such-action"
    context.addressPanel.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification, object: input))
    #expect(table.numberOfRows == 0)
    #expect(input.sendAction(input.action!, to: input.target))
    #expect(panel.isVisible)
    // A stale popup cannot act on a newly selected tab.
    input.stringValue = "close"
    context.addressPanel.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification, object: input))
    store.select(copy.id)
    #expect(input.sendAction(input.action!, to: input.target))
    #expect(store.session.workspaces[0].tabs.count == 2)
    context.addressPanel.dismiss(restoreFocus: false)
    store.newTab()
    let blankID = store.selectedTab.id
    delegate.showCommands()
    #expect(!context.addressPanel.cancelInitialEntryIfPresented())
    #expect(context.addressPanel.control(input, textView: editor, doCommandBy: #selector(NSResponder.cancelOperation(_:))))
    #expect(!panel.isVisible && store.selectedTab.id == blankID)
}

// @lat: [[lat.md/tests/commands-tests#Automatic command shortcuts]]
@Test @MainActor func automaticCommandShortcuts() throws {
    _ = NSApplication.shared
    let oldMenu = NSApp.mainMenu
    defer { NSApp.mainMenu = oldMenu }
    let menu = NSMenu()
    let submenu = NSMenu()
    let parent = NSMenuItem(); parent.submenu = submenu; menu.addItem(parent)
    let selector = NSSelectorFromString("futureCommand:")
    let item = submenu.addItem(withTitle: "Future command", action: selector, keyEquivalent: "k")
    item.keyEquivalentModifierMask = [.control, .option, .command]
    NSApp.mainMenu = menu
    let command = PopupCommand(id: "future", title: "Future command", detail: "", icon: "star", menuAction: selector) {}
    #expect(command.shortcut == "⌃⌥⌘K")
    item.keyEquivalent = "\r"; item.keyEquivalentModifierMask = [.command, .shift]
    #expect(command.shortcut == "⇧⌘↩") // A binding change requires no palette edit.
    item.keyEquivalent = ""
    #expect(command.shortcut == nil)
    item.keyEquivalent = "q"; item.tag = 1
    #expect(command.shortcut == nil)
    let tagged = PopupCommand(id: "tagged", title: "Tagged command", detail: "", icon: "star", menuAction: selector, menuTag: 1) {}
    #expect(tagged.shortcut == "⇧⌘Q")
    item.isHidden = true
    #expect(tagged.shortcut == nil)
    #expect(MenuShortcut.label(key: "\u{f704}", modifiers: []) == "F1")
}

// @lat: [[lat.md/tests/commands-tests#Selection commands]]
@Test @MainActor func selectionCommands() async throws {
    _ = NSApplication.shared
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("SelectionCommands-\(UUID())")
    let owner = BrowserWindows(root: root, persistentExtensions: false)
    owner.restore(show: false)
    let context = try #require(owner.active)
    let store = context.store
    let delegate = AppDelegate(browserWindows: owner)
    defer {
        owner.prepareToQuit()
        for window in owner.windows { window.window.close() }
        try? FileManager.default.removeItem(at: root)
    }
    store.newTab(address: "https://example.com/selection")
    let page = try #require(store.selectedTab.pages.first)
    let controller = store.controller(for: page)
    controller.webView.loadHTMLString("<p id='text'>Explain this fact.</p>", baseURL: URL(string: page.address))
    for _ in 0..<300 {
        if controller.webView.url != nil && !controller.webView.isLoading { break }
        try await Task.sleep(for: .milliseconds(10))
    }
    func entries() -> [PopupCommand] {
        delegate.popupCommands().filter { ["explainSelection", "summarizeSelection"].contains($0.id) }
    }
    #expect(entries().count == 2 && entries().allSatisfy { !$0.isEnabled })
    _ = try await controller.webView.evaluateJavaScript("var r=document.createRange();r.selectNodeContents(document.getElementById('text'));getSelection().removeAllRanges();getSelection().addRange(r)")
    delegate.showCommands()
    for _ in 0..<100 where !entries().allSatisfy({ $0.isEnabled }) { try await Task.sleep(for: .milliseconds(10)) }
    #expect(entries().allSatisfy { $0.isEnabled })
    context.addressPanel.dismiss(restoreFocus: true)
    _ = try await controller.webView.evaluateJavaScript("getSelection().removeAllRanges()")
    delegate.showCommands()
    for _ in 0..<10 { try await Task.sleep(for: .milliseconds(10)) }
    #expect(entries().allSatisfy { !$0.isEnabled })
}

// @lat: [[lat.md/tests/commands-tests#Shortcut editing]]
@Test @MainActor func shortcutEditing() throws {
    _ = NSApplication.shared
    let suite = "ShortcutEditing-\(UUID())"
    let defaults = try #require(UserDefaults(suiteName: suite))
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
    let windows = BrowserWindows(root: root, persistentExtensions: false)
    windows.restore(show: false)
    let menu = NSApp.mainMenu
    defer {
        NSApp.mainMenu = menu
        windows.prepareToQuit()
        for session in windows.windows { session.window.close() }
        defaults.removePersistentDomain(forName: suite)
        try? FileManager.default.removeItem(at: root)
    }
    let shortcuts = CommandShortcuts(defaults: defaults)
    let delegate = AppDelegate(browserWindows: windows, shortcuts: shortcuts, focusedWindow: { nil })
    delegate.installMenus()
    let command = try #require(delegate.popupCommands().first { $0.id == "duplicate" })
    for (id, key) in [("back", "["), ("forward", "]"), ("reload", "r")] {
        let navigation = try #require(delegate.popupCommands().first { $0.id == id })
        #expect(navigation.shortcut == "⌘" + key.uppercased())
        #expect(shortcuts.update(id, to: CommandBinding("k", [.command, .control])) == nil)
        #expect(navigation.shortcut == "⌃⌘K")
        #expect(shortcuts.update(id, to: nil) == nil)
        #expect(navigation.shortcut == "⌘" + key.uppercased())
    }
    let context = try #require(windows.active)
    context.window.setFrameOrigin(NSPoint(x: -10000, y: -10000))
    context.window.makeKeyAndOrderFront(nil)
    #expect(!delegate.shortcutCommands().contains { $0.id == "changelog" })
    let palette = try #require(delegate.shortcutCommands().first { $0.id == "showCommands" })
    #expect(palette.shortcut == "⇧⌘P")
    #expect(shortcuts.update(palette.id, to: CommandBinding("l", .command))?.contains("Open Location") == true)
    #expect(shortcuts.update(palette.id, to: CommandBinding("p", [.control, .command])) == nil)
    let paletteKey = try #require(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [.control, .command],
        timestamp: 0, windowNumber: 0, context: nil, characters: "p", charactersIgnoringModifiers: "p", isARepeat: false, keyCode: 35))
    #expect(try #require(NSApp.mainMenu).performKeyEquivalent(with: paletteKey))
    #expect(context.window.childWindows?.contains { context.addressPanel.owns($0) && $0.isVisible } == true)
    context.addressPanel.dismiss(restoreFocus: false)
    #expect(shortcuts.update(palette.id, to: nil) == nil)
    #expect(palette.shortcut == "⇧⌘P")
    let id = command.id
    let chord = CommandBinding("u", [.control, .command])
    #expect(shortcuts.update(id, to: CommandBinding("c", [.option, .command]))?.contains("Copy Page URL") == true)
    #expect(shortcuts.conflicts.contains { $0.source == id && $0.owner == "copyPageURL" })
    #expect(shortcuts.update("copyPageURL", to: CommandBinding("w", [.shift, .command])) != nil)
    #expect(shortcuts.conflicts.map(\.source) == ["copyPageURL"])
    #expect(shortcuts.conflicts.first?.owner == "close")
    #expect(shortcuts.update(id, to: CommandBinding("=", .command))?.contains("Zoom In") == true)
    #expect(command.shortcut == nil)
    #expect(shortcuts.update(id, to: chord) == nil)
    #expect(shortcuts.conflicts.isEmpty)
    let tabMenu = NSHostingMenu(rootView: SidebarTabMenu(store: context.store, tab: context.store.selectedTab, shortcuts: shortcuts))
    tabMenu.update()
    #expect(try CommandBinding(#require(tabMenu.item(withTitle: "Duplicate tab"))) == chord)
    #expect(try CommandBinding(#require(tabMenu.item(withTitle: "New tab"))) == CommandBinding("t", .command))
    #expect(try CommandBinding(#require(tabMenu.item(withTitle: "Close tab"))) == CommandBinding("w", [.shift, .command]))
    #expect(try #require(tabMenu.item(withTitle: "Pin tab")).keyEquivalent.isEmpty)
    #expect(command.shortcut == "⌃⌘U")
    #expect(ShortcutsSettingsView.matches(ShortcutEntry(command), shortcut: command.shortcut, query: "Cmd+Ctrl+U"))
    #expect(!ShortcutsSettingsView.matches(ShortcutEntry(command), shortcut: command.shortcut, query: "Cmd+Ctrl+C"))
    #expect(ShortcutsSettingsView.matches(ShortcutEntry(command), shortcut: command.shortcut, query: "duplicate"))
    #expect(!ShortcutsSettingsView.matches(ShortcutEntry(command), shortcut: command.shortcut, query: "History"))
    let owner = windows.sharedStore.selectedTab.id
    let key = try #require(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [.control, .command],
        timestamp: 0, windowNumber: 0, context: nil, characters: "u", charactersIgnoringModifiers: "u", isARepeat: false, keyCode: 32))
    #expect(try #require(NSApp.mainMenu).performKeyEquivalent(with: key))
    #expect(windows.sharedStore.selectedTab.id != owner)
    let above = BrowserStore.SidebarCloseGroup.above
    let closeAbove = try #require(delegate.popupCommands().first { $0.id == above.commandID })
    #expect(closeAbove.isEnabled && closeAbove.shortcut == nil)
    #expect(shortcuts.update(above.commandID, to: CommandBinding("k", [.control, .command])) == nil)
    let closeMenu = NSHostingMenu(rootView: SidebarTabMenu(store: context.store, tab: context.store.selectedTab, shortcuts: shortcuts))
    closeMenu.update()
    #expect(try CommandBinding(#require(closeMenu.item(withTitle: above.rawValue))) == CommandBinding("k", [.control, .command]))
    let closeKey = try #require(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [.control, .command],
        timestamp: 0, windowNumber: 0, context: nil, characters: "k", charactersIgnoringModifiers: "k", isARepeat: false, keyCode: 40))
    #expect(try #require(NSApp.mainMenu).performKeyEquivalent(with: closeKey))
    #expect(!context.store.sidebarTabs.contains { $0.id == owner })
    #expect(shortcuts.update(above.commandID, to: nil) == nil)
    let reopened = CommandShortcuts(defaults: defaults)
    let next = AppDelegate(browserWindows: windows, shortcuts: reopened)
    next.installMenus()
    #expect(command.shortcut == "⌃⌘U")
    #expect(reopened.update(id, to: nil) == nil)
    #expect(command.shortcut == nil)
    let copy = try #require(next.popupCommands().first { $0.id == "copyPageURL" })
    #expect(reopened.update(copy.id, to: CommandBinding("", [])) == nil)
    #expect(copy.shortcut == nil)
    #expect(reopened.update(copy.id, to: nil) == nil)
    #expect(copy.shortcut == "⌥⌘C")
    #expect(CommandShortcuts(defaults: defaults).overrides.isEmpty)
}
