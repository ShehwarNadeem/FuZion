import 'package:material_ui/material_ui.dart';

import '../config.dart';

/// Offline / connection error recovery screen styled to match FuZion's `public/offline.html`.
class OfflineView extends StatelessWidget {
  const OfflineView({
    super.key,
    required this.title,
    required this.message,
    required this.onRetry,
    required this.onOpenInBrowser,
  });

  final String title;
  final String message;
  final VoidCallback onRetry;
  final VoidCallback onOpenInBrowser;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: const BoxDecoration(
        gradient: RadialGradient(
          center: Alignment(0, -0.9),
          radius: 1.25,
          colors: [FuZionColors.backgroundGlow, FuZionColors.background],
        ),
      ),
      child: Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 32),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 340),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(20),
                  child: Image.asset(
                    'assets/fuzion_icon.png',
                    width: 76,
                    height: 76,
                    filterQuality: FilterQuality.high,
                  ),
                ),
                const SizedBox(height: 22),
                Text(
                  title,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: FuZionColors.textPrimary,
                    fontSize: 26,
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.7,
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  message,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: FuZionColors.textSecondary,
                    fontSize: 15,
                    height: 1.5,
                  ),
                ),
                const SizedBox(height: 26),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: onRetry,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: FuZionColors.primaryButton,
                      foregroundColor: Colors.white,
                      elevation: 0,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 26,
                        vertical: 15,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                      ),
                      textStyle: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    child: const Text('Try again'),
                  ),
                ),
                const SizedBox(height: 12),
                TextButton(
                  onPressed: onOpenInBrowser,
                  style: TextButton.styleFrom(
                    foregroundColor: FuZionColors.textSecondary,
                  ),
                  child: const Text('Open in browser'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
