import AppKit
import WebKit

extension PageController {
    // @lat: [[lat.md/architecture/web-pages#Website context menus]]
    override func contextMenu(_ menu: NSMenu, in webView: WKWebView, frame: WKFrameInfo?, linkURL: URL?) -> NSMenu {
        configureSearchMenu(menu, in: webView, frame: frame)
        if let linkURL {
            configureLinkMenu(menu, forLinkURL: linkURL, fromMainFrame: frame?.isMainFrame ?? false)
        }
        return menu
    }
}
