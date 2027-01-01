import 'package:material_ui/material_ui.dart';

import '../config.dart';

/// Branded launch screen overlay matching FuZion's radial violet aesthetic.
class SplashOverlay extends StatefulWidget {
  const SplashOverlay({super.key, required this.progress});

  final int progress;

  @override
  State<SplashOverlay> createState() => _SplashOverlayState();
}

class _SplashOverlayState extends State<SplashOverlay>
    with SingleTickerProviderStateMixin {
  late final AnimationController _pulseController;
  late final Animation<double> _pulse;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1600),
    )..repeat(reverse: true);
    _pulse = CurvedAnimation(
      parent: _pulseController,
      curve: Curves.easeInOut,
    );
  }

  @override
  void dispose() {
    _pulseController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final normalized = (widget.progress / 100.0).clamp(0.08, 1.0);

    return DecoratedBox(
      decoration: const BoxDecoration(
        gradient: RadialGradient(
          center: Alignment(0, -0.85),
          radius: 1.3,
          colors: [FuZionColors.backgroundGlow, FuZionColors.background],
        ),
      ),
      child: Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              AnimatedBuilder(
                animation: _pulse,
                builder: (context, child) {
                  return Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      boxShadow: [
                        BoxShadow(
                          color: FuZionColors.primary.withValues(
                            alpha: 0.18 + (_pulse.value * 0.24),
                          ),
                          blurRadius: 28 + (_pulse.value * 20),
                          spreadRadius: 4 + (_pulse.value * 6),
                        ),
                      ],
                    ),
                    child: child,
                  );
                },
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(24),
                  child: Image.asset(
                    'assets/fuzion_icon.png',
                    width: 88,
                    height: 88,
                    filterQuality: FilterQuality.high,
                  ),
                ),
              ),
              const SizedBox(height: 20),
              const Text(
                'FuZion',
                style: TextStyle(
                  color: FuZionColors.textPrimary,
                  fontSize: 30,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.9,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'Good game. Better company.',
                style: TextStyle(
                  color: FuZionColors.textSecondary,
                  fontSize: 14,
                  fontWeight: FontWeight.w400,
                ),
              ),
              const SizedBox(height: 28),
              SizedBox(
                width: 168,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(
                    value: widget.progress > 0 ? normalized : null,
                    minHeight: 3.5,
                    backgroundColor: FuZionColors.surfaceInput,
                    valueColor: const AlwaysStoppedAnimation<Color>(
                      FuZionColors.primary,
                    ),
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
