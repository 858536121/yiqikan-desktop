#import <UIKit/UIKit.h>
#import <MediaPlayer/MediaPlayer.h>
#import <AVFoundation/AVFoundation.h>
#import <WebKit/WebKit.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <TargetConditionals.h>
#import <objc/runtime.h>

static void *YiqikanPlayerVolumeContext = &YiqikanPlayerVolumeContext;
static void *YiqikanPlayerVolumeSliderContext = &YiqikanPlayerVolumeSliderContext;
static BOOL sYiqikanPlayerFullscreen = NO;
static BOOL (*sOrigVCHome)(id, SEL) = NULL;
static BOOL (*sOrigRNSHome)(id, SEL) = NULL;
static UIRectEdge (*sOrigVCEdges)(id, SEL) = NULL;

static BOOL YiqikanVCHomeIndicatorAutoHidden(id self, SEL _cmd) {
  if (sYiqikanPlayerFullscreen) return YES;
  return sOrigVCHome ? sOrigVCHome(self, _cmd) : NO;
}

static BOOL YiqikanRNSHomeIndicatorAutoHidden(id self, SEL _cmd) {
  if (sYiqikanPlayerFullscreen) return YES;
  return sOrigRNSHome ? sOrigRNSHome(self, _cmd) : NO;
}

static UIRectEdge YiqikanVCEdgesDeferringSystemGestures(id self, SEL _cmd) {
  if (sYiqikanPlayerFullscreen) return UIRectEdgeAll;
  return sOrigVCEdges ? sOrigVCEdges(self, _cmd) : UIRectEdgeNone;
}

static void YiqikanInstallFullscreenSwizzle(void) {
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    Class vcClass = UIViewController.class;
    Method origHome = class_getInstanceMethod(vcClass, @selector(prefersHomeIndicatorAutoHidden));
    if (origHome) {
      sOrigVCHome = (BOOL (*)(id, SEL))method_getImplementation(origHome);
      method_setImplementation(origHome, (IMP)YiqikanVCHomeIndicatorAutoHidden);
    }

    // react-native-screens overrides prefersHomeIndicatorAutoHidden on RNSScreen without calling super.
    Class rnsClass = NSClassFromString(@"RNSScreen");
    if (rnsClass) {
      Method rnsHome = class_getInstanceMethod(rnsClass, @selector(prefersHomeIndicatorAutoHidden));
      if (rnsHome && rnsHome != origHome) {
        sOrigRNSHome = (BOOL (*)(id, SEL))method_getImplementation(rnsHome);
        method_setImplementation(rnsHome, (IMP)YiqikanRNSHomeIndicatorAutoHidden);
      }
    }

    Method origEdges = class_getInstanceMethod(vcClass, @selector(preferredScreenEdgesDeferringSystemGestures));
    if (origEdges) {
      sOrigVCEdges = (UIRectEdge (*)(id, SEL))method_getImplementation(origEdges);
      method_setImplementation(origEdges, (IMP)YiqikanVCEdgesDeferringSystemGestures);
    }
  });
}

static void YiqikanRefreshFullscreenSystemUI(UIViewController *controller) {
  if (!controller) return;
  [controller setNeedsUpdateOfHomeIndicatorAutoHidden];
  [controller setNeedsUpdateOfScreenEdgesDeferringSystemGestures];
  for (UIViewController *child in controller.childViewControllers) {
    YiqikanRefreshFullscreenSystemUI(child);
  }
  if (controller.presentedViewController && !controller.presentedViewController.isBeingDismissed) {
    YiqikanRefreshFullscreenSystemUI(controller.presentedViewController);
  }
}

// Screen ownership is native so an interruption restores brightness even when
// the JS thread is suspended. This module never activates/configures audio.
@interface YiqikanPlayerDevice : RCTEventEmitter <RCTBridgeModule>
@end

@implementation YiqikanPlayerDevice {
  NSNumber *_session;
  CGFloat _restoreBrightness;
  CGFloat _writtenBrightness;
  BOOL _hasWrittenBrightness;
  MPVolumeView *_volumeView;
  UISlider *_volumeSlider;
  MPVolumeView *_volumeReadView;
  UISlider *_volumeReadSlider;
  BOOL _observingVolume;
  BOOL _hasListeners;
  NSUInteger _revision;
}
RCT_EXPORT_MODULE(YiqikanPlayerDevice)
+ (BOOL)requiresMainQueueSetup { return YES; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }
- (NSArray<NSString *> *)supportedEvents { return @[@"YiqikanPlayerDeviceChanged"]; }
- (void)startObserving { _hasListeners = YES; }
- (void)stopObserving { _hasListeners = NO; }

- (instancetype)init {
  if ((self = [super init])) {
    NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
    [center addObserver:self selector:@selector(interrupted:) name:UIApplicationWillResignActiveNotification object:nil];
    [center addObserver:self selector:@selector(brightnessChanged:) name:UIScreenBrightnessDidChangeNotification object:nil];
    [center addObserver:self selector:@selector(routeChanged:) name:AVAudioSessionRouteChangeNotification object:nil];
  }
  return self;
}
- (void)dealloc {
  [NSNotificationCenter.defaultCenter removeObserver:self];
  [self stopVolumeObservation];
}
- (void)invalidate {
  [super invalidate];
  dispatch_async(dispatch_get_main_queue(), ^{
    [self applyFullscreen:NO];
    [self finish];
  });
}
- (void)interrupted:(NSNotification *)notification { [self finish]; }
- (void)stopVolumeObservation {
  if (_volumeReadSlider) {
    [_volumeReadSlider removeObserver:self forKeyPath:@"value" context:YiqikanPlayerVolumeSliderContext];
    _volumeReadSlider = nil;
  }
  if (!_observingVolume) return;
  [AVAudioSession.sharedInstance removeObserver:self forKeyPath:@"outputVolume" context:YiqikanPlayerVolumeContext];
  _observingVolume = NO;
}
- (void)publishState {
  if (_session && _hasListeners)
    [self sendEventWithName:@"YiqikanPlayerDeviceChanged" body:@{ @"token": _session, @"state": [self snapshot] }];
}
- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
  if (context != YiqikanPlayerVolumeContext && context != YiqikanPlayerVolumeSliderContext) {
    [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
    return;
  }
  // KVO may arrive off-main. Read a fresh snapshot on the write/read queue;
  // never carry a captured value or token across session teardown.
  dispatch_async(dispatch_get_main_queue(), ^{
    [self publishState];
  });
}
- (void)routeChanged:(NSNotification *)notification {
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!self->_session) return;
    [self prepareVolumeView];
    [self publishState];
  });
}
- (void)brightnessChanged:(NSNotification *)notification {
  if (!_session) return;
  CGFloat value = UIScreen.mainScreen.brightness;
  // A control-center/device adjustment becomes the new restoration baseline.
  if (!_hasWrittenBrightness || fabs(value - _writtenBrightness) > .015) {
    _restoreBrightness = value;
    _hasWrittenBrightness = NO;
  }
}
- (UIWindow *)activeWindow {
  for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
    if (scene.activationState != UISceneActivationStateForegroundActive || ![scene isKindOfClass:UIWindowScene.class]) continue;
    for (UIWindow *window in ((UIWindowScene *)scene).windows) if (window.isKeyWindow) return window;
  }
  return nil;
}
- (void)prepareVolumeView {
  if (!_session) return;
#if !TARGET_OS_SIMULATOR
  UIWindow *window = [self activeWindow];
  if (!window) return;
  if (!_volumeView) {
    // Use the system volume control's public UISlider; never private volume
    // selectors or AudioSession setters. Keep it attached to the active window.
    _volumeView = [[MPVolumeView alloc] initWithFrame:CGRectMake(-200, -200, 120, 30)];
    _volumeView.userInteractionEnabled = NO;
    _volumeView.accessibilityElementsHidden = YES;
    // WebKit can own playback in a different process, leaving this process's
    // AVAudioSession.outputVolume stale. Use a second system control for readback;
    // the write slider's value can optimistically echo a request before it lands.
    _volumeReadView = [[MPVolumeView alloc] initWithFrame:CGRectMake(-200, -240, 120, 30)];
    _volumeReadView.userInteractionEnabled = NO;
    _volumeReadView.accessibilityElementsHidden = YES;
  }
  if (_volumeView.superview != window) [window addSubview:_volumeView];
  if (_volumeReadView.superview != window) [window addSubview:_volumeReadView];
  [_volumeView layoutIfNeeded];
  [_volumeReadView layoutIfNeeded];
  _volumeSlider = nil;
  for (UIView *child in _volumeView.subviews) if ([child isKindOfClass:UISlider.class]) { _volumeSlider = (UISlider *)child; break; }
  UISlider *reader = nil;
  for (UIView *child in _volumeReadView.subviews) if ([child isKindOfClass:UISlider.class]) { reader = (UISlider *)child; break; }
  if (reader != _volumeReadSlider) {
    if (_volumeReadSlider) [_volumeReadSlider removeObserver:self forKeyPath:@"value" context:YiqikanPlayerVolumeSliderContext];
    _volumeReadSlider = reader;
    [_volumeReadSlider addObserver:self forKeyPath:@"value" options:NSKeyValueObservingOptionNew context:YiqikanPlayerVolumeSliderContext];
  }
#endif
}
- (NSDictionary *)snapshot {
  AVAudioSession *audio = AVAudioSession.sharedInstance;
  NSMutableArray *ports = [NSMutableArray array];
  for (AVAudioSessionPortDescription *port in audio.currentRoute.outputs) [ports addObject:port.UID ?: port.portType];
  float volume = _volumeReadSlider && _volumeReadSlider.enabled ? _volumeReadSlider.value : audio.outputVolume;
  return @{ @"brightness": @(UIScreen.mainScreen.brightness), @"volume": @(volume),
            @"canBrightness": @(_session != nil),
            @"canVolume": @(_session != nil && _volumeSlider != nil && _volumeSlider.enabled),
            @"route": [ports componentsJoinedByString:@"|"] ?: @"", @"active": @(_session != nil), @"revision": @(++_revision) };
}
- (void)finish {
  [self stopVolumeObservation];
  if (_session && _hasWrittenBrightness && fabs(UIScreen.mainScreen.brightness - _writtenBrightness) <= .015)
    UIScreen.mainScreen.brightness = _restoreBrightness;
  _session = nil;
  _hasWrittenBrightness = NO;
  [_volumeView removeFromSuperview];
  [_volumeReadView removeFromSuperview];
  _volumeReadView = nil;
  _volumeView = nil; _volumeSlider = nil;
}
RCT_REMAP_METHOD(begin, begin:(nonnull NSNumber *)token resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  [self finish];
  if (UIApplication.sharedApplication.applicationState != UIApplicationStateActive) { reject(@"INACTIVE", @"播放器未在前台", nil); return; }
  _session = token;
  _observingVolume = YES;
  [AVAudioSession.sharedInstance addObserver:self forKeyPath:@"outputVolume" options:NSKeyValueObservingOptionNew context:YiqikanPlayerVolumeContext];
  _restoreBrightness = UIScreen.mainScreen.brightness;
  [self prepareVolumeView];
  resolve([self snapshot]);
}
RCT_REMAP_METHOD(read, read:(nonnull NSNumber *)token resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if (![_session isEqual:token]) { reject(@"EXPIRED", @"播放器控制已结束", nil); return; }
  [self prepareVolumeView];
  resolve([self snapshot]);
}
RCT_REMAP_METHOD(setBrightness, setBrightness:(nonnull NSNumber *)token value:(double)value resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if (![_session isEqual:token] || !isfinite(value)) { reject(@"EXPIRED", @"播放器控制已结束", nil); return; }
  _writtenBrightness = MAX(.05, MIN(1, value));
  _hasWrittenBrightness = YES;
  UIScreen.mainScreen.brightness = _writtenBrightness;
  resolve([self snapshot]);
}
RCT_REMAP_METHOD(setVolume, setVolume:(nonnull NSNumber *)token value:(double)value route:(NSString *)route resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  [self prepareVolumeView];
  if (![_session isEqual:token] || !isfinite(value) || !_volumeSlider || !_volumeSlider.enabled || ![route isEqual:[self snapshot][@"route"]]) {
    reject(@"UNAVAILABLE", @"请使用设备音量键调节", nil); return;
  }
  [_volumeSlider setValue:MAX(0, MIN(1, value)) animated:NO];
  [_volumeSlider sendActionsForControlEvents:UIControlEventValueChanged];
  [_volumeSlider sendActionsForControlEvents:UIControlEventTouchUpInside];
  // This snapshot may still contain the previous actual value. KVO publishes
  // the settled system output without blocking subsequent gesture writes.
  resolve([self snapshot]);
}
- (void)applyFullscreen:(BOOL)enabled {
  YiqikanInstallFullscreenSwizzle();
  sYiqikanPlayerFullscreen = enabled;
  UIWindow *window = [self activeWindow];
  if (window.rootViewController) {
    YiqikanRefreshFullscreenSystemUI(window.rootViewController);
  } else {
    for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
      if (![scene isKindOfClass:UIWindowScene.class]) continue;
      for (UIWindow *candidate in ((UIWindowScene *)scene).windows) {
        if (candidate.rootViewController) YiqikanRefreshFullscreenSystemUI(candidate.rootViewController);
      }
    }
  }
}
RCT_REMAP_METHOD(setFullscreen, setFullscreen:(BOOL)enabled resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  [self applyFullscreen:enabled];
  resolve(nil);
}
RCT_REMAP_METHOD(clearSiteDataForHost, clearSiteDataForHost:(NSString *)rawHost resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSString *host = [[rawHost stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]] lowercaseString];
  while ([host hasPrefix:@"."]) host = [host substringFromIndex:1];
  if (host.length < 3 || host.length > 253 || ![host containsString:@"."]) {
    resolve(@NO);
    return;
  }
  WKWebsiteDataStore *store = [WKWebsiteDataStore defaultDataStore];
  NSSet<NSString *> *types = [WKWebsiteDataStore allWebsiteDataTypes];
  BOOL (^matchesHost)(NSString *) = ^BOOL(NSString *candidate) {
    NSString *norm = [[candidate stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]] lowercaseString];
    while ([norm hasPrefix:@"."]) norm = [norm substringFromIndex:1];
    if (!norm.length) return NO;
    return [norm isEqualToString:host]
      || [norm hasSuffix:[@"." stringByAppendingString:host]]
      || [host hasSuffix:[@"." stringByAppendingString:norm]];
  };
  dispatch_group_t group = dispatch_group_create();
  dispatch_group_enter(group);
  [store fetchDataRecordsOfTypes:types completionHandler:^(NSArray<WKWebsiteDataRecord *> *records) {
    NSMutableArray<WKWebsiteDataRecord *> *matched = [NSMutableArray array];
    for (WKWebsiteDataRecord *record in records) {
      if (matchesHost(record.displayName)) {
        [matched addObject:record];
      }
    }
    if (matched.count > 0) {
      [store removeDataOfTypes:types forDataRecords:matched completionHandler:^{
        dispatch_group_leave(group);
      }];
    } else {
      dispatch_group_leave(group);
    }
  }];
  if (@available(iOS 11.0, *)) {
    dispatch_group_enter(group);
    [store.httpCookieStore getAllCookies:^(NSArray<NSHTTPCookie *> *cookies) {
      dispatch_group_t cookieGroup = dispatch_group_create();
      for (NSHTTPCookie *cookie in cookies) {
        if (matchesHost(cookie.domain)) {
          dispatch_group_enter(cookieGroup);
          [store.httpCookieStore deleteCookie:cookie completionHandler:^{
            dispatch_group_leave(cookieGroup);
          }];
        }
      }
      dispatch_group_notify(cookieGroup, dispatch_get_main_queue(), ^{
        dispatch_group_leave(group);
      });
    }];
  }
  dispatch_group_notify(group, dispatch_get_main_queue(), ^{
    resolve(@YES);
  });
}
RCT_EXPORT_METHOD(end:(nonnull NSNumber *)token) { if ([_session isEqual:token]) [self finish]; }
@end
