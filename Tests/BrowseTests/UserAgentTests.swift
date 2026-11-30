import Foundation
import Testing
import WebKit
@testable import Browse

@Test @MainActor func developmentUserAgent() async throws {
    let suite = UUID().uuidString
    let defaults = try #require(UserDefaults(suiteName: suite))
    defer { defaults.removePersistentDomain(forName: suite) }
    let preferences = UserAgentPreferences(defaults: defaults)
    let server = try await ExtensionHTTPFixture.start()
    defer { server.listener.cancel() }
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    configuration.applicationNameForUserAgent = PageController.websiteApplicationName
    let web = WKWebView(frame: .zero, configuration: configuration)
    let observation = preferences.bind(to: web)
    defer { observation.cancel() }
    func loadAgent() async throws -> String {
        let url = try #require(URL(string: "http://127.0.0.1:\(server.port)/?\(UUID())"))
        web.load(URLRequest(url: url))
        for _ in 0..<200 {
            if let values = try? await web.evaluateJavaScript("[location.href, navigator.userAgent, window.requestUserAgent]") as? [String],
               values.count == 3, values[0] == url.absoluteString {
                let header = values[2].split(separator: ":", maxSplits: 1)
                #expect(header.first?.lowercased() == "user-agent")
                #expect(header.last?.trimmingCharacters(in: .whitespaces) == values[1])
                return values[1]
            }
            try await Task.sleep(for: .milliseconds(25))
        }
        throw URLError(.timedOut)
    }
    let bend = try await loadAgent()
    #expect(bend.hasSuffix(" Bend/0.1"))
    preferences.mode = .safari
    let safari = try await loadAgent()
    #expect(safari.hasSuffix(UserAgentPreferences.safariProduct) && !safari.contains("Bend/"))
    preferences.custom = "TestBrowser/2.0"
    preferences.mode = .custom
    #expect(try await loadAgent() == "TestBrowser/2.0")
    let restored = UserAgentPreferences(defaults: defaults)
    #expect(restored.mode == .custom && restored.custom == "TestBrowser/2.0")
    preferences.custom = ""
    #expect(try await loadAgent() == bend)
}
