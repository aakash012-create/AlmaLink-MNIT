import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_sign_in/google_sign_in.dart';
import '../core/constants.dart';
import '../core/theme.dart';

/// Full-screen Android WebView wrapper loading the live Vercel web app
/// (1:1 parity for Chats, Groups, Reels, Ads, Marketplace, Owner Dashboard, etc.).
class WebAppScreen extends StatefulWidget {
  final String initialUrl;
  const WebAppScreen({super.key, this.initialUrl = AppConstants.webAppUrl});

  @override
  State<WebAppScreen> createState() => _WebAppScreenState();
}

class _WebAppScreenState extends State<WebAppScreen> {
  static const _channel = MethodChannel('in.almalink.mnit/webview');
  static const _viewType = 'in.almalink.mnit/app_webview';
  static Future<void>? _googleInitFuture;

  int _progress = 0;
  bool _initialLoadDone = false;
  String? _errorMessage;
  Timer? _splashFallbackTimer;

  @override
  void initState() {
    super.initState();
    _channel.setMethodCallHandler(_handleNativeCall);
    _splashFallbackTimer = Timer(const Duration(seconds: 8), () {
      if (mounted && !_initialLoadDone) {
        setState(() => _initialLoadDone = true);
      }
    });
  }

  @override
  void dispose() {
    _splashFallbackTimer?.cancel();
    _channel.setMethodCallHandler(null);
    super.dispose();
  }

  Future<void> _handleNativeCall(MethodCall call) async {
    if (!mounted) return;
    switch (call.method) {
      case 'onProgress':
        final args = call.arguments as Map?;
        final value = (args?['progress'] as num?)?.toInt() ?? 0;
        setState(() => _progress = value);
        break;
      case 'onPageStarted':
        setState(() => _errorMessage = null);
        break;
      case 'onPageFinished':
        _splashFallbackTimer?.cancel();
        setState(() {
          _progress = 100;
          _initialLoadDone = true;
        });
        break;
      case 'onError':
        final args = call.arguments as Map?;
        _splashFallbackTimer?.cancel();
        setState(() {
          _initialLoadDone = true;
          _errorMessage = (args?['message'] as String?) ??
              'Could not reach AlmaLink MNIT. Check your internet connection.';
        });
        break;
      case 'onGoogleSignInRequested':
        await _runNativeGoogleSignIn();
        break;
    }
  }

  Future<void> _runNativeGoogleSignIn() async {
    if (AppConstants.googleWebClientId.isEmpty) {
      await _sendGoogleError(
        'Native Google Sign-In needs GOOGLE_WEB_CLIENT_ID built into the APK. Use Email & Password or open in Chrome.',
      );
      return;
    }
    try {
      _googleInitFuture ??= GoogleSignIn.instance.initialize(
        serverClientId: AppConstants.googleWebClientId,
      );
      await _googleInitFuture;
      final account = await GoogleSignIn.instance.authenticate();
      final idToken = account.authentication.idToken;
      if (idToken == null || idToken.isEmpty) {
        await _sendGoogleError('Google did not return an ID token.');
        return;
      }
      final encoded = jsonEncode(idToken);
      await _channel.invokeMethod('evalJs', {
        'script':
            'if (window.__onAlmaLinkGoogleToken) { window.__onAlmaLinkGoogleToken($encoded); }',
      });
    } catch (e) {
      await _sendGoogleError(e.toString().replaceFirst('Exception: ', ''));
    }
  }

  Future<void> _sendGoogleError(String message) async {
    final encoded = jsonEncode(message);
    try {
      await _channel.invokeMethod('evalJs', {
        'script':
            'if (window.__onAlmaLinkGoogleError) { window.__onAlmaLinkGoogleError($encoded); }',
      });
    } catch (_) {}
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message)),
      );
    }
  }

  Future<void> _retry() async {
    setState(() {
      _errorMessage = null;
      _progress = 10;
    });
    await _channel.invokeMethod('reload');
  }

  Future<void> _loadHome() async {
    setState(() {
      _errorMessage = null;
      _progress = 10;
    });
    await _channel.invokeMethod('loadUrl', {'url': widget.initialUrl});
  }

  Future<void> _openInBrowser() async {
    await _channel.invokeMethod('openExternal', {'url': widget.initialUrl});
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bgColor = isDark ? const Color(0xFF0D172B) : AlmaLinkTheme.warmIvory;
    final textColor = isDark ? Colors.white : AlmaLinkTheme.royalIndigo;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final handled = await _channel.invokeMethod<bool>('handleBack') ?? false;
        if (!handled && context.mounted) {
          SystemNavigator.pop();
        }
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: SafeArea(
          child: Stack(
            children: [
              AndroidView(
                viewType: _viewType,
                creationParams: {'url': widget.initialUrl},
                creationParamsCodec: const StandardMessageCodec(),
              ),
              if (_progress > 0 && _progress < 100 && _errorMessage == null)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: LinearProgressIndicator(
                    value: _progress / 100.0,
                    minHeight: 3,
                    backgroundColor: Colors.transparent,
                    valueColor: const AlwaysStoppedAnimation<Color>(
                      AlmaLinkTheme.terracotta,
                    ),
                  ),
                ),
              if (_errorMessage != null)
                Positioned.fill(
                  child: Container(
                    color: bgColor,
                    padding: const EdgeInsets.all(24),
                    child: Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 60,
                            height: 60,
                            decoration: BoxDecoration(
                              color: AlmaLinkTheme.royalIndigo,
                              borderRadius: BorderRadius.circular(16),
                            ),
                            alignment: Alignment.center,
                            child: const Text(
                              'A',
                              style: TextStyle(
                                color: Color(0xFFFAF3EA),
                                fontSize: 30,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text(
                            'Connection Issue',
                            style: TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w800,
                              color: textColor,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            _errorMessage!,
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13.5,
                              color: textColor.withValues(alpha: 0.72),
                            ),
                          ),
                          const SizedBox(height: 20),
                          Wrap(
                            spacing: 10,
                            runSpacing: 10,
                            alignment: WrapAlignment.center,
                            children: [
                              ElevatedButton.icon(
                                onPressed: _retry,
                                icon: const Icon(Icons.refresh, size: 18),
                                label: const Text('Retry'),
                              ),
                              OutlinedButton.icon(
                                onPressed: _loadHome,
                                icon: const Icon(Icons.home_outlined, size: 18),
                                label: const Text('Home'),
                              ),
                              OutlinedButton.icon(
                                onPressed: _openInBrowser,
                                icon: const Icon(Icons.open_in_new, size: 18),
                                label: const Text('Open in Browser'),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              IgnorePointer(
                ignoring: _initialLoadDone,
                child: AnimatedOpacity(
                  opacity: _initialLoadDone ? 0.0 : 1.0,
                  duration: const Duration(milliseconds: 260),
                  child: Container(
                    color: AlmaLinkTheme.warmIvory,
                    child: Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 68,
                            height: 68,
                            decoration: BoxDecoration(
                              color: AlmaLinkTheme.royalIndigo,
                              borderRadius: BorderRadius.circular(18),
                              boxShadow: const [
                                BoxShadow(
                                  color: Color(0x2613223D),
                                  blurRadius: 18,
                                  offset: Offset(0, 8),
                                ),
                              ],
                            ),
                            alignment: Alignment.center,
                            child: const Text(
                              'A',
                              style: TextStyle(
                                color: Color(0xFFFAF3EA),
                                fontSize: 34,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          const SizedBox(height: 16),
                          const Text(
                            'AlmaLink MNIT',
                            style: TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.w800,
                              color: AlmaLinkTheme.royalIndigo,
                            ),
                          ),
                          const SizedBox(height: 6),
                          const Text(
                            'Opening campus network...',
                            style: TextStyle(
                              fontSize: 13.5,
                              color: Color(0xFF6B5C52),
                            ),
                          ),
                          const SizedBox(height: 22),
                          const SizedBox(
                            width: 24,
                            height: 24,
                            child: CircularProgressIndicator(
                              strokeWidth: 2.6,
                              valueColor: AlwaysStoppedAnimation<Color>(
                                AlmaLinkTheme.terracotta,
                              ),
                            ),
                          ),
                        ],
                      ),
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
