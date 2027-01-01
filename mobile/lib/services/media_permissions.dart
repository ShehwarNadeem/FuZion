import 'package:permission_handler/permission_handler.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

/// Requests native OS notification permission (Android 13+ / iOS) without blocking startup.
Future<void> requestNotificationPermissionIfNeeded() async {
  try {
    final status = await Permission.notification.status;
    if (status.isDenied) {
      await Permission.notification.request();
    }
  } catch (_) {
    // Ignore on platforms/versions where runtime notification permission is unsupported.
  }
}

/// Bridges WebView media/WebRTC permission requests to native runtime permissions.
Future<void> handleWebViewPermissionRequest(
  PlatformWebViewPermissionRequest request, {
  void Function()? onMediaGranted,
}) async {
  final grantedTypes = <WebViewPermissionResourceType>{};
  bool requestedMedia = false;

  for (final type in request.types) {
    if (type == WebViewPermissionResourceType.camera) {
      requestedMedia = true;
      final status = await Permission.camera.request();
      if (status.isGranted) {
        grantedTypes.add(type);
      }
    } else if (type == WebViewPermissionResourceType.microphone) {
      requestedMedia = true;
      final status = await Permission.microphone.request();
      if (status.isGranted) {
        grantedTypes.add(type);
      }
    } else if (type == AndroidWebViewPermissionResourceType.protectedMediaId) {
      grantedTypes.add(type);
    }
  }

  if (grantedTypes.isNotEmpty) {
    if (requestedMedia && onMediaGranted != null) {
      onMediaGranted();
    }
    await request.grant();
  } else {
    await request.deny();
  }
}
