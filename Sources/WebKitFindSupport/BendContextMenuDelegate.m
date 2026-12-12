#import "BendContextMenuDelegate.h"
#import <objc/runtime.h>

// Selectors from WebKit's _WKContextMenuElementInfo and _WKHitTestResult.
// No dependency on private class symbols; leave the native menu intact if absent.
@interface NSObject (BendMenuElement)
@property (nonatomic, readonly) id hitTestResult;
@property (nonatomic, readonly) NSURL *absoluteLinkURL;
@property (nonatomic, readonly) WKFrameInfo *frameInfo;
@property (nonatomic, readonly) BOOL allowsFollowingLink;
@end

@implementation BendContextMenuDelegate
- (BOOL)respondsToSelector:(SEL)selector
{
    if (selector == @selector(_webView:mouseDidMoveOverElement:withFlags:userInfo:)) {
        // WebKit asks the UI delegate which callbacks it implements. Advertise
        // hover only when this runtime declares the same callback ABI we built.
        static BOOL supported;
        static dispatch_once_t once;
        dispatch_once(&once, ^{
            Protocol *protocol = objc_getProtocol("WKUIDelegatePrivate");
            if (!protocol) return;
            struct objc_method_description callback = protocol_getMethodDescription(protocol, selector, NO, YES);
            Method local = class_getInstanceMethod(BendContextMenuDelegate.class, selector);
            Class hitClass = NSClassFromString(@"_WKHitTestResult");
            Method getter = class_getInstanceMethod(hitClass, @selector(absoluteLinkURL));
            if (!callback.types || !local || !getter) return;
            char result[8] = {};
            method_getReturnType(getter, result, sizeof(result));
            supported = strcmp(callback.types, method_getTypeEncoding(local)) == 0
                && method_getNumberOfArguments(getter) == 2 && result[0] == '@';
        });
        return supported;
    }
    return [super respondsToSelector:selector];
}

- (void)_webView:(WKWebView *)webView mouseDidMoveOverElement:(id)hit
       withFlags:(NSEventModifierFlags)flags userInfo:(id)userInfo
{
    if (![NSThread isMainThread] || ![webView isKindOfClass:WKWebView.class] || ![self respondsToSelector:_cmd]) return;
    NSURL *url = nil;
    if ([hit isKindOfClass:NSClassFromString(@"_WKHitTestResult")] && [hit respondsToSelector:@selector(absoluteLinkURL)]) {
        id value = [hit absoluteLinkURL];
        if ([value isKindOfClass:NSURL.class]) url = value;
    }
    [self webView:webView didHoverLink:url];
}

- (void)webView:(WKWebView *)webView didHoverLink:(NSURL *)url {}

- (void)_webView:(WKWebView *)webView getContextMenuFromProposedMenu:(NSMenu *)menu
     forElement:(id)element userInfo:(id)userInfo completionHandler:(void (^)(NSMenu *))completion
{
    id hit = [element respondsToSelector:@selector(hitTestResult)] ? [element hitTestResult] : nil;
    WKFrameInfo *frame = [hit respondsToSelector:@selector(frameInfo)] ? [hit frameInfo] : nil;
    menu = [self contextMenu:menu inWebView:webView frame:frame];
    if (!menu) { completion(nil); return; }
    if (![element respondsToSelector:@selector(hitTestResult)]
        || ![element respondsToSelector:@selector(allowsFollowingLink)] || ![element allowsFollowingLink]) {
        completion(menu);
        return;
    }
    NSURL *url = [hit respondsToSelector:@selector(absoluteLinkURL)] ? [hit absoluteLinkURL] : nil;
    if (![url isKindOfClass:NSURL.class]
        || ![@[@"http", @"https"] containsObject:url.scheme.lowercaseString]) {
        completion(menu);
        return;
    }
    completion([self contextMenu:menu forLinkURL:url fromMainFrame:frame.isMainFrame]);
}

- (NSMenu *)contextMenu:(NSMenu *)menu inWebView:(WKWebView *)webView frame:(WKFrameInfo *)frame
{
    return menu;
}

- (NSMenu *)contextMenu:(NSMenu *)menu forLinkURL:(NSURL *)url fromMainFrame:(BOOL)mainFrame
{
    return menu;
}
@end
