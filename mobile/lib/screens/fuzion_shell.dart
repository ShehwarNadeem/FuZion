import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'package:webview_flutter_wkwebview/webview_flutter_wkwebview.dart';

import '../config.dart';
import '../services/file_selector.dart';
import '../services/media_permissions.dart';
import '../widgets/offline_view.dart';
import '../widgets/splash_overlay.dart';

/// Main application shell hosting the live FuZion Vercel deployment inside a native WebView.
class FuZionShell extends StatefulWidget {
  const FuZionShell({super.key});

  @override
  State<FuZionShell> createState() => _FuZionShellState();
}

class _FuZionShellState extends State<FuZionShell> with WidgetsBindingObserver {
  late final WebViewController _controller;
  final Connectivity _connectivity = Connectivity();

  StreamSubscription<List<ConnectivityResult>>? _connectivitySub;
  Timer? _splashTimeout;

  bool _isInitialLoad = true;
  bool _hasError = false;
  String _errorTitle = 'You’re offline';
  String _errorMessage = 'Reconnect to the internet to see your chats and calls.';
  int _progress = 0;
  String _lastUrl = kFuZionBaseUrl;
  DateTime? _lastBackPress;
  bool _wakelockActive = false;

  Widget? _fullscreenWidget;
  OnHideCustomWidgetCallback? _hideFullscreenCallback;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _initController();
    _initConnectivityWatcher();
    _splashTimeout = Timer(const Duration(seconds: 10), () {
      if (mounted && _isInitialLoad) {
        setState(() => _isInitialLoad = false);
      }
    });
    // Ask for OS notification permission gently after the first frame.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(requestNotificationPermissionIfNeeded());
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _connectivitySub?.cancel();
    _splashTimeout?.cancel();
    if (_wakelockActive) {
      unawaited(WakelockPlus.disable());
    }
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      if (_wakelockActive) {
        _wakelockActive = false;
        unawaited(WakelockPlus.disable());
      }
    }
  }

  void _initController() {
    late final PlatformWebViewControllerCreationParams params;
    if (WebViewPlatform.instance is WebKitWebViewPlatform) {
      params = WebKitWebViewControllerCreationParams(
        allowsInlineMediaPlayback: true,
        mediaTypesRequiringUserAction: const <PlaybackMediaTypes>{},
      );
    } else {
      params = const PlatformWebViewControllerCreationParams();
    }

    final controller = WebViewController.fromPlatformCreationParams(
      params,
      onPermissionRequest: (WebViewPermissionRequest request) {
        unawaited(
          handleWebViewPermissionRequest(
            request.platform,
            onMediaGranted: _enableWakelockForCall,
          ),
        );
      },
    );

    controller
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(FuZionColors.background)
      ..setNavigationDelegate(
        NavigationDelegate(
          onProgress: (int progress) {
            if (!mounted) return;
            setState(() => _progress = progress);
            if (_isInitialLoad && progress >= 90 && !_hasError) {
              setState(() => _isInitialLoad = false);
            }
          },
          onPageStarted: (String url) {
            _lastUrl = url;
            if (!mounted) return;
            setState(() {
              _hasError = false;
              _progress = 10;
            });
          },
          onPageFinished: (String url) {
            _lastUrl = url;
            if (!mounted) return;
            setState(() {
              _progress = 100;
              _isInitialLoad = false;
            });
          },
          onWebResourceError: (WebResourceError error) {
            if (error.isForMainFrame != true) return;
            // Ignore cancelled navigations (e.g. redirects during OAuth).
            if (error.errorType == WebResourceErrorType.unknown &&
                error.description.toLowerCase().contains('cancelled')) {
              return;
            }
            final isOffline =
                error.errorType == WebResourceErrorType.hostLookup ||
                error.errorType == WebResourceErrorType.connect ||
                error.errorType == WebResourceErrorType.timeout;
            if (!mounted) return;
            setState(() {
              _isInitialLoad = false;
              _hasError = true;
              _errorTitle = isOffline ? 'You’re offline' : 'Connection interrupted';
              _errorMessage = isOffline
                  ? 'Reconnect to the internet to see your chats and calls.'
                  : 'FuZion could not load right now. Please try again.';
            });
          },
          onNavigationRequest: (NavigationRequest request) async {
            final uri = Uri.tryParse(request.url);
            if (uri == null) return NavigationDecision.prevent;

            if (isInAppUri(uri)) {
              return NavigationDecision.navigate;
            }

            await _launchExternal(uri);
            return NavigationDecision.prevent;
          },
        ),
      );

    final platform = controller.platform;
    if (platform is AndroidWebViewController) {
      if (kDebugMode) {
        AndroidWebViewController.enableDebugging(true);
      }
      platform
        ..enableZoom(false)
        ..setMediaPlaybackRequiresUserGesture(false)
        ..setOnShowFileSelector(handleAndroidFileSelector)
        ..setOnPlatformPermissionRequest((request) {
          unawaited(
            handleWebViewPermissionRequest(
              request,
              onMediaGranted: _enableWakelockForCall,
            ),
          );
        })
        ..setGeolocationPermissionsPromptCallbacks(
          onShowPrompt: (request) async {
            return const GeolocationPermissionsResponse(
              allow: false,
              retain: false,
            );
          },
        )
        ..setCustomWidgetCallbacks(
          onShowCustomWidget: (Widget widget, OnHideCustomWidgetCallback onHide) {
            if (!mounted) return;
            setState(() {
              _fullscreenWidget = widget;
              _hideFullscreenCallback = onHide;
            });
            SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
          },
          onHideCustomWidget: () {
            if (!mounted) return;
            setState(() {
              _fullscreenWidget = null;
              _hideFullscreenCallback = null;
            });
            SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
          },
        );
    } else if (platform is WebKitWebViewController) {
      platform.setAllowsBackForwardNavigationGestures(true);
    }

    _controller = controller;
    unawaited(_loadHome());
  }

  void _initConnectivityWatcher() {
    _connectivitySub = _connectivity.onConnectivityChanged.listen((results) {
      final hasNetwork = results.any((r) => r != ConnectivityResult.none);
      if (hasNetwork && _hasError && mounted) {
        _retry();
      }
    });
  }

  void _enableWakelockForCall() {
    if (_wakelockActive) return;
    _wakelockActive = true;
    unawaited(WakelockPlus.enable());
  }

  Future<void> _loadHome() async {
    final results = await _connectivity.checkConnectivity();
    final offline = results.every((r) => r == ConnectivityResult.none);
    if (offline) {
      if (!mounted) return;
      setState(() {
        _isInitialLoad = false;
        _hasError = true;
        _errorTitle = 'You’re offline';
        _errorMessage = 'Reconnect to the internet to see your chats and calls.';
      });
      return;
    }

    await _controller.loadRequest(Uri.parse(kFuZionBaseUrl));
  }

  void _retry() {
    final target = Uri.tryParse(_lastUrl);
    final urlToLoad =
        (target != null && isInAppUri(target)) ? target : Uri.parse(kFuZionBaseUrl);

    setState(() {
      _hasError = false;
      _progress = 10;
    });
    unawaited(_controller.loadRequest(urlToLoad));
  }

  Future<void> _launchExternal(Uri uri) async {
    try {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Could not open that link on this device.'),
          backgroundColor: FuZionColors.surfaceInput,
        ),
      );
    }
  }

  Future<void> _handleBackNavigation() async {
    if (_fullscreenWidget != null) {
      _hideFullscreenCallback?.call();
      return;
    }

    if (!_hasError && await _controller.canGoBack()) {
      await _controller.goBack();
      return;
    }

    final now = DateTime.now();
    if (_lastBackPress == null ||
        now.difference(_lastBackPress!) > const Duration(seconds: 2)) {
      _lastBackPress = now;
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: const Text(
              'Press back again to exit FuZion',
              style: TextStyle(color: FuZionColors.textPrimary),
            ),
            backgroundColor: FuZionColors.surfaceInput,
            behavior: SnackBarBehavior.floating,
            duration: const Duration(seconds: 2),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
          ),
        );
      return;
    }

    await SystemNavigator.pop();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (bool didPop, Object? _) {
        if (!didPop) {
          unawaited(_handleBackNavigation());
        }
      },
      child: Scaffold(
        backgroundColor: FuZionColors.background,
        resizeToAvoidBottomInset: true,
        body: _fullscreenWidget != null
            ? ColoredBox(
                color: Colors.black,
                child: SizedBox.expand(child: _fullscreenWidget),
              )
            : SafeArea(
                child: Stack(
                  children: [
                    WebViewWidget(controller: _controller),
                    if (_hasError)
                      Positioned.fill(
                        child: OfflineView(
                          title: _errorTitle,
                          message: _errorMessage,
                          onRetry: _retry,
                          onOpenInBrowser: () =>
                              unawaited(_launchExternal(Uri.parse(kFuZionBaseUrl))),
                        ),
                      ),
                    if (!_isInitialLoad && !_hasError && _progress > 0 && _progress < 100)
                      Positioned(
                        top: 0,
                        left: 0,
                        right: 0,
                        child: LinearProgressIndicator(
                          value: _progress / 100.0,
                          minHeight: 2.5,
                          backgroundColor: Colors.transparent,
                          valueColor: const AlwaysStoppedAnimation<Color>(
                            FuZionColors.primary,
                          ),
                        ),
                      ),
                    Positioned.fill(
                      child: IgnorePointer(
                        ignoring: !_isInitialLoad,
                        child: AnimatedOpacity(
                          opacity: _isInitialLoad ? 1.0 : 0.0,
                          duration: const Duration(milliseconds: 280),
                          curve: Curves.easeOut,
                          child: SplashOverlay(progress: _progress),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
      ),
    );
  }
}
