import 'package:material_ui/material_ui.dart';

/// Default production deployment URL for FuZion on Vercel.
/// Override at build time with: --dart-define=FUZION_URL=https://...
const String kFuZionBaseUrl = String.fromEnvironment(
  'FUZION_URL',
  defaultValue: 'https://fuzion-chat.vercel.app',
);

/// Brand palette matching FuZion's web theme (`lib/auth-style.ts` & `offline.html`).
abstract final class FuZionColors {
  static const Color background = Color(0xFF101222);
  static const Color backgroundGlow = Color(0xFF302262);
  static const Color surface = Color(0xFF191C30);
  static const Color surfaceInput = Color(0xFF22253B);
  static const Color primary = Color(0xFF795CFA);
  static const Color primaryButton = Color(0xFF6342DF);
  static const Color gradientStart = Color(0xFF1000FF);
  static const Color gradientEnd = Color(0xFF9700FA);
  static const Color textPrimary = Color(0xFFF7F8FF);
  static const Color textSecondary = Color(0xFFC5C6DF);
  static const Color danger = Color(0xFFFF858D);
}

/// Hosts that must stay inside the FuZion WebView (app, Clerk auth, Spotify OAuth, uploads).
bool isInAppUri(Uri uri) {
  final scheme = uri.scheme.toLowerCase();
  if (scheme == 'about' || scheme == 'data' || scheme == 'blob') {
    return true;
  }
  if (scheme != 'https' && scheme != 'http') {
    return false;
  }

  final host = uri.host.toLowerCase();
  final baseHost = Uri.parse(kFuZionBaseUrl).host.toLowerCase();

  if (host == baseHost) return true;

  // Allow localhost / loopback endpoints (e.g., user-configured local AI adapters).
  if (host == 'localhost' || host == '127.0.0.1') return true;

  // Clerk authentication & session portals.
  if (host == 'clerk.com' ||
      host.endsWith('.clerk.com') ||
      host.endsWith('.clerk.accounts.dev') ||
      host.endsWith('.clerk.dev') ||
      host == 'clerk.$baseHost') {
    return true;
  }

  // OAuth providers used by Clerk sign-in and Spotify linking.
  if (host == 'accounts.google.com' ||
      host == 'accounts.spotify.com' ||
      host == 'appleid.apple.com' ||
      host == 'login.microsoftonline.com') {
    return true;
  }

  if (host == 'github.com' &&
      (uri.path.startsWith('/login') || uri.path.startsWith('/sessions'))) {
    return true;
  }

  if (host == 'discord.com' &&
      (uri.path.startsWith('/oauth2') || uri.path.startsWith('/login'))) {
    return true;
  }

  // UploadThing signed media previews.
  if (host == 'uploadthing.com' ||
      host.endsWith('.uploadthing.com') ||
      host == 'utfs.io' ||
      host.endsWith('.ufs.sh')) {
    return true;
  }

  return false;
}
