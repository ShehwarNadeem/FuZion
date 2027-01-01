import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import 'config.dart';
import 'screens/fuzion_shell.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();

  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: FuZionColors.background,
      statusBarIconBrightness: Brightness.light,
      statusBarBrightness: Brightness.dark,
      systemNavigationBarColor: FuZionColors.background,
      systemNavigationBarIconBrightness: Brightness.light,
      systemNavigationBarDividerColor: FuZionColors.background,
    ),
  );

  runApp(const FuZionApp());
}

class FuZionApp extends StatelessWidget {
  const FuZionApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'FuZion',
      debugShowCheckedModeBanner: false,
      themeMode: ThemeMode.dark,
      darkTheme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        scaffoldBackgroundColor: FuZionColors.background,
        colorScheme: const ColorScheme.dark(
          primary: FuZionColors.primary,
          surface: FuZionColors.surface,
          error: FuZionColors.danger,
        ),
        snackBarTheme: const SnackBarThemeData(
          backgroundColor: FuZionColors.surfaceInput,
          contentTextStyle: TextStyle(color: FuZionColors.textPrimary),
        ),
      ),
      home: const FuZionShell(),
    );
  }
}
