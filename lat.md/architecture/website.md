# Interactive Bend website

The [website](../../website/README.md) presents Bend through an editable React workspace. Each tour chapter seeds the same [[website/src/bend/workspace.ts#reducer|state machine]], so subsequent interactions are independent of the tour script.

Tabs own split trees and conversations; panes own navigation stacks. Local publications provide deterministic content for address lookup, tab-scoped sample replies, and video playback.

[[website/src/bend/Pages.tsx#PageContent]] loads live HTTP(S) sites in sandboxed iframes and offers a direct link when a site refuses framing. The demonstrations act on sample tabs inside the current window without moving it or taking over browser shortcuts.

## Ownership boundaries

[[website/src/playground/Playground.tsx#Playground]] composes the editable workspace with the desktop and its demonstrations. [layers.mjs](../../website/scripts/layers.mjs) checks dependency direction at build time and inventories source size by owner.

[[website/src/macos/MacWindow.tsx#MacWindow]] handles focus and movement; the app defines which regions are draggable. [[website/src/macos/ContextMenu.tsx#ContextMenu]] renders menu entries; [[website/src/bend/Menus.tsx#TabMenu]] defines tab actions. Neither primitive depends on the workspace model.

[[website/src/macos/SDKMenu.tsx#SDKMenu]] uses Vercel UI SDK for positioning, focus, submenus and dismissal. The SDK also drives palette dialogs and playground tabs, toggles and popovers. The playground stays key; [[website/src/macos/windowServer.ts#WindowServer#activate]] sets desktop key appearance and command routing together, independently of DOM focus.

[[website/src/showcase/playback.ts#usePlayback]] owns timing and interruption. The playground scripts drive [[website/src/showcase/Cursor.tsx#animateCursor]] and [[website/src/showcase/Keycast.tsx#Keycast]] while invoking the same Bend actions and drop placement code used by direct interaction. The app never imports a demo.

## Sidebar tab dragging

[[website/src/bend/tabTracking.ts#useTabTracking]] tracks the grabbed row independently of the native HTML drag ghost. It previews [[lat.md/architecture/sidebar#Sidebar tab reordering|native reorder and join placements]] before committing changes to the workspace.

The lifted row retains the grab offset and neighboring rows slide into preview slots. Hovering a join target reveals its panes and previews a right-side join. A direct drag from a background tab into the visible page targets that page instead. Its blue rectangle follows the chosen pane edge until release or cancellation.

[[website/src/bend/generated/sidebar-drag.ts#tabPlacement]] clips rows before calculating join zones; displaced frames govern joins and stationary midpoints govern reorder. [[website/src/bend/generated/sidebar-drag.ts#acceptsHover]] revalidates the drag, target and selection when a delayed preview or return fires. Both functions are generated from the policy used by AppKit.

In desktop mode the guest captures the pointer while [[website/src/bend/dragPreview.ts#dragLayer]] paints tab and pane miniatures beyond the iframe. [[website/src/bend/sessionHost.ts#partitionWindow]] stages source and destination using generated Swift session operations. [[website/src/macos/windowServer.ts#WindowServer#persistTransfer]] writes both snapshots and the window list before acknowledging the drop so a reload restores the new owners.

Pane Back and Forward entries move with their pane. Browsing history belongs to the desktop: [[website/src/bend/desktopHistory.ts#parentHistory]] binds each regular guest to the same owner using the generated Swift inheritance rule. [[website/src/bend/desktopHistory.ts#DesktopHistory#apply]] publishes edits to all windows and persists the shared history separately from layout snapshots.

The DOM supplies viewport dimensions to [[website/src/bend/generated/preview-geometry.ts#sidebarOverflow]] and [[website/src/bend/generated/preview-geometry.ts#dragSize]]. Hover previews and detached cards scale the source canvas rather than assuming a fixed thumbnail aspect ratio.

Tabs, panes, favorites, dividers and window nudges share [[website/src/macos/drag.ts#followPointer|one pointer tracker]]. It coalesces moves per frame, delivers the release position before committing, and cancels on Escape or lost capture. Each gesture owns its preview and drop rules.

Browser chrome is non-selectable. [[website/src/macos/drag.ts#useResizeDrag]] temporarily suppresses selection inside page content too. Playground controls accept keyboard focus without drawing focus outlines.

[[website/src/bend/paneTracking.ts#trackPane]] previews a pane as a centered sidebar row, uses [[website/src/bend/generated/sidebar-drag.ts#panePlacement]] to hold open an insertion gap until exit, and revalidates delayed tab previews with [[website/src/bend/generated/sidebar-drag.ts#acceptsPaneHover]]. [[website/src/bend/PaneOverflow.tsx#PaneOverflow]] groups clipped panes and exposes the same separate-tabs recovery as [[lat.md/architecture/pane-layout#Layouts that do not fit]].

## Glass rendering

[chrome.css](../../website/src/macos/chrome.css) defines the window glass; [browser.css](../../website/src/bend/browser.css) treats the live content beneath pane headers. Opaque chrome and reduced transparency use solid materials. [glass.spec.mjs](../../website/tests/compat/glass.spec.mjs) exercises the treatment across browsers.

[[website/src/bend/GlassLab.tsx#GlassLab]] edits a local draft of the default [[website/src/bend/titlebarGlass.ts#defaults|titlebar material]]. [The draft stylesheet](../../website/src/bend/glass-lab.css) stacks strong and light backdrop filters across the entire titlebar with independent opacity, then paints tint and bevel gradients below the controls. The sidebar can export the settings for reproduction.

[[website/src/bend/TabHandleLab.tsx#TabHandleLab]] previews highlights, shadows, and glow symmetrically across each axis on the selected sidebar tab with a pinned preview that stays visible while sliders have focus. Draft settings persist locally and can be copied as JSON; closing the editor restores the [[website/src/bend/tabHandleMaterial.ts#defaultHandleShadow|default tab border]].

[[website/src/macos/WindowFrame.tsx#WindowFrame]] paints the dark keyline and inner highlight on the same curve as the window clip. The desktop casts a shadow from the transparent guest instead of clipping that curve again. Pane radii subtract the native inset. [The contour comparison](../../website/tests/swift-compat/chrome-contours.mjs) checks window and pane edges against Golden Gate captures.

[[website/src/macos/ContextMenu.tsx#ContextMenu]] draws menu material separately from labels, keyboard shortcuts and permission submenus. [sidebar-chrome.spec.mjs](../../website/tests/swift-compat/sidebar-chrome.spec.mjs) compares backing transmission, the lifted favorite tile and the filled pin against Golden Gate captures.

## Workspace motion

[[website/src/bend/Motion.tsx#SlidingPanel]] keeps closing panels mounted until their slide finishes. [[website/src/bend/Motion.tsx#PaneMotion]] interpolates pane frames and masks inserted panes only for structural tree edits.

Tab switches and divider resizes do not animate pane layout. [motion.spec.mjs](../../website/tests/motion.spec.mjs) checks in-flight geometry, retained exits, and immediate layout with Reduce Motion.

[[website/src/playground/Cinema.tsx#Cinema]] frames a real workspace with a CSS perspective camera. Its shots use normal split actions and interruptible playback. [[website/src/bend/Motion.tsx#paneFrame]] measures unprojected layout so zoom changes neither overflow decisions nor split animation endpoints.

## Shared pane geometry

[[website/src/bend/SplitTree.tsx#SplitTree]] measures its viewport and renders the frames from [[website/src/bend/generated/pane-layout.ts#paneGeometry]]. Automatic splits share space equally along their axis; dragging freezes the measured fractions, and Escape discards the preview.

[swift-layout.mjs](../../website/scripts/swift-layout.mjs) translates selected placement and resize declarations from BrowseCore, mapping split payloads onto web tree fields. [check-pane-size.mjs](../../website/scripts/check-pane-size.mjs) compares generated geometry and edits with [compiled Swift samples](../../Tests/BrowseCoreTests/WebsiteMinimumSizeTests.swift); the web build consumes the checked-in output.

Tab and pane drags use [[website/src/bend/generated/pane-ops.ts#edgeAt]] to choose a destination and [[website/src/bend/generated/pane-ops.ts#previewRect]] to paint it. [[website/src/bend/workspace.ts#reducer]] applies generated tree edits, retaining the page record and its ID-keyed navigation history while supplying the new split identity.

[[website/src/bend/PaneOverflow.tsx#PaneOverflow]] passes measured frames to [[website/src/bend/generated/pane-ops.ts#overflowPlacement]] for clipping and grouping. It owns the mobile single-pane exception and offscreen recovery button. [The comparison](../../website/scripts/check-layout-ops.mjs) verifies drop, overflow and edit results against compiled BrowseCore.

[[website/src/bend/generated/application.ts#movePane]] enforces the selected-tab and zoom guards for canvas drops. Sidebar drops use [[website/src/bend/generated/application.ts#movePaneToTab]]; overflow recovery uses [[website/src/bend/generated/application.ts#separatePanes]] to select the first successful destination.

Moving a pane out of a tab uses [[website/src/bend/generated/application.ts#removePaneForTransfer]]: the original focus stays if its pane survives. [The session comparison](../../website/scripts/check-layout-ops.mjs) checks tab order, selection, focus, and pane identity after each transfer, detach, or join in a single workspace.

## Shared actions and address matching

[The generated action catalog](../../website/src/bend/generated/actions.json) supplies tab menus, palette commands, permission choices, and built-in destinations. [[website/src/bend/generated/sidebar-policy.ts#commandEnabled]] applies native availability predicates to browser state; commands also require a web handler.

[[website/src/bend/generated/application.ts#closeTabs]] selects the surviving anchor and closes eligible targets in native order. [[website/src/bend/generated/sidebar-policy.ts#recentRow]] supplies recent-tab titles, pane counts and favorite labels.

[[website/src/bend/Menus.tsx#SiteMenu]] reads connection and clear-data confirmation labels from the same catalog so edits to the native permissions menu reach the web demo.

The split demos and Start Page read the same [exported shortcut bindings](../../website/src/bend/generated/shortcuts.json). [[website/src/playground/KeyboardDemos.tsx#KeyboardDemos]] displays the keys while invoking the real playground action.

[The native exporter](../../Tests/BrowseTests/WebsiteReferenceTests.swift) evaluates the actual menu entries and popup commands in representative states. [[website/src/bend/Menus.tsx#tabActions]] binds the row’s target, including when the row is not the active tab.

[[website/src/bend/searchMatch.ts#addressScore]] uses the scoring loop generated from [FuzzyMatch.swift](../../Sources/BrowseCore/FuzzyMatch.swift). The browser adapter segments display text and maps matched positions back to highlighted spans. [The comparison](../../website/scripts/check-search.mjs) checks both scores and positions against compiled Swift.

[[website/src/bend/address.ts#addressModel]] assembles history, direct-action and native-page rows using [generated address rules](../../website/src/bend/generated/address-policy.ts). [[website/src/bend/address.ts#classify]] applies the native delegated-domain and loopback rules to browser-parsed URLs. History uses the demo’s visits rather than the app’s persistent ranking data.

[[website/src/bend/history.ts#recordVisit]] and [[website/src/bend/history.ts#recordChoice]] store timestamped session activity; sample documents have no invented visits. [[website/src/bend/address.ts#rankedHits]] uses [[website/src/bend/generated/history-match.ts#historyMatcher]] for eligibility and match tiers. [[website/src/bend/generated/history-match.ts#componentScore]] runs the Swift path-scoring loop before usage and recency break ties. The fixed-clock comparison checks which destination wins after revisits, selections and aging.

[The address comparison](../../website/scripts/check-address.mjs) exercises the same queries and visits in both implementations, including default Enter and deletion-suppressed completion. [[website/src/bend/generated/interaction-policy.ts#commandArrow]] skips disabled rows and stops at the list ends; [[website/src/bend/generated/interaction-policy.ts#addressArrow]] can return to the typed query.

## Reflected SwiftUI views

[[website/src/bend/generated/StartPage.tsx#StartPage]] renders the native Start Page body as React. Its stacks, loops, toggle, hover state and accessibility labels come from [BrowserView.swift](../../Sources/Browse/BrowserView.swift).

[The SwiftUI compiler](../../website/scripts/swiftui.mjs) lowers a selected parse tree to checked-in TSX. [[website/src/macos/swiftui.tsx#GeometryReader]] supplies browser measurements and [[website/src/macos/swiftui.tsx#useSwiftAnimation]] adapts animation transactions to DOM elements. Unsupported constructs fail generation.

[The mutation check](../../website/scripts/check-swiftui.mjs) renders a changed Swift view without editing React. [The native geometry comparison](../../website/scripts/compare-swiftui.mjs) measures the collapsed and expanded row and button frames in both a SwiftUI host and Chromium.

[[website/src/bend/generated/BrowserChrome.tsx#BrowserShell]] arranges the sidebar, canvas and chat slots in native stack order. [[website/src/bend/generated/BrowserChrome.tsx#PaneTools]] reflects pane toolbar controls, conditions and action sequences. The surrounding window supplies the workspace state and retains panels during exit animation.

[[website/src/bend/generated/SidebarRow.tsx#SidebarRow]] reflects sidebar row order, spacing, pane-count disclosure and click actions. [[website/src/bend/generated/SidebarRow.tsx#PinClose]] lowers the native button's labels, help, symbol choice and modifier-click branches once for both tab and pane controls. DOM focus also exposes the row control for keyboard use.

## Reduced transparency and embedded pages

The website keeps embedded pages interactive when the host requests reduced transparency.

In [[website/src/bend/browser.css]], the opaque browser background retains a zero-radius backdrop filter so Chromium preserves iframe pointer hit testing without a visible blur. [[website/tests/tour.spec.mjs]] exercises navigation and hover with both transparency preferences.

## Browser-hosted application

[[website/src/bend/Desktop.tsx#Desktop]] launches the no-arguments [[website/src/bend/generated/application.ts#main]] on a JavaScript window server. Each window owns its document, workspace and session storage; commands target the active window.

[[website/src/macos/application.ts#HostApplication]] delivers the launch callback. [[website/src/macos/windowServer.ts#WindowServer]] owns stacking and lifetime. [[website/src/bend/sessionHost.ts#sessionTransaction]] runs reflected methods on copy-on-write drafts of the same session React reads. Layouts store page IDs; navigation stacks are keyed by those IDs. [[website/src/bend/restoreWorkspace.ts#restoreWorkspace]] migrates older desktop snapshots on read.

[The mutation check](../../website/scripts/check-application.mjs) changes Swift menu dispatch and focus in scratch sources and executes the result in the reducer. [The desktop test](../../website/tests/desktop.spec.mjs) checks key-window routing, independent restoration and the pinned-window close veto.

[[website/src/bend/generated/application.ts#closeTab]] returns to a surviving opener or neighboring tab. [[website/src/bend/generated/application.ts#reopenClosed]] restores pane or tab identity using the window-local closed stack. [[website/src/bend/generated/application.ts#openLocation]] redirects different-origin address entry from favorites. [The lifecycle replay](../../website/scripts/check-lifecycle.mjs) checks IDs, recent-tab ordering, layout, focus, addresses and availability of reopen against the compiled store after each action.

[[website/src/bend/linkTarget.ts#linkHit]] binds publication link menus to the hit URL and source pane. [[website/src/bend/generated/navigation-policy.ts#linkMenuChoices]] reflects native destination order; [[website/src/bend/generated/application.ts#openPane]] splits beside the source. Only the desktop enables the new-window destination.

## Native visual references

[WebsiteReferenceTests.swift](../../Tests/BrowseTests/WebsiteReferenceTests.swift) captures the real browser window and its popup children on a controlled backing, renders isolated controls, and exports pane geometry. The shipping app has no capture hooks or web-specific layout modes.

Workspace captures require the native app to be frontmost and the window or its popup to be key before and after sampling. [[website/tests/swift-compat/native-references.py]] stages the run separately so an interrupted capture cannot replace the reference set.

[player-visual.spec.mjs](../../website/tests/swift-compat/player-visual.spec.mjs) compares the paused mini-player’s text and transport geometry against an active native window and checks the inline overlay’s sizing independently of the video frame.

[parity.spec.mjs](../../website/tests/swift-compat/parity.spec.mjs) compares production widgets with the native PNGs at double resolution. Both isolated widgets and full windows require identical RGBA pixels; nested pane frames are compared exactly. [website-swift-compat.yml](../../.github/workflows/website-swift-compat.yml) runs the expensive comparisons only on explicit dispatch.

The native start page owns shortcut labels and key combinations. [[website/scripts/chrome-metrics.py]] exports them with the chrome dimensions so the web build can use both without requiring Swift.

[timeline.json](../../website/tests/swift-compat/timeline.json) drives native and browser captures at matching pointer coordinates and hold times, including lifted rows, pane-edge joins, and a crowded sidebar at three scroll offsets. [pixels.mjs](../../website/tests/swift-compat/pixels.mjs) compares RGBA pixels and attaches native, browser and difference images to the opt-in report. The ordinary browser suite does not load these references.
