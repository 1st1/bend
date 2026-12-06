# Bend interactive edition

The workspace wallpaper is Chris Brignola’s [Golden Gate Bridge photograph](https://unsplash.com/photos/n7n-nkadHRM), bundled locally.

Run `npm ci && npm run dev` here (Node 22.12+). `npm run build` produces a static site in `dist/`; `npm run preview` serves that build. The site links to the native app’s latest release. It needs no API keys, remote fonts, analytics, or backend.

The five chapters seed the same live workspace. A tab owns a recursive split tree, a focused pane, and a conversation. Pane leaves carry their own navigation stacks. Drag a pane title to another edge or into the sidebar; drag a tab or favorite to reorder it. The address bar knows the local editions and native destinations. External addresses open a clearly marked handoff page. Chat replies are local examples grounded in the current tab’s sample pages. The player uses a real bundled film. Shortcuts act while the workspace has focus; the buttons beneath it also work when a browser reserves a shortcut.

## Shared chrome metrics

Shared sidebar and pane dimensions come from native `Chrome` values. On macOS, run `npm run chrome:generate` after changing those values. Commit `src/generated/chrome.css`; `npm run chrome:check` checks it for drift without taking screenshots. Building or serving the website uses the checked-in CSS and does not require Swift.

## Glass rendering

The window and selected sidebar item share a WebGL 1 renderer. A same-origin wallpaper texture supplies the scene behind the glass; the page and labels stay live HTML. The [fragment shader](src/materials/window.frag) bends red, green and blue rays using different refractive indices, adds Fresnel reflection and a soft directional highlight, and approximates a weak wavelength-dependent diffraction glint. The window clip owns the silhouette; focus doesn't add a second border.

Only four window-edge bands and the visible part of the selected sidebar item are shaded. The backing buffer is capped at 1.5 megapixels and 1.5× display scale. The texture is uploaded once per context, and redraws are scheduled on visible geometry changes. There's no continuous animation loop, DOM capture, or GPU pixel readback. As in [LiquidGlass](https://github.com/zeroCoder1/LiquidGlass), supplied textures and live DOM backdrops are different cases: pane titles over arbitrary scrolling pages use CSS blur, with optional SVG displacement for small controls.

If WebGL is unavailable or the context is lost, the CSS material and workspace interactions remain usable. **Opaque chrome** and reduced transparency skip the optical renderer. `npx playwright install chromium firefox webkit` followed by `npm run test:glass` checks edge pixels, redraw budgets, focus outlines, context loss and fallbacks in all three engines.

## Checking fidelity

Compare a web pane's lower lip with `?paneLens=off`. The SVG filter operates on the live backdrop, not the title text. `tests/pane-lens.spec.mjs` compares a diagonal rule to native WKWebView in device pixels.

### Workspace motion inventory

| Native source in `Sources/Browse/` | Interactive counterpart |
|---|---|
| `BrowserView`, `ChatHeaderButton` | Sidebar/chat slide 200 ms, floating sidebar 180 ms, chat controls fade in 160 ms and slide out 80 ms. Tab switches skip panel interpolation. |
| `BrowserView` pane canvas and shortcut sheet | Surviving pane frames and axis-specific insertion masks, 180 ms; shortcut groups, labels and chevron, 280 ms. Divider drags stay immediate. |
| `ChromeButtonStyle`, `SidebarTabIcon`, `PinCloseButton`, `WebSurfaceHost` | 100 ms hover/selection and title-icon crossfades, stacked site glyph reveal (120 ms), blocked pinned-close pulse (120 + 220 ms). Custom native header-tint preferences aren't exposed in the tour. |
| `TabReordering`, `SidebarFavorites`, `DetachedDragPreview` | Neighbor rows/tiles slide 150 ms; detached tab thumbnail resizes over 140 ms. The pane's browser-managed drag image cannot resize outside the document. |
| `SidebarMediaPlayer` | Title hover (100 ms) and overlay controls (150 ms); media position follows the actual video. |

Native-only surfaces include Settings navigation, download progress/spinner and the macOS download-to-Dock animation. OS window creation and SwiftUI system popovers aren't simulated. Reduce Motion suppresses workspace movement; a blocked pin close uses opacity instead of scale.

`npm test` is the fast browser interaction suite; it doesn't read or record Swift screenshots. `npm run test:glass` runs the separate optical checks. The expensive comparison is opt-in:

```sh
npm ci
npx playwright install chromium firefox webkit
npm run swift:replay     # browser-only timeline rehearsal, all three headless engines
npm run references       # record Swift frames on the unlocked Golden Gate guest
npm run test:swift       # compare static scenes AND held-gesture checkpoints
npx playwright show-report swift-compat/report
```

Use the same Golden Gate build for both sides. The guest needs a logged-in desktop, a 2× backing display, matching appearance settings, and Swift Command Line Tools. The script builds `~/Applications/Bend Website Recorder.app`, which loads the test bundle into a normal AppKit event loop. It dispatches events to its own key window and captures only its own windows. Recording moves the guest pointer; it does not drive the host desktop. `npm run references` writes `tests/native/` only after a complete run. Review new native PNGs before committing them. The dedicated `website-swift-compat.yml` workflow is manual and expects a self-hosted `golden-gate-visual` runner in that guest.

`swift-compat/timeline.json` defines pointer coordinates in points from the upper-left of a 1000×620 window, explicit hold times, releases, tab creation and scroll offsets. Checkpoints cover hover, the five-point drag threshold, the lifted row and gap, a delayed join target, a pane-edge preview, the committed drop, and the top, middle and bottom of a crowded sidebar. They're snapshots of gesture states, not a frame-rate benchmark. A 24-tab overflow step exercises the real tab list. The guest records the script digest alongside the OS build to detect stale captures.

The HTML report retains React, Swift and amplified difference images per comparison. Window and gesture frames require identical dimensions and **zero differing RGBA pixels**; aggregate scores never override that gate. A missing reference is a failure. Browser-only rehearsal checks interactions and produces screenshots, but does not establish native visual parity.

`src/workspace.ts` contains the state transitions; `src/Chrome.tsx` implements the shared widgets and split layout. `src/Bend.tsx` wires the tour to the workspace. `src/catalog.ts` and `src/Pages.tsx` define the small offline publication used to exercise it. The original relief illustration and film are in `public/`; their generation scripts live in `scripts/`.

### Inspecting desktop corners and tabs

[The original Retina desktop capture](tests/captures/packaged-desktop.png) shows the packaged `Bend Debug.app` running in a disposable macOS 26.6.2 VM: the bridge wallpaper, a local copy of `src/reading-list.html`, the second tab selected and the pointer over the first. This is a historical comparison. The visual target is now [the real macOS 27 window over the same wallpaper](tests/native/window-wallpaper.png).

The exporter also takes wallpaper and opaque captures. **Opaque chrome** beneath the demo corresponds to **Settings → Appearance → Browser window → Darkening: 100%**, with **Pane headers → Solid color** in Bend. `tests/chrome-contours.mjs` measures four outer corner profiles, the pane clips, and the selected tab capsule in device pixels. These checks use the native shape, rather than treating any similar-looking rounded rectangle as a match.
