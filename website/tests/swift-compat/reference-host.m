#import <AppKit/AppKit.h>

// The host owns the normal AppKit event loop (including tracking and hover);
// the actual window, data fixture and recorder all live in BrowseTests.
int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc != 2) return 2;
        NSApplication *app = [NSApplication sharedApplication];
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        NSError *error = nil;
        NSBundle *tests = [NSBundle bundleWithPath:@(argv[1])];
        if (![tests loadAndReturnError:&error]) {
            NSLog(@"Could not load BrowseTests: %@", error); return 1;
        }
        Class recorder = NSClassFromString(@"BendWebsiteRecorder");
        if (![recorder respondsToSelector:@selector(start)]) return 1;
        dispatch_async(dispatch_get_main_queue(), ^{
            [recorder performSelector:@selector(start)];
        });
        [app run];
        return 1; // Only the recorder can signal success.
    }
}
