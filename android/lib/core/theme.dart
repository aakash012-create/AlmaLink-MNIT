import 'package:flutter/material.dart';

/// AlmaLink MNIT color tokens — default warm Rajasthan palette
/// with optional dark royal indigo theme matching the approved design kit.
class AlmaLinkTheme {
  static const Color terracotta = Color(0xFFB85C43);
  static const Color sandstoneGold = Color(0xFFB88B4A);
  static const Color warmIvory = Color(0xFFFAF3EA);
  static const Color royalIndigo = Color(0xFF13223D);
  static const Color darkGold = Color(0xFFD9A760);
  static const Color verifiedGreen = Color(0xFF16A34A);

  static ThemeData light() {
    return ThemeData(
      useMaterial3: true,
      scaffoldBackgroundColor: warmIvory,
      colorScheme: ColorScheme.fromSeed(
        seedColor: terracotta,
        primary: terracotta,
        secondary: sandstoneGold,
        surface: Colors.white,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.white,
        foregroundColor: Color(0xFF241914),
        elevation: 0,
      ),
    );
  }

  static ThemeData dark() {
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      scaffoldBackgroundColor: const Color(0xFF0D172B),
      colorScheme: ColorScheme.fromSeed(
        brightness: Brightness.dark,
        seedColor: darkGold,
        primary: darkGold,
        surface: const Color(0xFF152542),
      ),
    );
  }
}
