import 'package:flutter/material.dart';
import 'core/theme.dart';
import 'features/home_shell.dart';
import 'features/login_screen.dart';
import 'features/splash_screen.dart';
import 'services/api_service.dart';

void main() {
  runApp(const AlmaLinkMnitApp());
}

class AlmaLinkMnitApp extends StatefulWidget {
  const AlmaLinkMnitApp({super.key});

  @override
  State<AlmaLinkMnitApp> createState() => _AlmaLinkMnitAppState();
}

class _AlmaLinkMnitAppState extends State<AlmaLinkMnitApp> {
  final _api = ApiService();
  bool _showSplash = true;
  bool _signedIn = false;

  Future<void> _enterApp() async {
    final token = await _api.getAccessToken();
    setState(() {
      _showSplash = false;
      _signedIn = token != null && token.isNotEmpty;
    });
  }

  @override
  Widget build(BuildContext context) {
    Widget home;
    if (_showSplash) {
      home = SplashScreen(onContinue: _enterApp);
    } else if (!_signedIn) {
      home = LoginScreen(onSignedIn: () => setState(() => _signedIn = true));
    } else {
      home = HomeShell(onSignedOut: () => setState(() => _signedIn = false));
    }

    return MaterialApp(
      title: 'AlmaLink MNIT',
      debugShowCheckedModeBanner: false,
      theme: AlmaLinkTheme.light(),
      darkTheme: AlmaLinkTheme.dark(),
      themeMode: ThemeMode.system,
      home: home,
    );
  }
}
