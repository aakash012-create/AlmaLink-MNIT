import 'package:flutter/material.dart';
import 'core/constants.dart';
import 'core/theme.dart';
import 'features/web_app_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const AlmaLinkMnitApp());
}

class AlmaLinkMnitApp extends StatelessWidget {
  const AlmaLinkMnitApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'AlmaLink MNIT',
      debugShowCheckedModeBanner: false,
      theme: AlmaLinkTheme.light(),
      darkTheme: AlmaLinkTheme.dark(),
      themeMode: ThemeMode.system,
      home: const WebAppScreen(initialUrl: AppConstants.webAppUrl),
    );
  }
}
