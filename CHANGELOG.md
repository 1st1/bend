# Changelog

User-facing changes to Bend, maintained with Changie. Versions use `MAJOR.MINOR.PATCH`.

Earlier prototype builds used the version `0.1` without a versioned changelog; `0.1.0` records that baseline.


## v0.13.4
### Added
- Steer an active tab chat by sending new instructions between tool calls without stopping the conversation.
### Changed
- Use WebKit playback notifications and native player controls. Playing and paused tabs no longer need a periodic JavaScript check for playback state.
### Fixed
- Restore the hover highlight and full-color icons on the sidebar player picker.

## v0.13.3
### Changed
- Link previews now use WebKit’s native hover information instead of running a pointer-movement script on web pages.
### Fixed
- Discover sidebar players when playback starts instead of scanning changes on every web page.
- The sidebar player picker opens on click. Labels longer than 70 characters end in an ellipsis; hover to see the full title and site.
- Paused media players no longer wake background tabs for periodic playback updates.

## v0.13.2
### Fixed
- Sign-in popups can now return results to the site that opened them. In Settings → Navigation, choose to open website popups in a tab (default), open a separate window, or block them.

## v0.13.1
### Fixed
- Reduce background work on busy video pages: unrelated page changes no longer send sidebar playback updates, and playback reports are limited to one per frame every 500 ms.

## v0.13.0
### Added
- Find built-in pages such as What’s New by name or bend:// address in the location popup.
- Select and copy plain text across paragraphs, lists, and tables in a chat reply.
- AI page-action prompts can remember approval per tool and site, with an Ask Again control in AI settings.
- Adjust the base font size of AI chat bubbles in Appearance settings.
- Search and reset AI tool and WebMCP permissions in Settings → AI. Each entry shows the exact origin, including non-default ports. Clearing a site's data and history also resets its website and AI settings.
- Click the return arrow on an unpinned favorite pane to go back to its saved URL.
### Changed
- The blue pin pulses when a close shortcut is blocked by a pinned tab or pane.
### Fixed
- Before running a WebMCP tool, Bend checks that the intended pane is still on the expected origin and the tool is still available.
- Chat tables wrap within aligned columns, and clearing a chat dismisses the Latest button.
- Address bar suggestions no longer match across unrelated words and still recognize hyphenated terms.
- Remembered AI navigation approvals apply only within the same origin. Navigating to a different origin still requires approval.

## v0.12.0
### Added
- Move a playing video, including supported embedded players, into the sidebar without restarting playback, or pop it out using Picture in Picture.
- Use tools provided by WebMCP-enabled websites directly in tab chat. Preview available tools and enable access for the current page or remember it for the site.
### Changed
- AI chat bubbles now default to 50% transparency.
- Pane headers use fixed rim clipping of 0.3 pt at the top and 0.8 pt at the bottom; the sliders have been removed.
### Fixed
- Expose compatible site-enabled WebMCP tools to Local AI on macOS 26.
- Center two-line results vertically in the command palette, address bar, and tab switcher.

## v0.11.2
### Added
- Insert prompt variables in AI Settings, including an optional safe text selection from the active pane.
### Changed
- AI chat can read ordinary selected page text without a prompt. Form and editor selections require approval, and password, payment, and authentication-token fields are excluded.
- Hover to select a result in the tab switcher, command palette, or address bar, then click to activate it.

## v0.11.1
### Added
- Close all other tabs, or all tabs above or below a sidebar tab, from its context menu.
### Fixed
- Ignore fuzzy address-bar matches inside hashes and opaque URL tokens; search them with eight or more consecutive characters.

## v0.11.0
### Added
- Switch tabs in most-recently-used order with Control-Tab and Control-Shift-Tab. Holding Control shows a switcher of recent tabs; press Tab to move through it, click a tab, or release Control to switch.
- Hover over a sidebar tab for one second to preview its panes, then move across tabs for instant previews. Cached web previews survive restarts in regular windows.
- Clear cookies, caches, website storage, and browsing history for the current site from its pane menu.

## v0.10.7
### Added
- Label sidebar favorites from their context menu and drag tiles to rearrange them.

## v0.10.6
### Fixed
- The mini player uses the updated page title when a video changes before its media metadata catches up.

## v0.10.5
### Added
- Choose Bend, Safari, or a custom user agent in Development settings.

## v0.10.4
### Added
- After a TLS connection failure, choose Proceed without TLS to open the site over HTTP and remember that host and port.
### Changed
- Restored windows show the sidebar and pane layout before WebKit starts loading pages.
- Dragging a pane over the sidebar now follows the pointer freely, like dragging a tab.

## v0.10.3
### Changed
- Drag a pane between sidebar tabs to preview its live page and insert it there. Drag it back to its original tab to restore the split before releasing.
### Fixed
- Keep the URL visible beneath long page titles in address-bar suggestions.
- Find and autocomplete visited www. addresses by typing the hostname without www., while opening the original URL.
- Keep matching history suggestions first when typing the first dot of a hostname.

## v0.10.2
### Added
- Open tabs and panes keep their Back and Forward history when you quit and reopen Bend.
### Changed
- Search unknown domain suffixes by default and visit recognized domains, IP addresses, and localhost subdomains.
- Rank slash-separated address-bar abbreviations by matching hostname and path components in order.
- Show the first site domain in the toolbar faster after launch.
### Fixed
- Reopening a conversation with an invalid pane layout now reports an error and preserves the saved chat.
- Keep the typed domain selected in the address bar and filter out history matches from unrelated titles and paths.
- Dragging past a hover-opened tab gives you 500 ms to reach its canvas before focus returns to the dragged tab. Dropping back into the sidebar reorder area restores focus immediately.
- Reopening a closed tab or pane with Command-Shift-T restores its Back and Forward history.

## v0.10.1
### Fixed
- Fixed a crash when AI chat displayed a formula in a new or reopened conversation.

## v0.10.0
### Added
- AI chat typesets inline and display math in prose, leaves code samples untouched, and preserves the original LaTeX when copied.
- Choose reasoning effort and Fast mode for supported AI models in chat, and set per-model defaults in Settings.
- Customize keyboard shortcuts in Settings and copy the current page URL with Option-Command-C. Tab context menus show assigned shortcuts and can return a pinned tab to its saved URL.
### Changed
- Find link behavior under Navigation and memory controls under General. Keep-awake exceptions cover the entered hostname and its subdomains.
- Bend opens tabs while saved history loads in the background, keeps visits made during startup, and reuses its search index for faster address bar suggestions.
- Sidebar tabs now follow the pointer while dragging, and neighboring tabs slide aside to show the new order.
### Fixed
- Settings opens in a separate window for smoother dragging in a regular browser window.
- Maximized panes stay maximized when switching tabs or restarting Bend, and the highlighted toolbar button restores the split layout. Pinned tabs and panes use the same accent color.
- Chat recognizes a saved AI Gateway connection on launch without requiring a provider switch in Settings.

## v0.9.0
### Added
- Added an experimental “Sleep inactive panes” switch in Development settings. Eligible background pages release memory after 30 minutes of inactivity under normal conditions and reload when revisited. The switch is off by default.
### Changed
- Render Markdown release notes natively in the app update dialog.
### Fixed
- Open Settings as a sheet sliding down from the browser, keeping fullscreen in the current Space and preserving traffic-light close controls.

## v0.8.4
### Added
- Back can close link-opened tabs and panes at the beginning of their history and return to their origin. Enabled by default, with separate toggles in Settings → UI → Links.
### Fixed
- Align left-side chat toolbar buttons with the traffic lights and remove unused traffic-light spacing from adjacent pane headers.
- Smooth chat opening and closing by sliding pane titles into position and fading chat toolbar controls out before they overlap the expanding page.
- Smoothly slide pane titles and sidebar controls when showing or hiding the sidebar.

## v0.8.3
### Fixed
- Switch to newly opened tabs when clicking ordinary new-window links, while keeping modifier-click tabs in the background.

## v0.8.2
### Fixed
- Keep HTTPS certificate inspection available when WebKit omits the loaded page’s server trust, including on x.com.
- Filter weak fuzzy address suggestions, prefer complete fuzzy address matches over matching prefixes with extra suffixes, and show cached favicons in address suggestions and browsing history.

## v0.8.1
### Fixed
- Match IPv4-like address input against visited IP address prefixes instead of unrelated numbers in page titles or URLs.
- Keep favorites and sidebar controls at their normal width after closing the last regular tab, including after restarting Bend.

## v0.8.0
### Added
- Find visited pages with editor-style fuzzy address matching: type github/jit to open github.com/1st1/jit, with matched characters highlighted and consecutive text and word boundaries ranked above scattered matches.
- Read dated release notes at bend://log, with What's New opening once after a newer version or build is installed.
- Let AI read Bend release notes and request system details or a one-time current location, with approval required before sharing system or location data.
- Show keyboard shortcuts beside command-menu actions, automatically matching their native menu bindings.
- Explain or summarize selected text locally from the command menu. Let chat read selected text or share a visible-page screenshot after approval, with a screenshot preview before sharing.
- Continue past a website certificate error after explicit confirmation, including for local routers. Sites with an accepted exception show a red domain menu and a Not Secure explanation.
- Configure Enter, Command-Enter, Option-Enter, and Shift-Enter independently in Settings → AI. Enter and Command-Enter send by default; Option-Enter and Shift-Enter insert a new line.
- Choose Local in the model selector for on-device Apple Intelligence chat with browser tools, and summarize pages from the Command-Shift-P menu without sending page content to the cloud.
### Changed
- Disable extension actions and content access on native bend:// pages while keeping extensions available on websites.
### Fixed
- Keep pane frames and headers fixed when scrolling empty pages; scroll only the page contents.
- Keep webpage selections, including images, selected when moving focus to chat and typing a message.

## v0.7.0
### Added
- Add website file uploads, camera and microphone capture controls, and per-site camera, microphone, and location blocking.
- Toggle the active tab’s chat with Command-Shift-C.
### Changed
- Remember website camera, microphone, and location permissions, manage Ask/Allow/Block in Websites settings, hide unavailable passkey settings, and provide compact searchable site controls with certificate inspection, domain labels, and extension actions.
- Reduce sidebar spacing above and below favorite tiles.
### Fixed
- Restore camera and microphone access for video calls and other website media capture.
- Keep embedded website permissions separate from their parent sites and immediately stop camera or microphone capture when access is blocked.

## v0.6.0
### Added
- Chat with AI about the current tab's panes in a resizable sidebar, with streaming Markdown, clickable citations, web search, and expandable tool details.
- Sign in with an OpenAI account to use your ChatGPT plan, or connect with an OpenAI, Anthropic, or Vercel AI Gateway API key. Choose models, test connections, and customize the system prompt in Settings.
- Let AI read pages, open and navigate panes, click controls, and fill ordinary fields, with individual tool switches and action approval buttons in chat.
- Search saved AI conversations and restore their messages and pane layouts. Chat visibility and panel width persist across restarts.
- Selectively clear browsing history, AI chats, download records, cache, and site data from Privacy settings.
- Choose Google, DuckDuckGo, Kagi, or a custom search URL as the default search engine.
- Return panes to their original pinned URL from the pane header or command popup.
- Configure shared glass style, tint, and darkening for the media player and AI chat input, plus transparency for both user and assistant bubbles, in UI settings.
### Changed
- Use Enter for a chat newline and Command-Enter to send. Escape stops a response; Up and Down recall previous prompts when the input is empty, and Escape clears a recalled prompt.
- Float the frosted chat input and media controls over scrolling content, fade messages and tabs beneath their toolbars, and center a compact glass Latest button in chat.
- Keep both chat bubble types within 90% of the transcript width, use dark-grey assistant bubbles, and preserve native text styling when recalling prompts.
- Present Settings as a modal window with Escape and Command-W dismissal. Account sign-in opens in an interactive Bend WebKit popup above Settings.
- Hide the pane zoom button in single-pane tabs.
### Fixed
- Keep fitting panes visible when space runs out and offer to move overflowing panes into separate tabs without reloading them.
- Open link-created tabs in the background and return to their surviving origin when closed.
- Open chat links in the tab's designated link pane or sole remaining pane when a cited pane no longer exists, and label AI Chat History tabs correctly.
- Keep chat controls and input spacing aligned on either sidebar side, focus chat immediately, and switch instantly between tabs with and without chat.
- Prevent a crash when closing a tab with active AI chat and extensions.
- Use bend URLs and friendly names for native pages while preserving compatibility with legacy browse URLs.
### Security
- Keep AI unavailable in private windows, require explicit approval for browser actions, and exclude editable drafts and sensitive fields from page reads and filling.
- Bound untrusted AI counters and outputs, validate OAuth callbacks and signed identity claims, and release malformed or stalled loopback connections.

## v0.5.0
### Added
- Use Command-Shift-P to search tab and pane actions, and duplicate complete tabs from the command popup or tab context menu.
- Use the native macOS Dock animation and progress reporting for downloads.
- Add website security controls for fraudulent-site warnings, JavaScript, HTTP warnings, and cookie blocking, plus website data management. JavaScript changes take effect on the next navigation.
- Add Privacy settings for tracking prevention, Apple Pay disclosure, and ad measurement. Ad measurement is off by default; additional WebKit privacy protections are enabled.
- Install Mouse Gestures for Safari in Bend, with an App Store handoff when needed, and use its default new-tab gesture.
### Changed
- Check for Bend updates hourly and on launch when the last check was at least ten minutes ago.
- Explain extension permissions in a readable dialog with website access, extension icons, and expandable technical details.
### Fixed
- Preserve the reusable Command-click destination when duplicating a tab, including after restarting the browser.
- Remind users how to connect Bend to the 1Password desktop app in extension settings.

## v0.4.0
### Added
- Open 1Password and Dark Reader settings directly from their cards in Extensions settings.
- Print the focused web page with Command-P or File → Print, using the native macOS print dialog and PDF options.
### Changed
- Refine the address popup with native Liquid Glass, a compact search field, lighter result typography, and subtler shortcut hints.
- Show Open Link in New Tab first in the right-click link menu, and open it in the background without switching away from the current page.
### Fixed
- Use paired macOS selection colors for address autocomplete and selected suggestions, retaining full text contrast on selected rows.
- Open Foxy Gestures settings by supplying browser information and handling unavailable Firefox settings and permission checks. Explain the remaining limitation on default right-button gestures.
- Share cookies and website data across tabs and panes within each private window, keeping separate private windows isolated and clearing their data on closure.
### Known limitations
- WebKit may finish loading extension request-blocking rules after the initial page navigation.

## v0.3.0
### Added
- Choose whether the sidebar docks on the left or right in UI settings.
- Check for new Bend releases and offer an update button, with verified downloads, installation, and relaunch through Sparkle.
### Changed
- Keep untouched panes evenly sized when opening or moving panes, while preserving manually resized layouts.
- Show centered stacked favicons for multi-pane tabs, with the active pane in front. Round favicon corners in tabs and pane titles.
- Center stacked favicons vertically and quickly fade them when switching panes or adding a pane.
### Fixed
- Keep website favicons across browser restarts without loading background tabs. Private browsing icons remain in memory only.
- Show the packaged app version in About Bend instead of the old prototype label.
- Keep the Settings sidebar fixed in width when SwiftUI resets its native layout constraints.

## v0.2.0
### Added
- Show the page URL when hovering its pane title.
- Private windows with Command-Shift-N, temporary history, isolated cookies and website storage for each pane, and per-extension private browsing permissions. Extension pages and popups are unavailable in private windows to keep website cookies isolated.
- Customize Option-click link destinations and open links in a new pane, tab, or window from the context menu.
- Show hidden-tab counts in small pills at the sidebar scroll edges.
### Changed
- Match favorite buttons to tab corners, hover backgrounds, and selected glass styling.
### Fixed
- Avoid unnecessary URL preview truncation and stale title URLs when hovering page links.
- Activate the browser when clicking a pane title in an inactive window.
- Preserve native window focus when clicking pane titles without interrupting pane dragging.
- Fade partially scrolled sidebar tabs smoothly at both edges, including beneath favorites.
- Honor the configured Option-click link destination on macOS 26 instead of WebKit’s default download action.
- Keep short notification sounds out of the media player; show unknown-duration and live playback after seven seconds.
- Retry favicon loading when in-page navigation changes the URL during an icon request.

## v0.1.1
### Changed
- Bend now requires macOS 26 or later, with Liquid Glass and extension support available on every supported macOS version.
### Fixed
- Prevent native extension connections from stalling background work on Macs with limited CPU resources.

## v0.1.0

Initial prototype baseline. Detailed change tracking begins with the next release.
