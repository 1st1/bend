# Bend interactive edition

The workspace wallpaper is Chris Brignola’s [Golden Gate Bridge photograph](https://unsplash.com/photos/n7n-nkadHRM), bundled locally.

Run `npm ci && npm run dev` here (Node 22.12+). `npm run build` produces a static playground in `dist/`; `npm run preview` serves that build. It needs no API keys, remote fonts, analytics, or backend.

Drag empty sidebar or pane-header space to move the window across the desktop. The bottom toolbar groups address entry and commands under **General ergonomics**, live drag demonstrations under **Tiling browser**, and tab-scoped chat under **AI**. Each drag demonstration adds a pair of sample tabs; click or press Escape to interrupt it. The split-key showcases display simulated keystrokes and type a sample URL into the real address field. Browser shortcuts stay with the browser. Reset restores the current preset and centers the window; the **…** menu holds the five presets and the opaque-chrome toggle.

A tab owns a recursive split tree, a focused pane, and a conversation. Pane leaves carry their own navigation stacks. Drag a pane title to another edge or into the sidebar; drag a tab or favorite to reorder it. Local editions and native destinations work offline. HTTP(S) addresses load in sandboxed iframes. Some sites disallow framing or require features the sandbox restricts; the pane keeps a direct link available. The surrounding chrome cannot inspect a remote document or track links followed inside it. Chat replies are local examples. The player uses a real bundled film.

The tiling demo cursor starts at the toolbar control and follows a gently curved reach to each real target. Timing draws on [MacKenzie, Sellen & Buxton’s pointing and dragging study](https://www.billbuxton.com/fitts91.html); the approach and final correction use smooth movement profiles inspired by [mouse-pointing models](https://arxiv.org/abs/2002.11596). Reduce Motion skips the travel while retaining the grab, hover and drop cues.

## Shared chrome metrics

Shared sidebar and pane dimensions come from native `Chrome` values. On macOS, run `npm run chrome:generate` after changing those values. Commit `src/bend/generated/chrome.css`; `npm run chrome:check` checks it for drift without taking screenshots. Building or serving the website uses the checked-in CSS and does not require Swift.

Pane placement, sizing and overflow grouping come from [PaneGeometry.swift](../Sources/BrowseCore/PaneGeometry.swift); drop targets and preview rectangles come from [PaneDropEdge.swift](../Sources/BrowseCore/PaneDropEdge.swift). Split, remove, replace, and insert operations use [Session.swift](../Sources/BrowseCore/Session.swift). Run `npm run layout:generate` on macOS and commit `src/bend/generated/pane-{layout,ops}.ts`. The generator reads native declarations without annotations. Adapt it to Swift syntax changes rather than tailoring native code to it.

`npm run layout:check` checks for drift and compares frames, divider edits, edge ties, clipped groups and tree edits against compiled BrowseCore. The browser supplies measured frames, pointer input, and new split IDs; it keeps its mobile single-pane exception and a reachable recovery button for fully offscreen groups.

The same check replays a sequence of transfers, detaches, and joins through Swift and the web reducer. After each step it compares tab order, selected tab, focused panes and layouts, and checks that the web keeps the original page objects. The session rules are scoped to the playground’s single workspace.

## Application host

**Open desktop** (`?app`) starts independent Bend windows without the showcase presets. Split a pane, open another window, and switch the active window to route the native menu commands. Reloading restores each window's workspace in this browser tab. A pinned tab prevents its window from closing.

Drag a sidebar tab or pane title onto the simulated desktop to tear it off. A tab thumbnail shows the split layout; a pane thumbnail shows just that pane. Both follow the pointer across window edges; Escape cancels. Dragging out the only remaining page moves its existing window. New windows mount their own page documents; previews of sandboxed external sites show the host instead of reading the live iframe.

**Split study** (`?cinema`) follows a cursor through two splits of the real Bend window. Play the sequence, pick a shot, or move the pointer over the stage to orbit. Escape interrupts playback. Reduced Motion keeps the camera flat.

Click the **Tab handles** sliders button in the sidebar header to tune the selected tab’s edge highlights, shadows, and outer glow. Copy the settings to share your draft. The previous **Titlebar glass** editor is available at `/?titlebarGlass#playground`. Open field notes and scroll its content under the titlebar. Adjust the two full-height blur layers, backdrop saturation and brightness, tint, and bevel gradients. **Show original** compares the baseline; **Copy settings** exports the recipe as JSON. Closing the editor restores the baseline and keeps the draft values locally for next time.

Right-click a publication link (or focus it and press Shift+F10) for Bend’s link destinations. A new tab opens in the background; a new pane opens to the right of its source. **Open Link in New Window** works on the desktop and is disabled in the single-window playground. Third-party iframe contents use their own menus.

Vercel UI SDK handles the shared menus and permission submenus, palette dialogs, playground topic tabs, toggles and experiments popover. Swift still supplies application commands and address-selection decisions. The playground always presents its window as active, including while a toolbar control or publication owns keyboard focus.

The [application compiler](scripts/swift-application.mjs) emits [TypeScript](src/bend/generated/application.ts) from unmodified Swift declarations in `BrowseApp`, `BrowserWindows`, `BrowserStore` and `Session`. The no-arguments launch specializes away CLI-only branches. Normal launch installs a delegate and starts the [JS event-loop adapter](src/macos/application.ts); its launch callback invokes reflected window restoration. [The window server](src/macos/windowServer.ts) supplies DOM frames, focus, stacking and a session-storage window list. Each guest owns a separate document for pointer capture and keyboard input.

The showcase and desktop both use [the session adapter](src/bend/sessionHost.ts). Swift owns tab creation, close and reopen, pane focus and zoom, link Back, pinning, favorites, reordering and transfers. React and the reflected methods share one session. Layout leaves are page IDs; page records hold addresses, and browser navigation stacks are keyed by page ID. Immer supplies copy-on-write drafts for mutating Swift methods. Older saved windows are migrated on read. Reopening preserves browser-observed navigation history and intervening layout edits. The closed-item stack is window-local and is discarded on reload.

On the desktop, Escape from initial address entry discards a provisional blank tab or split without adding it to the closed stack. Address entry on a favorite opens a different origin beside the favorite; clicking an ordinary page link stays in its pane. The web host models regular windows and ordinary favorites; WebKit download callbacks and Google account-specific launch URLs are outside its bindings.

Run `npm run application:generate` after native edits. `npm run application:check` verifies drift, runs a scratch Swift menu-axis and split-focus change through the live reducer, and replays [a compiled BrowserStore lifecycle trace](scripts/check-lifecycle.mjs). `npm run application:report` lists the linked declarations, counts direct framework imports in the native sources, and probes the full launch callback. These counts describe dependencies, not a percentage of behavior running on the web.

The full AppKit delegate callback, WKWebView/extension hosting, OS URL delivery, downloads and native AI services are outside the desktop host. Web content, gestures and material rendering use browser implementations. The static site requires no Swift toolchain.

## SwiftUI views in React

The playground renders the Start Page from the **body of the native SwiftUI view** in [BrowserView.swift](../Sources/Browse/BrowserView.swift). After editing that view, run `npm run swiftui:generate` on macOS and commit [the generated TSX](src/bend/generated/StartPage.tsx). If the shortcut data changes, also run `npm run chrome:generate`. A web build needs neither Swift nor a generator.

[The compiler](scripts/swiftui.mjs) walks `swiftc`’s parse tree and emits React elements, keyed loops, state hooks and event handlers in Swift modifier order. The application bindings are the shortcut data and native muted color. [The browser runtime](src/macos/swiftui.tsx) measures the viewport, observes Reduce Motion and animates layout changes. It approximates `.smooth` timing and substitutes a web icon for the SF Symbol.

This first target supports the constructs used by `StartPage`: stacks, scroll and geometry readers, text, a symbol, spacers, `ForEach`, buttons, Boolean state, hover, and its layout and accessibility modifiers. Unknown views or modifiers stop generation; extend the web compiler instead of rewriting native code for it. AppKit/WebKit representables, arbitrary Swift functions and observed application models are outside this subset.

`npm run swiftui:check` checks drift and renders a scratch Swift edit to prove new children and spacing reach React. `npm run swiftui:compare` is an optional macOS check with Playwright Chromium installed: it compares row and button rectangles at three sizes/states against an offscreen `NSHostingView` with geometry observers. This measures layout, not pixel or animation parity.

The same generation and drift commands cover [the live browser shell and pane toolbar](src/bend/generated/BrowserChrome.tsx). [Their compiler](scripts/swift-browser.mjs) projects slot order from `BrowserView.body` and controls from `BrowserPane.header`: labels, symbols, inclusion and disabled rules, and action sequences. A scratch mutation moves the native sidebar and changes the Forward button's label and enabled rule, then verifies the rendered HTML.

The playground binds the shell to a left sidebar. [The sidebar row and shared pin/close button](src/bend/generated/SidebarRow.tsx) reflect row content order, stack gaps, horizontal inset, badge and control visibility, modifier-click actions, accessible descriptions and tooltips. The same pin/close component is used in pane headers. Keyboard focus within a row also exposes its control. The mutation check renders a changed badge threshold, spacing and both button labels.

The draggable title, permission control, favicon drawing, responsive layout, glass and iframe lifecycle still use their browser implementations. A DOM page has no WebKit load controller; the toolbar uses its idle reload state. Native presentation modifiers on the projected tool groups are handled by existing chrome CSS, not translated by this compiler.

## Where to make a change

**Menus and search:** `npm run chrome:generate` also exports the native tab menu, command palette, website permission choices and built-in addresses into `src/bend/generated/actions.json`. Change those definitions in Swift. Bind an action ID to a browser operation when the playground supports it; native-only commands remain visible and disabled. The playground adds a few navigation and showcase actions.

After changing `FuzzyMatch.swift`, run `npm run search:generate` and `npm run search:check`. The address bar uses the generated subsequence scoring and alignment loop. JS handles text segmentation, demo history, and DOM highlights. Native history persistence, visit-frequency ranking and autofill are separate from this matcher.

`npm run policy:generate` reflects address, history-ranking and sidebar rules from Swift. The playground keeps timestamped visits and learned query choices in memory. Demo documents are searchable seeds with no artificial visit weight. `npm run policy:check` compares rows, match tiers, component and usage scores, inline completion, selection and Enter against compiled BrowseCore, including repeated visits and choices at a fixed clock. Type `https://` for a direct visit to a reserved demo domain. See the [duplication audit](reuse-audit.md) for reproduced gaps and the next reuse targets.

| Location | Owns | Example |
|---|---|---|
| `src/macos/` | Reusable window, focus, menu and control behavior and styling | Change how a submenu is positioned or how an interrupted resize ends. |
| `src/showcase/` | Interruptible playback, cursor paths, key overlays and typing | Change the pointer’s speed or how simulated keystrokes appear. |
| `src/bend/` | The React counterpart of the Swift app: workspace state, tab and pane operations, Bend-specific UI, and page content | Add a tab action in `Menus.tsx` and implement its effect in `workspace.ts`. |
| `src/playground/` | The desktop, toolbar, demo sequences and reference scene | Add a walkthrough using `WorkspaceControls`; leave the window renderer and playback engine alone. |

`macos` and `showcase` do not import one another or the app. Bend imports macOS controls and can render without the playground. Only the playground composes the app with the showcase helpers. Its drag demos use Bend’s live gesture interface instead of implementing drop rules or querying Bend’s DOM structure.

Run **`npm run layers`** to check those boundaries and measure physical lines and UTF-8 bytes per layer. The inventory covers every file in `src`, including styles, sample HTML and checked-in Swift exports. The root entry point and Vite type declaration count as playground wiring. Images, video, tests, tooling, installed packages and compiled output are outside this source-size measure. Production builds check the import boundaries too.

## Glass rendering

The workspace uses CSS backdrop blur over the bridge wallpaper and live page content. Opaque chrome and reduced transparency use solid materials. `npm run test:glass` exercises the CSS treatment across three engines.

## Checking fidelity

### Workspace motion inventory

| Native source in `Sources/Browse/` | Interactive counterpart |
|---|---|
| `BrowserView`, `ChatHeaderButton` | Sidebar/chat slide 200 ms, floating sidebar 180 ms, chat controls fade in 160 ms and slide out 80 ms. Tab switches skip panel interpolation. |
| `BrowserView` pane canvas and shortcut sheet | Surviving pane frames and axis-specific insertion masks, 180 ms; shortcut groups, labels and chevron, 280 ms. Divider drags stay immediate. |
| `ChromeButtonStyle`, `SidebarTabIcon`, `PinCloseButton`, `WebSurfaceHost` | 100 ms hover/selection and title-icon crossfades, stacked site glyph reveal (120 ms), blocked pinned-close pulse (120 + 220 ms). Custom native header-tint preferences aren't exposed in the tour. |
| `TabReordering`, `SidebarFavorites`, `DetachedDragPreview` | Neighbor rows/tiles slide 150 ms; detached tab thumbnail resizes over 140 ms. Tab and pane cards preserve the source viewport proportions across the desktop window edge. |
| `SidebarMediaPlayer` | Title hover (100 ms) and overlay controls (150 ms); media position follows the actual video. |

Native-only surfaces include Settings navigation, download progress/spinner and the macOS download-to-Dock animation. OS window creation and SwiftUI system popovers aren't simulated. Reduce Motion suppresses workspace movement; a blocked pin close uses opacity instead of scale.

`npm test` is the fast browser interaction suite; it doesn't read or record Swift screenshots. `npm run test:glass` runs the separate optical checks. The expensive comparison is opt-in:

```sh
npm ci
npx playwright install chromium firefox webkit
npm run swift:replay     # browser-only timeline rehearsal, all three headless engines
npm run references       # record Swift frames on the unlocked Golden Gate guest
npm run test:swift       # compare static scenes AND held-gesture checkpoints
npx playwright show-report tests/swift-compat/report
```

Use the same Golden Gate build for both sides. The guest needs a logged-in desktop, a 2× backing display, matching appearance settings, and Swift Command Line Tools. The script builds `~/Applications/Bend Website Recorder.app`, which loads the test bundle into a normal AppKit event loop. It dispatches events to its own key window and captures only its own windows. Recording moves the guest pointer; it does not drive the host desktop. `npm run references` writes `tests/native/` only after a complete run. Review new native PNGs before committing them. The dedicated `website-swift-compat.yml` workflow is manual and expects a self-hosted `golden-gate-visual` runner in that guest.

`tests/swift-compat/timeline.json` defines pointer coordinates in points from the upper-left of a 1000×620 window, explicit hold times, releases, tab creation and scroll offsets. Checkpoints cover hover, the five-point drag threshold, the lifted row and gap, a delayed join target, a pane-edge preview, the committed drop, and the top, middle and bottom of a crowded sidebar. They're snapshots of gesture states, not a frame-rate benchmark. A 24-tab overflow step exercises the real tab list. The guest records the script digest alongside the OS build to detect stale captures.

The HTML report retains React, Swift and amplified difference images per comparison. Window and gesture frames require identical dimensions and **zero differing RGBA pixels**; aggregate scores never override that gate. A missing reference is a failure. Browser-only rehearsal checks interactions and produces screenshots, but does not establish native visual parity.

`src/bend/catalog.ts` and `src/bend/Pages.tsx` define the offline publication used to exercise the workspace. The original relief illustration and film are in `public/`; their generation scripts live in `scripts/`.

### Inspecting desktop corners and tabs

[The original Retina desktop capture](tests/captures/packaged-desktop.png) shows the packaged `Bend Debug.app` running in a disposable macOS 26.6.2 VM: the bridge wallpaper, a local copy of `src/bend/reading-list.html`, the second tab selected and the pointer over the first. This is a historical comparison. The visual target is now [the real macOS 27 window over the same wallpaper](tests/native/window-wallpaper.png).

The exporter also takes wallpaper and opaque captures. **Opaque chrome** beneath the demo corresponds to **Settings → Appearance → Browser window → Darkening: 100%**, with **Pane headers → Solid color** in Bend. `tests/swift-compat/chrome-contours.mjs` measures four outer corner profiles, the pane clips, and the selected tab capsule in device pixels. These checks use the native shape, rather than treating any similar-looking rounded rectangle as a match.
