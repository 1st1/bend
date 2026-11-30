import AppKit
import Combine
import WebKit

@MainActor
final class UserAgentPreferences: ObservableObject {
    enum Mode: String, CaseIterable {
        case bend, safari, custom

        var label: String {
            switch self {
            case .bend: "Bend (Safari compatible)"
            case .safari: "Safari"
            case .custom: "Custom"
            }
        }
    }

    static let shared = UserAgentPreferences(defaults: AppProfile.current.defaults)
    private let defaults: UserDefaults
    @Published var mode: Mode { didSet { defaults.set(mode.rawValue, forKey: "UserAgentMode") } }
    @Published var custom: String { didSet { defaults.set(custom, forKey: "CustomUserAgent") } }

    init(defaults: UserDefaults) {
        self.defaults = defaults
        mode = Mode(rawValue: defaults.string(forKey: "UserAgentMode") ?? "") ?? .bend
        custom = defaults.string(forKey: "CustomUserAgent") ?? ""
    }

    static let safariProduct: String = {
        let version = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Safari")
            .flatMap { Bundle(url: $0)?.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String }
            .map { $0.split(separator: ".").prefix(2).joined(separator: ".") } ?? "17.0"
        return "Version/\(version) Safari/605.1.15"
    }()

    func bind(to view: WKWebView) -> AnyCancellable {
        $mode.combineLatest($custom).map { mode, custom -> String? in
            switch mode {
            case .bend: return nil // Use WebKit's configured Bend user agent.
            case .safari:
                return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) \(Self.safariProduct)"
            case .custom:
                let value = custom.trimmingCharacters(in: .whitespaces)
                guard !value.isEmpty, value.utf8.allSatisfy({ (32...126).contains($0) }) else { return nil }
                return value
            }
        }.removeDuplicates().sink { [weak view] value in
            if view?.customUserAgent != value { view?.customUserAgent = value }
        }
    }
}
