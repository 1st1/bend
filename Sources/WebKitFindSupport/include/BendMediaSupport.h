#import <WebKit/WebKit.h>

NS_ASSUME_NONNULL_BEGIN
/// Pane-level WebKit SPI. No private headers or class symbols are linked.
NS_SWIFT_UI_ACTOR
@interface BendMediaSupport : NSObject
- (nullable instancetype)initWithWebView:(WKWebView *)webView changed:(void (^)(void))changed;
@property (nonatomic, readonly) BOOL audible;
@property (nonatomic, readonly) BOOL nowPlaying;
- (void)invalidate;
- (void)readMetadata:(void (^)(NSString * _Nullable, NSString * _Nullable))reply NS_SWIFT_DISABLE_ASYNC;
- (void)setPlaying:(BOOL)playing reply:(void (^)(BOOL))reply NS_SWIFT_DISABLE_ASYNC;
@end
NS_ASSUME_NONNULL_END
