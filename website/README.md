# Bend interactive edition

The workspace wallpaper is Chris Brignola’s [Golden Gate Bridge photograph](https://unsplash.com/photos/n7n-nkadHRM), bundled locally.

Run `npm ci && npm run dev` here (Node 22.12+). `npm run build` produces a static site in `dist/`; `npm run preview` serves that build. The site links to the native app’s latest release. It needs no API keys, remote fonts, analytics, or backend.

The five chapters seed the same live workspace. A tab owns a recursive split tree, a focused pane, and a conversation. Pane leaves carry their own navigation stacks. Drag a pane title to another edge or into the sidebar; drag a tab or favorite to reorder it. The address bar knows the local editions and native destinations. External addresses open a clearly marked handoff page. Chat replies are local examples grounded in the current tab’s sample pages. The player uses a real bundled film. Shortcuts act while the workspace has focus; the buttons beneath it also work when a browser reserves a shortcut.

## Glass rendering

The window and selected sidebar item share a WebGL 1 renderer. A same-origin wallpaper texture supplies the scene behind the glass; the page and labels stay live HTML. The [fragment shader](src/materials/window.frag) bends red, green and blue rays using different refractive indices, adds Fresnel reflection and a soft directional highlight, and approximates a weak wavelength-dependent diffraction glint. The window clip owns the silhouette; focus doesn't add a second border.

Only four window-edge bands and the visible part of the selected sidebar item are shaded. The backing buffer is capped at 1.5 megapixels and 1.5× display scale. The texture is uploaded once per context, and redraws are scheduled on visible geometry changes. There's no continuous animation loop, DOM capture, or GPU pixel readback. As in [LiquidGlass](https://github.com/zeroCoder1/LiquidGlass), supplied textures and live DOM backdrops are different cases: pane titles over arbitrary scrolling pages use CSS blur, with optional SVG displacement for small controls.

If WebGL is unavailable or the context is lost, the CSS material and workspace interactions remain usable. **Opaque chrome** and reduced transparency skip the optical renderer. `npx playwright install chromium firefox webkit` followed by `npm run test:glass` checks edge pixels, redraw budgets, focus outlines, context loss and fallbacks in all three engines.

## Checking fidelity

On a Mac with Chrome installed, `npm test` runs Playwright against checked-in Swift-rendered references at 2×. Or run `npx playwright install chromium` and `BEND_BROWSER_CHANNEL=chromium npm test`. The visual checks target macOS system typography. The Swift test renders actual sidebar tab, favorites grid, and popup result views on the same neutral backing as the web fixtures. The comparisons require matching dimensions, low mean RGB error, and matching foreground pixels within one CSS pixel. Another test compares the web layout to native nested-pane frames and chrome dimensions. Interaction tests cover dragging, chat, switching, playback, and a narrow viewport.

Whole-window tests drive the public tour at 1000 × 620 points over a controlled backdrop: new tab, split panes, chat, address, commands, recent tabs, a light webpage, and the compact mini-player. The light page is the same local HTML in native WebKit and the browser. Each test checks the entire frame’s RGB error **and** lost/extra contrast edges within individual regions. Open `test-results/comparison.html` after `npm test` for native, web, and amplified difference images. The macOS CI job publishes the same gallery.

To refresh references on a **test desktop** with macOS 27 (Golden Gate) and the Swift toolchain, run `npm run references`. It opens a real Bend window on a temporary profile and captures only the test process’s windows with ScreenCaptureKit. The PNGs and geometry go into `tests/native/`. The gallery records the capture OS and build. On Tahoe, CI smoke-tests the native renderer and checks the layout metrics; visual comparisons use the checked-in Golden Gate captures. The moving film, provider-specific chat replies, and material changes over arbitrary wallpapers aren’t pixel baselines.

`src/workspace.ts` contains the state transitions; `src/Chrome.tsx` implements the shared widgets and split layout. `src/Bend.tsx` wires the tour to the workspace. `src/catalog.ts` and `src/Pages.tsx` define the small offline publication used to exercise it. The original relief illustration and film are in `public/`; their generation scripts live in `scripts/`.

### Inspecting desktop corners and tabs

[The original Retina desktop capture](tests/captures/packaged-desktop.png) shows the packaged `Bend Debug.app` running in a disposable macOS 26.6.2 VM: the bridge wallpaper, a local copy of `src/reading-list.html`, the second tab selected and the pointer over the first. This is a historical comparison. The visual target is now [the real macOS 27 window over the same wallpaper](tests/native/window-wallpaper.png).

The exporter also takes wallpaper and opaque captures. **Opaque chrome** beneath the demo corresponds to **Settings → Appearance → Browser window → Darkening: 100%**, with **Pane headers → Solid color** in Bend. `tests/chrome-contours.mjs` measures four outer corner profiles, the pane clips, and the selected tab capsule in device pixels. These checks use the native shape, rather than treating any similar-looking rounded rectangle as a match.
