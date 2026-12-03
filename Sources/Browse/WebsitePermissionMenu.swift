import SwiftUI
import WebKit
import BrowseCore

private typealias MenuState<Value> = SwiftUI.State<Value>

struct WebsitePermissionMenu: View {
    @ObservedObject var page: PageController
    @ObservedObject var settings: WebsiteSettingsStore
    let extensions: ExtensionManager
    let pageID: UUID
    let clearWebsiteData: (URL, WKWebsiteDataStore) async -> Void
    @MenuState private var removalURL: URL?
    let showExtensionSettings: () -> Void
    private var capturing: Bool { page.cameraCaptureState != .none || page.microphoneCaptureState != .none }
    private var isHTTP: Bool { !page.isStartPage && page.committedSiteURL?.scheme?.lowercased() == "http" }
    private var securityLabel: String? {
        if isHTTP { return "Not Secure — HTTP" }
        return page.usesCertificateException ? "Not Secure" : nil
    }

    var body: some View {
        Menu {
            if !page.isStartPage, let url = page.committedSiteURL, let origin = WebsitePermission.origin(for: url) {
                Text(origin)
                if isHTTP {
                    Text("Not Secure — HTTP")
                    Text("The connection to this website is not encrypted.")
                } else if page.usesCertificateException {
                    Text("Not Secure")
                    Text("You chose to trust a certificate Bend could not verify.")
                    Text("This website’s identity cannot be confirmed.")
                } else {
                    Text(url.scheme == "https" ? (page.webView.hasOnlySecureContent ? "HTTPS connection" : "Some content is not secure") : "Connection is not encrypted")
                }
                if url.scheme?.lowercased() == "https" {
                    Button("View HTTPS Certificates…") { page.showCertificates() }
                        .disabled(page.certificateTrust == nil)
                }
                Divider()
                ForEach(WebsitePermission.allCases, id: \.self) { permission in
                    Picker(permission.title, selection: Binding(
                        get: { settings.values.permission(permission, for: origin) },
                        set: { settings.setPermission($0, permission: permission, origin: origin) })) {
                            ForEach(WebsitePermissionChoice.allCases, id: \.self) { choice in
                                Text(choice.title).tag(choice)
                            }
                        }
                }
                if capturing {
                    Divider()
                    if page.cameraCaptureState != .none { Text(page.cameraCaptureState == .active ? "Camera in use" : "Camera paused") }
                    if page.microphoneCaptureState != .none { Text(page.microphoneCaptureState == .active ? "Microphone in use" : "Microphone paused") }
                    Button("Stop Camera and Microphone") { page.stopCapture() }
                }
                Divider()
                Button("Clear Website Data and History…") { removalURL = url }
                Divider()
            }
            PaneExtensionsMenu(manager: extensions, pageID: pageID, showSettings: showExtensionSettings)
        } label: {
            HStack(spacing: 5) {
                Image(systemName: capturing ? (page.cameraCaptureState != .none ? "video.fill" : "mic.fill") : "slider.horizontal.3")
                Text(page.isStartPage ? page.address : (page.committedSiteURL.flatMap(SiteDisplayDomain.label) ?? "Page")).lineLimit(1).truncationMode(.head)
                    .frame(maxWidth: 220)
            }
        }
        .menuStyle(.button)
        .buttonStyle(ChromeButtonStyle(pill: true, foregroundColor: securityLabel != nil ? .red : nil))
        .menuIndicator(.hidden)
        .disabled(page.isStartPage)
        .fixedSize()
        .alert("Clear website data and history?", isPresented: Binding(
            get: { removalURL != nil }, set: { if !$0 { removalURL = nil } }), presenting: removalURL) { url in
                Button("Cancel", role: .cancel) {}
                Button("Clear", role: .destructive) {
                    let dataStore = page.webView.configuration.websiteDataStore
                    Task { await clearWebsiteData(url, dataStore) }
                }
            } message: { url in
                Text("Remove cookies, storage, caches, and browsing history for \(SiteDisplayDomain.label(for: url) ?? url.absoluteString) and its subdomains? This may sign you out.")
            }
        .help((page.isStartPage ? page.address : (page.committedSiteURL.flatMap(WebsitePermission.origin) ?? "Page")) + " — " + (capturing ? "Camera or microphone in use — website permissions" : "Website permissions"))
        .accessibilityLabel([securityLabel, capturing ? "Capture controls and website permissions" : "Website permissions"]
            .compactMap { $0 }.joined(separator: " — "))
    }
}
