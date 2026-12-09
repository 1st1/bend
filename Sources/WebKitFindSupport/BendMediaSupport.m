#import "BendMediaSupport.h"
#import <objc/runtime.h>

@protocol BendMediaSPI
- (BOOL)_isPlayingAudio;
- (BOOL)_hasActiveNowPlayingSession;
- (void)_nowPlayingMediaTitleAndArtist:(void (^)(NSString *, NSString *))reply;
- (void)_playPredominantOrNowPlayingMediaSession:(void (^)(BOOL))reply;
- (void)_pauseNowPlayingMediaSession:(void (^)(BOOL))reply;
@end

// Compare the actual method with our typed declaration before messaging WebKit.
static BOOL supports(WKWebView *web, SEL selector) {
    if (![web respondsToSelector:selector]) return NO;
    Method m = class_getInstanceMethod(object_getClass(web), selector);
    const char *expected = protocol_getMethodDescription(@protocol(BendMediaSPI), selector, YES, YES).types;
    return m && expected && !strcmp(method_getTypeEncoding(m), expected);
}

@implementation BendMediaSupport {
    __weak WKWebView *_web;
    void (^_changed)(void);
    NSMutableArray<NSString *> *_keys;
}
static char observation;
- (instancetype)initWithWebView:(WKWebView *)webView changed:(void (^)(void))changed {
    if (!(self = [super init])) return nil;
    if (!supports(webView, @selector(_playPredominantOrNowPlayingMediaSession:))
        || !supports(webView, @selector(_pauseNowPlayingMediaSession:))) return nil;
    _web = webView;
    _changed = [changed copy];
    _keys = [NSMutableArray array];
    for (NSString *key in @[@"_isPlayingAudio", @"_hasActiveNowPlayingSession"]) {
        if (!supports(webView, NSSelectorFromString(key))) continue;
        @try {
            [webView addObserver:self forKeyPath:key options:0 context:&observation];
            [_keys addObject:key];
        } @catch (NSException *exception) { /* Optional KVO on system WebKit. */ }
    }
    if (!_keys.count) return nil;
    return self;
}
- (BOOL)audible {
    WKWebView *web = _web;
    @try { return [_keys containsObject:@"_isPlayingAudio"] && supports(web, @selector(_isPlayingAudio))
        && [(id<BendMediaSPI>)web _isPlayingAudio]; } @catch (NSException *exception) { return NO; }
}
- (BOOL)nowPlaying {
    WKWebView *web = _web;
    @try { return [_keys containsObject:@"_hasActiveNowPlayingSession"] && supports(web, @selector(_hasActiveNowPlayingSession))
        && [(id<BendMediaSPI>)web _hasActiveNowPlayingSession]; } @catch (NSException *exception) { return NO; }
}
- (void)observeValueForKeyPath:(NSString *)key ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
    if (context != &observation) { [super observeValueForKeyPath:key ofObject:object change:change context:context]; return; }
    if ([NSThread isMainThread]) {
        if (_changed && object == _web) _changed();
    } else {
        dispatch_async(dispatch_get_main_queue(), ^{ if (self->_changed && object == self->_web) self->_changed(); });
    }
}
- (void)invalidate {
    _changed = nil;
    for (NSString *key in _keys) {
        @try { [_web removeObserver:self forKeyPath:key context:&observation]; } @catch (NSException *exception) {}
    }
    [_keys removeAllObjects];
    _web = nil;
}
- (void)dealloc { [self invalidate]; }
- (void)readMetadata:(void (^)(NSString *, NSString *))reply {
    WKWebView *web = _web;
    if (supports(web, @selector(_nowPlayingMediaTitleAndArtist:))) {
        @try {
            [(id<BendMediaSPI>)web _nowPlayingMediaTitleAndArtist:^(NSString *title, NSString *artist) {
                reply([title isKindOfClass:NSString.class] ? title : nil, [artist isKindOfClass:NSString.class] ? artist : nil);
            }];
            return;
        } @catch (NSException *exception) { /* Suspended web view. */ }
    }
    reply(nil, nil);
}
- (void)setPlaying:(BOOL)playing reply:(void (^)(BOOL))reply {
    WKWebView *web = _web;
    SEL selector = playing ? @selector(_playPredominantOrNowPlayingMediaSession:) : @selector(_pauseNowPlayingMediaSession:);
    if (supports(web, selector)) {
        @try {
            if (playing) [(id<BendMediaSPI>)web _playPredominantOrNowPlayingMediaSession:reply];
            else [(id<BendMediaSPI>)web _pauseNowPlayingMediaSession:reply];
            return;
        } @catch (NSException *exception) {}
    }
    reply(NO);
}
@end
