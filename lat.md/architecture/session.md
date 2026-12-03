# Session lifecycle

Mounted tab ownership, saved sessions, and reopening closed layouts.

See [[lat.md/tests/session-tests|Test coverage]].

## Reopening closed panes and tabs

[BrowserStore.swift](../../Sources/Browse/BrowserStore.swift) keeps the last fifty pane or tab closures in one in-memory stack. Command-Shift-T reopens the most recent item and selects its original tab and workspace.

[BrowseApp.swift](../../Sources/Browse/BrowseApp.swift) exposes Reopen Closed Pane or Tab in the File menu, disabled when the stack is empty. Closing the final pane records one whole-tab closure; extension-requested pane closures use the same history. Reopening clears zoom and the location popup. Closing releases the WebViews. For each closed pane with navigation history, Bend retains its WebKit interaction state in the same stack, including state from a sleeping pane. Reopening restores the current item and its Back and Forward entries on a new WebView. Panes without restorable state load their saved URL. Closed-item history is discarded on restart; reopened layouts are saved normally.

[Session.swift](../../Sources/BrowseCore/Session.swift) restores the original split tree when the remaining layout is unchanged. Otherwise it inserts the closed pane beside the nearest surviving sibling, retaining subsequent splits, divider changes, and surviving page URLs. If no sibling remains, the pane opens beside the focused pane. Whole tabs return at their saved index. An unused blank tab created automatically after closing a workspace's last tab is removed on reopen; a replacement that has been navigated, split, or pinned is retained.

## Mounted tab views

[MountedTabContent.swift](../../Sources/Browse/MountedTabContent.swift) retains a native hosting view for each visited tab, hiding inactive containers instead of rebuilding the pane canvas on selection.

Unvisited tabs stay lazy. Inactive content remains natively hidden while its pane and WebKit parent views stay attached, until [[pane-sleep#Automatic pane sleeping]] safely releases an eligible pane. The tab hosting view explicitly returns no hit when it or an ancestor is hidden, before entering SwiftUI hit testing: a hidden SwiftUI root can otherwise claim events intended for the visible page. Hidden containers retain their last viewport; selection applies the current size. Closed tabs release their containers, and closed panes are removed from retained trees. Focus moves out of a hidden canvas without taking focus from unrelated controls.

Tab switches apply chat visibility and the resulting canvas width immediately, without resize animation. Chat visibility changes within the selected tab still animate opening and closing unless Reduce Motion is enabled.

Tab and pane hosting views disable inherited safe-area regions: the window shell supplies their margins, so the unified titlebar must not insert extra space above nested content.

[BrowserView.swift](../../Sources/Browse/BrowserView.swift) renders each retained canvas from its own tab model. Pane focus and window controls belong to that tab, and another tab's zoom cannot replace its layout. A cross-tab pane transfer reattaches the existing web view to the destination host without navigating or replacing its controller. Retention avoids reparenting and zero-sized WebKit layout during ordinary tab switches; it does not prevent WebKit process termination or pages' own background behavior. [[lat.md/tests/session-tests#Mounted tab switching]] verifies native parent identity and document state.

Session restoration creates controllers lazily on selection. Opening a new tab in the background starts its controller immediately and defers mounting its canvas until selection. The [[lat.md/tests/session-tests#Tab performance baselines]] track native work as visited tabs accumulate.

### Sidebar hover previews

Hovering a sidebar tab for one second opens a nonactivating card beside its row. Moving across tabs then previews them immediately. The card fits the current viewport and pane layout without selecting the tab or waking its WebViews.

[TabPreviews.swift](../../Sources/Browse/TabPreviews.swift) captures bounded page images after visible visits and as the outgoing canvas is hidden. Sleeping panes reuse their sleep snapshot. The card fits each cached image to its current pane and draws built-in pages from their native views. Uncaptured web pages show a placeholder.

Regular windows store preview files beside their session, keyed by pane ID and checked against the page address. Removing a pane invalidates pending captures and deletes its file. Restore prunes orphan files; clearing browsing windows clears their preview archives. Private windows use memory only.

## Recent tab switching

Next Recent Tab and Previous Recent Tab default to Control-Tab and Control-Shift-Tab. Settings → Shortcuts can rebind or clear either command. Choosing a command from the View menu switches immediately.

[[Sources/Browse/BrowserStore.swift#BrowserStore#cycleRecentTabs]] snapshots the recent order on the first press and moves a highlight without selecting tabs, so held Control reaches older tabs; Shift reverses and both directions wrap. Tabs never selected follow in sidebar order. [[Sources/Browse/BrowseWindow.swift#BrowseWindow#performKeyEquivalent]] takes Control-Tab before the window's views, because focused web content otherwise claims key equivalents for the page. The location popup's panel does the same, so the shortcut works while it has focus. Both call [[Sources/Browse/BrowserWindows.swift#BrowserWindowSession#cycleRecentTabs]], which closes the location popup and starts or advances the cycle.

[[Sources/Browse/BrowseWindow.swift#BrowseWindow#sendEvent]] calls [[Sources/Browse/BrowserStore.swift#BrowserStore#endTabCycle]] when Control is released, selecting the highlighted tab and making it most recent. Escape cancels without switching. Losing key status also cancels, because Control release is only observed by the key browser window; starting a cycle dismisses the location popup for the same reason. Closing a tab mid-cycle removes it while keeping the highlight on its tab when possible. The order is per window and in memory only.

### Tab switcher popup

[[Sources/Browse/TabSwitcherPanel.swift#TabSwitcherPanel]] lists the cycle's tabs in the shared [[Sources/Browse/PopupList.swift#PopupGlassShell]] and [[Sources/Browse/PopupList.swift#PopupResultCell]] rows used by the location popup, highlighting the current target, with each tab's title, focused pane address, and pane count.

The window creates the panel only after the first held cycle passes [[Sources/Browse/TabSwitcherPanel.swift#TabSwitcherPanel#presentationDelay|the presentation delay]]. Quick taps allocate no popup. Each presentation reloads current tab details. Clicking a row commits it; up to ten rows are visible before scrolling.

To feel connected to the location popup, it shares its placement through [[Sources/Browse/PopupList.swift#PopupLayout]]: centered on the selected tab's focused pane, top edge one-fifth down it, same width.

The panel never becomes key, leaving Control release and Escape with the browser window.

## Session restoration

[BrowserStore.swift](../../Sources/Browse/BrowserStore.swift) debounces atomic JSON saves to the app’s Application Support directory and saves on normal termination. [Session.swift](../../Sources/BrowseCore/Session.swift) checks restored tab, focus, and pane identity consistency before accepting state.

[BrowserWindows.swift](../../Sources/Browse/BrowserWindows.swift) saves the open regular-window IDs in `windows.json`. The legacy primary layout and shared preferences remain in `session.json`; additional windows save separate `Windows/<UUID>.json` sessions. With no window manifest, startup restores the legacy window. Normal quit saves the whole open set before native teardown. Closing one of several windows removes it from the manifest; closing the final window retains it for the next launch. [[lat.md/tests/windows-tests#Browser window restoration]] covers both paths.

Per-window sessions also retain active AI conversation IDs and chat panel visibility; [[lat.md/architecture/ai#Saved chat history]] stores the corresponding messages and pane snapshots.

Persistence retains the workspace envelope for compatibility, plus selected tab, URLs, focused panes, and split trees. On load, [BrowserStore.swift](../../Sources/Browse/BrowserStore.swift) combines legacy workspaces into one in their existing tab order, preserving tab and pane identities, layouts, URLs, and selection. New sessions start with one workspace; group names are not displayed. Invalid session files fall back to the initial workspace. Save failures appear in the sidebar.

## Navigation history across launches

On normal quit or final window close, regular windows save the current WebKit navigation list for each open pane that has history. A restored pane can go both Back and Forward from its saved position.

[[Sources/Browse/PaneNavigationArchive.swift#PaneNavigationArchive]] stores WebKit’s opaque data, the associated URL and any link-close marker in a separate file per pane beside the window session. Sleeping panes supply their captured state. Unopened panes keep their files until needed. [[Sources/Browse/BrowserStore.swift#BrowserStore#controller]] reads a pane’s file on demand and falls back to its saved URL if the state is missing, unreadable or belongs to a different address.

Private windows keep navigation state in memory. Closing a pane removes its disk record, and clearing open tabs for privacy removes the window’s archive. The recently closed stack stays local to the current run. [[lat.md/tests/session-tests#Navigation history across launches]] exercises an actual process restart.
