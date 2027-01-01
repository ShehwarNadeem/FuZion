import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fuzion_mobile/config.dart';
import 'package:fuzion_mobile/widgets/offline_view.dart';
import 'package:fuzion_mobile/widgets/splash_overlay.dart';

void main() {
  group('isInAppUri', () {
    test('keeps FuZion Vercel deployment in-app', () {
      expect(isInAppUri(Uri.parse('https://fuzion-chat.vercel.app')), isTrue);
      expect(
        isInAppUri(Uri.parse('https://fuzion-chat.vercel.app/sign-in')),
        isTrue,
      );
      expect(
        isInAppUri(Uri.parse('https://fuzion-chat.vercel.app/spotify/callback')),
        isTrue,
      );
    });

    test('keeps Clerk and OAuth authentication flows in-app', () {
      expect(
        isInAppUri(Uri.parse('https://clerk.fuzion-chat.vercel.app/v1/client')),
        isTrue,
      );
      expect(
        isInAppUri(Uri.parse('https://example.clerk.accounts.dev/sign-in')),
        isTrue,
      );
      expect(
        isInAppUri(Uri.parse('https://accounts.google.com/o/oauth2/v2/auth')),
        isTrue,
      );
      expect(
        isInAppUri(Uri.parse('https://accounts.spotify.com/authorize')),
        isTrue,
      );
      expect(
        isInAppUri(Uri.parse('https://github.com/login/oauth/authorize')),
        isTrue,
      );
    });

    test('allows inline browser schemes and UploadThing media', () {
      expect(isInAppUri(Uri.parse('about:blank')), isTrue);
      expect(isInAppUri(Uri.parse('blob:https://fuzion-chat.vercel.app/1')), isTrue);
      expect(isInAppUri(Uri.parse('https://utfs.io/f/abc123')), isTrue);
      expect(isInAppUri(Uri.parse('https://uploadthing.com/f/xyz')), isTrue);
    });

    test('routes external sites and deep-link schemes outside the app', () {
      expect(isInAppUri(Uri.parse('https://github.com/ShehwarNadeem/FuZion')), isFalse);
      expect(isInAppUri(Uri.parse('https://news.ycombinator.com/item?id=1')), isFalse);
      expect(isInAppUri(Uri.parse('spotify:track:1234')), isFalse);
      expect(isInAppUri(Uri.parse('mailto:hello@example.com')), isFalse);
      expect(isInAppUri(Uri.parse('vscode://file/home/project')), isFalse);
    });
  });

  testWidgets('OfflineView displays retry and browser fallback actions', (
    tester,
  ) async {
    var retried = false;
    var opened = false;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: OfflineView(
            title: 'You’re offline',
            message: 'Reconnect to continue.',
            onRetry: () => retried = true,
            onOpenInBrowser: () => opened = true,
          ),
        ),
      ),
    );

    expect(find.text('You’re offline'), findsOneWidget);
    await tester.tap(find.text('Try again'));
    await tester.tap(find.text('Open in browser'));
    expect(retried, isTrue);
    expect(opened, isTrue);
  });

  testWidgets('SplashOverlay displays FuZion branding', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(body: SplashOverlay(progress: 45)),
      ),
    );

    expect(find.text('FuZion'), findsOneWidget);
    expect(find.text('Good game. Better company.'), findsOneWidget);
  });
}
