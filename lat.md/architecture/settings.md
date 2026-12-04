# Settings

Application preferences and per-website settings, storage, and zoom. The AI section configures [[lat.md/architecture/ai#Gateway connection|Vercel Gateway authentication]].

See [[lat.md/tests/settings-tests|Test coverage]].

## Shortcuts

[[Sources/Browse/CommandShortcuts.swift#ShortcutsSettingsView]] filters [[lat.md/architecture/commands#Command shortcuts|palette commands]] by title or shortcut. Each row records a key combination, identifies any conflicting menu item, and can reset to its default.

General UI includes Open Command Palette, initially Command-Shift-P. Settings captures command descriptions once per presentation. Shortcut rows read bindings directly from their menu items, and the conflict list refreshes on presentation and edits. Window movement reuses that data.

Keyboard commands are grouped under Tabs, Panes, AI, and General UI.

Settings → Navigation opens with Link Clicks, which configures Command-click, Option-click, and Command-Shift-click using the shared destination preferences. Back Navigation follows Link Clicks and controls whether going back past the first page closes a link-opened tab or pane.

Click the shortcut or Record Shortcut to start recording. Escape cancels and Delete clears the binding. A new rejected assignment replaces the previous warning. Conflicts highlight both commands together, including when a filter matches one side. A conflicting menu command outside the palette appears as a read-only row. Reset also checks whether another command now uses the default.

## UI preferences

[SettingsWindowController.swift](../../Sources/Browse/SettingsWindowController.swift) opens Settings on General with default-browser and download-folder controls. Appearance contains active-pane highlighting, and independent window, pane-header, and shared media/chat glass controls.

All three traffic-light buttons are visible. Close remains active; minimize and zoom are disabled, and fullscreen is disabled.

[BrowserStore.swift](../../Sources/Browse/BrowserStore.swift) saves shared UI preferences in the root session file; secondary windows delegate to that store. Command-click offers a new pane to the right (the default), one dedicated pane per tab, or a new tab. Changes apply to existing controllers immediately. Older sessions preserve their previous new-pane/new-tab choice. Ordinary new-window links continue opening tabs. Pane and tab destinations preserve main-frame opener tracking. [[Sources/Browse/BrowserStore.swift#BrowserStore#commandShiftClickDestination]] independently configures Command-Shift-click as New tab (the default), New pane, or New window in Settings → Navigation → Link Clicks. Both WebKit navigation-policy and new-window callbacks recognize Command-Shift-left-click before ordinary Command-click, cancel source navigation, and use the live shared preference. Only activated HTTP(S) links qualify; download actions retain their existing handling. New tabs insert below the active tab, and new panes open beside the clicked source without reusing its dedicated Command-click pane. [[Sources/Browse/BrowserWindows.swift#BrowserWindows#openLinkInNewWindow]] opens a separate foreground window containing one destination pane, with no blank tab or address popup, and persists its membership. Missing preferences default to New tab, independent of older Command-click choices. [[lat.md/tests/link-navigation-tests#Command-Shift-click destinations]] covers routing, isolation, and persistence.

[[Sources/Browse/BrowserStore.swift#BrowserStore#optionClickDestination]] independently configures Option-click (Alt-click) as New tab by default, New pane, or New window under Settings → Navigation → Link Clicks. It uses the shared [[Sources/BrowseCore/Session.swift#LinkOpenDestination]] choices, persists as an optional session field, and applies live across windows. [[lat.md/architecture/link-navigation#Option-click event routing]] handles Option-left-click on HTTP(S) links before WebKit's default download behavior; Command and Control combinations retain their existing routing. Unmodified downloads remain unchanged. [[lat.md/tests/link-navigation-tests#Option-click destinations]] and [[lat.md/tests/link-navigation-tests#Native Option-click links]] cover preferences, native events, iframe origins, and popup targets.

In dedicated-pane mode, the first Command-click creates a pane to the right of its source. Later Command-clicks anywhere in that tab navigate and focus the same pane, retaining its WebView and navigation history. The pane identity persists in the tab across restarts. Closing or moving it away clears the designation; the next click creates a replacement. If closing or moving another pane leaves the dedicated pane alone, it becomes ordinary without reloading; the next Command-click creates a new destination. Restoring an older single-pane tab also clears a stale designation. Reopening the closed pane restores its designation if no replacement exists. Joining tabs keeps the destination’s designated pane, or adopts the source’s when the destination has none. Clicking from the dedicated pane reuses itself without a self-opener; iframe links clear any previous main-frame opener. [[lat.md/tests/link-navigation-tests#Dedicated Command-click pane]] and [[lat.md/tests/link-navigation-tests#Command-click preference migration]] cover reuse and compatibility.

[PaneHighlight.swift](../../Sources/BrowseCore/PaneHighlight.swift) persists the highlight mode, separate outline/glow/title-tint colors, outline gap and width, glow intensity and spread, and title-tint intensity. Title tint defaults to blue at 30% intensity when selected; older records retain their existing mode and receive these additional defaults. Older highlight records without spread retain their former intensity-derived radius. The outline gap defaults to 0.5 pt for new or older records without a gap; thickness defaults to 2 pt. None is the default for new sessions, missing highlight settings or mode, and Reset to Defaults; explicitly saved modes remain unchanged. Settings show only controls relevant to the selected mode; switching modes retains their values. The Panes section resets all highlight modes and their retained values together with inactive-pane dimming; its reset button is disabled when everything matches the defaults. The reset control and preference getter share the dimming default defined in [BrowserStore.swift](../../Sources/Browse/BrowserStore.swift). Preferences are shared across windows and update mounted panes without replacing WebViews. Nonfinite values fall back to defaults and numeric values are bounded. [[lat.md/tests/session-tests#Mounted tab switching]] checks page hit testing in every style.

[[Sources/Browse/BrowserStore.swift#BrowserStore#aiBubbleTransparency]] supplies the AI chat bubbles section at the bottom of Settings → Appearance with a continuous 0–100% transparency slider and reset. It defaults to [[Sources/Browse/BrowserStore.swift#BrowserStore#defaultAIBubbleTransparency|94% transparency]], giving both user and assistant bubble backgrounds a subtle 6% fill. The root session shares it across windows; values clamp to the unit range and nonfinite edits are ignored.

Inactive-pane dimming, available in Transparency mode, ranges from 0% to 100%, defaults to 8%, and updates all mounted panes immediately. Values are clamped and nonfinite edits are ignored. [Session.swift](../../Sources/BrowseCore/Session.swift) stores optional fields so older session files retain their tabs and receive defaults for missing preferences. [[lat.md/tests/settings-tests#UI preference persistence]] and [[lat.md/tests/link-navigation-tests#Configurable link destination]] cover persistence and routing.

On macOS 26 and later, Browser window and Pane headers each offer Regular/Clear style, optional custom sRGB tint, a 0–100% darkening slider, and an independent reset. Defaults preserve untinted Regular glass, with 40% window darkening and 50% header darkening. Changes apply live to every existing native browser window and mounted header. [GlassAppearance.swift](../../Sources/BrowseCore/GlassAppearance.swift) stores each appearance in optional session fields and normalizes numeric values; older sessions keep their content and receive defaults. Glass pane headers have fixed rim clipping of 0.3 pt at the top and 0.8 pt at the bottom. Saved rim preferences are ignored. Legacy custom separator settings are ignored; no custom line or line-color controls remain. Pane headers additionally offer Solid color with only an opaque color picker; tint and darkening controls are hidden in this mode. The selected color persists independently of glass settings when switching styles, and reset restores the regular-glass defaults. [[Sources/BrowseCore/GlassAppearance.swift#GlassAppearance]] migrates legacy Regular/Clear records and supplies the missing solid color. Blur and refraction remain system-controlled for glass styles. [[lat.md/tests/settings-tests#Live window glass preferences]] covers native updates without content replacement.

## Page zoom

[BrowseApp.swift](../../Sources/Browse/BrowseApp.swift) routes page zoom shortcuts to the focused visible web pane in the active browser window, using WebKit's native page zoom.

Command-plus and Command-equals zoom in, Command-minus zooms out, and Command-zero resets to 100%. View menu actions use bounded steps from 25% to 500%, disabling at the limits. Start/history pages, errors, hidden panes, and unrelated key windows are excluded. Zoom affects page content without resizing browser chrome, reloading the document, or changing the separate Zoom Pane layout mode. Zoom changes are saved through [[lat.md/architecture/settings#Website settings]] and applied to other open panes on the same hostname. Navigation restores the destination website’s override or the default, including after redirects, back/forward, and app restarts. Command-zero saves an explicit 100% override when the default differs. [[lat.md/tests/settings-tests#Page zoom shortcuts]] covers keyboard routing and limits.

Trackpad pinch uses WebKit’s native magnification, enabled for every page WebView including replacements. This smooth, pointer-centered magnification stays local to the page and does not change the saved website page zoom or other panes.

## Website settings

[WebsiteSettings.swift](../../Sources/BrowseCore/WebsiteSettings.swift) models a default page zoom and hostname overrides. [WebsiteSettingsStore.swift](../../Sources/Browse/WebsiteSettingsStore.swift) shares the preferences across browser windows.

HTTP and HTTPS pages share settings across paths and ports on a lowercase hostname, with trailing dots normalized. Subdomains remain independent, including www. International names use Foundation's ASCII hostname representation. Internal pages and extension documents have no stored website zoom and use 100%.

[BrowserStore.swift](../../Sources/Browse/BrowserStore.swift) injects the same settings store into each page controller. Fresh web views and native internal pages receive zoom immediately. Reused web views keep the outgoing document’s zoom and settings ownership throughout provisional navigation; main-frame commit applies the final destination’s preference after redirects or history traversal. Failed or cancelled provisional loads leave the outgoing zoom intact. [[lat.md/tests/settings-tests#Website zoom during provisional navigation]] covers the transition. Preference changes update matching mounted or hidden WebViews without reloading. Subframe navigation cannot change the top-level zoom. [[lat.md/tests/settings-tests#Website setting identity]] and [[lat.md/tests/settings-tests#Website zoom navigation and sharing]] cover matching and lifecycle behavior.

Settings opens on UI and includes a Websites section. [WebsiteSettingsView.swift](../../Sources/Browse/WebsiteSettingsView.swift) offers a default zoom, a filterable hostname list with zoom pickers and individual resets, and a reset of all overrides. Filtering starts as a Filter by name button. Clicking it focuses a compact, softly filled field; clicking outside, Return, or Escape ends editing. An empty unfocused field returns to the button, while a nonempty query remains visible and active. Choosing the current default removes that website's override; changing the default leaves existing explicit overrides intact. Clearing browsing history does not clear these settings. Read/save errors appear in this section with Retry; failed writes preserve the prior saved preferences, while a keyboard zoom change can remain temporary in the current pane. [[lat.md/tests/settings-tests#Website settings failure recovery]] covers safe recovery.

## Website security preferences

[[Sources/Browse/WebsiteSettingsView.swift#WebsiteSettingsView]] exposes public WebKit security and privacy controls in Settings → Websites, backed by [[Sources/BrowseCore/WebsiteSettings.swift#WebsiteSettings]].

Fraudulent-site warnings and JavaScript default on; HTTP warnings and blocking all cookies default off. [[Sources/Browse/BrowserStore.swift#PageController#applyWebsiteSecurity]] updates native fraud warnings and cookie policy on existing website views. Cookie blocking retains existing stored data. Navigation preferences apply JavaScript and HTTPS policy on subsequent loads without automatically reloading open pages. HTTP warnings use WebKit’s HTTPS upgrade with user-mediated HTTP fallback; system exceptions remain WebKit-controlled. Extension documents retain their own scripting preferences.

Regular windows share persistent preferences. Private windows inherit a temporary copy, consistent with website zoom settings. [[lat.md/architecture/privacy#Privacy preferences]] owns cookie controls and native tracking, payment disclosure, and ad measurement settings. IP-hiding, Reader, and private-tab-lock switches are not exposed. [[lat.md/tests/settings-tests#Website security preferences]] covers native preference updates and real page script execution.

## Website data management

[[Sources/Browse/WebsiteDataView.swift#WebsiteDataView]] lists and filters WebKit website-data records for the Settings window’s data store, with confirmed removal of individual sites or all listed records.

Removal covers cookies, caches, and other WebKit storage without changing Bend history, downloads, or website preferences. Private windows manage only their own ephemeral store; regular windows manage the shared profile store. Removal and refresh disable conflicting operations while work is in progress.

The pane’s site menu also offers [[Sources/Browse/BrowserStore.swift#BrowserStore#clearWebsiteData|Clear Website Data and History]]. It confirms the displayed domain, removes its WebKit records from the pane’s data store, and clears matching visits and address-bar history choices for that profile.

## Website settings database

[WebsiteSettingsDatabase.swift](../../Sources/BrowseCore/WebsiteSettingsDatabase.swift) stores website preferences in a separate WebsiteSettings.db beside the root session and History.db, using the system SQLite library.

Schema version 5 stores Allow and Block decisions in the origin/permission table. Version 4 blocks migrate unchanged; Ask is represented by no stored decision. Permissions distinguish scheme and effective port. [[lat.md/tests/settings-tests#Website permission persistence]] covers storage and identity.

Version 6 stores HTTP exceptions separately by origin. After a TLS connection failure the user can retry over HTTP and remember the choice for bare addresses on that host and port. Explicit HTTPS still uses TLS. Website Settings can forget an exception; private windows keep changes in memory.

Schema version 3 adds tracking, payment disclosure, and ad measurement preferences; tracking prevention and payment disclosure default on, while ad measurement defaults off. Earlier security and zoom choices survive migration. [[lat.md/tests/privacy-tests#Privacy settings migration]] covers version 2 upgrades. [[lat.md/tests/settings-tests#Website security migration]] covers migration and persistence; security changes participate in the same atomic transactions as zoom changes.

One shared store owns the connection and cached settings. A singleton defaults row and hostname-keyed website rows store page zoom, bounded from 25% to 500%. Schema versioning rejects newer or unrelated databases; corrupt storage is preserved instead of overwritten. Saves update changed rows in a transaction with WAL and full synchronous commits. The cache advances only after commit, so failures roll back and can be retried. Website settings are browser preferences, separate from WebKit cookies, localStorage, and IndexedDB. [[lat.md/tests/settings-tests#Website settings transactions]] and [[lat.md/tests/settings-tests#Website settings storage protection]] cover persistence and failure boundaries.

## Floating panel appearance

Settings → Appearance offers one Media player & AI chat input section with Regular/Clear glass, optional color tint, a continuous Darkening slider with percentage readout, and a shared reset.

[[Sources/Browse/BrowserStore.swift#BrowserStore#floatingPanelGlass]] persists one appearance in the root session and applies it live to both surfaces across windows. It defaults to [[Sources/BrowseCore/GlassAppearance.swift#GlassAppearance#floatingPanelDefault|regular frosted glass with no tint and 45% darkening]]. If the shared setting is absent, the saved chat-input appearance takes precedence over the former media-player appearance, then the default. Editing or resetting writes the shared preference and clears the old fields. Numeric and color normalization uses the existing glass-appearance rules.

[[Sources/Browse/FloatingPanelBackground.swift#FloatingPanelBackground]] applies darkening only to the background, preserving foreground controls. Its native glass view updates style and tint in place, retaining hit testing and layout. Blur and refraction remain system-controlled. [[lat.md/tests/settings-tests#Live floating panel glass preferences]] checks synchronized updates and reset without replacing the surfaces.
