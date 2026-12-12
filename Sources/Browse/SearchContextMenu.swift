import AppKit
import WebKit

extension PageController {
    private final class SearchMenuTarget {
        weak var webView: WKWebView?
        let frame: WKFrameInfo?

        init(webView: WKWebView, frame: WKFrameInfo?) {
            self.webView = webView
            self.frame = frame
        }
    }

    // @lat: [[lat.md/architecture/address-entry#Search context menu]]
    override func contextMenu(_ menu: NSMenu, in webView: WKWebView, frame: WKFrameInfo?) -> NSMenu {
        guard onSearchSelection != nil,
              let item = menu.items.first(where: { $0.identifier?.rawValue == "WKMenuItemIdentifierSearchWeb" }) else { return menu }
        item.title = "Search with \(searchEngine().displayName(custom: customSearchEngine()))"
        item.target = self
        item.action = #selector(searchFromMenu(_:))
        item.representedObject = SearchMenuTarget(webView: webView, frame: frame)
        return menu
    }

    @objc private func searchFromMenu(_ item: NSMenuItem) {
        guard let target = item.representedObject as? SearchMenuTarget, let webView = target.webView else { return }
        guard let frame = target.frame else { searchSelectionFailed(in: webView); return }
        webView.evaluateJavaScript(Self.searchSelectionScript, in: frame, in: .defaultClient) { [weak self, weak webView] result in
            guard let self, let webView else { return }
            guard let text = (try? result.get()) as? String else { self.searchSelectionFailed(in: webView); return }
            let words = text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !words.isEmpty, let url = self.searchEngine().searchURL(for: words, custom: self.customSearchEngine()) else {
                self.searchSelectionFailed(in: webView)
                return
            }
            self.onSearchSelection?(url.absoluteString)
        }
    }

    private func searchSelectionFailed(in webView: WKWebView) {
        let alert = NSAlert()
        alert.messageText = "Couldn’t search the selection"
        alert.informativeText = "Select the text again and try searching."
        if let window = webView.window { alert.beginSheetModal(for: window, completionHandler: nil) }
        else { NSSound.beep() }
    }

    private static let searchSelectionScript = """
    (() => {
        const el = document.activeElement;
        if (el && el.tagName === 'INPUT' && el.type === 'password') return '';
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
            try {
                if (typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number' && el.selectionEnd > el.selectionStart)
                    return el.value.slice(el.selectionStart, el.selectionEnd);
            } catch (_) {}
        }
        return document.getSelection()?.toString() ?? '';
    })()
    """
}
