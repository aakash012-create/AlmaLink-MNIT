import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../core/constants.dart';
import '../core/theme.dart';
import '../services/api_service.dart';

class LoginScreen extends StatefulWidget {
  final VoidCallback onSignedIn;
  const LoginScreen({super.key, required this.onSignedIn});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _nameCtrl = TextEditingController();
  final _deptCtrl = TextEditingController();
  final _noteCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _serverUrlCtrl = TextEditingController(text: AppConstants.apiBaseUrl);
  final _api = ApiService();
  bool _isRegister = false;
  bool _showServerSettings = false;
  String _role = 'student';
  bool _loading = false;
  String? _error;
  String? _info;

  bool get _isNonCollegeEmail {
    final raw = _emailCtrl.text.trim().toLowerCase();
    if (!raw.contains('@')) return false;
    final domain = raw.split('@').last;
    return domain != 'mnit.ac.in';
  }

  @override
  void initState() {
    super.initState();
    _loadServerUrl();
  }

  Future<void> _loadServerUrl() async {
    try {
      final url = await _api.getApiBaseUrl();
      if (mounted) _serverUrlCtrl.text = url;
    } catch (_) {
      // Keep default compile-time URL if secure storage is unavailable (e.g. widget tests).
    }
  }

  Future<void> _saveServerUrl() async {
    final raw = _serverUrlCtrl.text.trim();
    if (!raw.startsWith('http://') && !raw.startsWith('https://')) {
      setState(() {
        _error = 'Server URL must start with http:// or https://';
        _info = null;
      });
      return;
    }
    await _api.setApiBaseUrl(raw);
    if (!mounted) return;
    setState(() {
      _error = null;
      _info = 'Saved server URL: $raw';
    });
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _deptCtrl.dispose();
    _noteCtrl.dispose();
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _serverUrlCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final email = _emailCtrl.text.trim();
    final password = _passwordCtrl.text;
    if (_isRegister && _nameCtrl.text.trim().isEmpty) {
      setState(() => _error = 'Please enter your full name.');
      return;
    }
    if (email.isEmpty || password.isEmpty) {
      setState(() => _error = 'Please enter both email and password.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
      _info = null;
    });
    String activeUrl = AppConstants.apiBaseUrl;
    try {
      activeUrl = await _api.getApiBaseUrl();
      if (_isRegister) {
        final result = await _api.register(
          displayName: _nameCtrl.text,
          email: email,
          password: password,
          department: _deptCtrl.text,
          role: _role,
          approvalNote: _noteCtrl.text,
        );
        if (result.error != null) {
          setState(() => _error = result.error);
        } else if (result.pendingApproval) {
          _passwordCtrl.clear();
          setState(() {
            _isRegister = false;
            _info = result.message ??
                'Your non-college email request has been sent to the app owner for approval.';
          });
        } else {
          widget.onSignedIn();
        }
      } else {
        final err = await _api.login(email, password);
        if (err == null) {
          widget.onSignedIn();
        } else {
          setState(() => _error = err);
        }
      }
    } on TimeoutException {
      setState(
        () => _error =
            'Connection timed out trying to reach $activeUrl. Make sure start-phone.ps1 is running on your PC, the firewall allows port 8000, and update Server URL below if your PC IP changed.',
      );
    } catch (_) {
      setState(
        () => _error =
            'Unable to reach backend API ($activeUrl). Verify the backend server is running and update Server URL below if your PC IP changed.',
      );
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Stack(
        fit: StackFit.expand,
        children: [
          SvgPicture.asset(
            'assets/01-mobile-app/02-entry-login-main-gate-390x844.svg',
            fit: BoxFit.cover,
          ),
          SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(24),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          _isRegister ? 'Join AlmaLink MNIT' : 'Sign in to AlmaLink MNIT',
                          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 6),
                        const Text(
                          '@mnit.ac.in gets instant access. Non-college emails require approval from the app owner.',
                          style: TextStyle(fontSize: 12, color: Colors.black54),
                        ),
                        const SizedBox(height: 14),
                        OutlinedButton.icon(
                          onPressed: _loading
                              ? null
                              : () => setState(() {
                                    _info =
                                        'Google Sign-In requires GOOGLE_OAUTH_CLIENT_ID setup in backend/.env and Google Sign-In SDK config. Use email & password right now.';
                                    _error = null;
                                  }),
                          icon: const Icon(Icons.login, size: 18),
                          label: const Text('Continue with Google (Setup Required)'),
                        ),
                        const SizedBox(height: 12),
                        if (_isRegister) ...[
                          TextField(
                            controller: _nameCtrl,
                            decoration: const InputDecoration(labelText: 'Full Name', border: OutlineInputBorder()),
                          ),
                          const SizedBox(height: 12),
                          TextField(
                            controller: _deptCtrl,
                            decoration: const InputDecoration(labelText: 'Department / Branch', border: OutlineInputBorder()),
                          ),
                          const SizedBox(height: 12),
                          DropdownButtonFormField<String>(
                            initialValue: _role,
                            decoration: const InputDecoration(labelText: 'Role', border: OutlineInputBorder()),
                            items: const [
                              DropdownMenuItem(value: 'student', child: Text('Current Student')),
                              DropdownMenuItem(value: 'postgraduate', child: Text('Postgraduate')),
                              DropdownMenuItem(value: 'alumni', child: Text('Alumni')),
                            ],
                            onChanged: (v) => setState(() => _role = v ?? 'student'),
                          ),
                          const SizedBox(height: 12),
                        ],
                        TextField(
                          controller: _emailCtrl,
                          keyboardType: TextInputType.emailAddress,
                          onChanged: (_) => setState(() {}),
                          decoration: const InputDecoration(
                            labelText: 'Email (name@mnit.ac.in)',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        if (_isRegister && _isNonCollegeEmail) ...[
                          const SizedBox(height: 8),
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFEF3C7),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const Text(
                              'Non-college email detected: your account will wait for approval from the app owner before you can sign in.',
                              style: TextStyle(fontSize: 12, color: Color(0xFF92400E)),
                            ),
                          ),
                          const SizedBox(height: 8),
                          TextField(
                            controller: _noteCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Reason / Batch / Relation to MNIT',
                              border: OutlineInputBorder(),
                            ),
                          ),
                        ],
                        const SizedBox(height: 12),
                        TextField(
                          controller: _passwordCtrl,
                          obscureText: true,
                          decoration: const InputDecoration(labelText: 'Password', border: OutlineInputBorder()),
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 10),
                          Text(_error!, style: const TextStyle(color: Colors.red)),
                        ],
                        if (_info != null) ...[
                          const SizedBox(height: 10),
                          Text(_info!, style: const TextStyle(color: Colors.green)),
                        ],
                        const SizedBox(height: 16),
                        FilledButton(
                          onPressed: _loading ? null : _submit,
                          style: FilledButton.styleFrom(backgroundColor: AlmaLinkTheme.terracotta),
                          child: Text(
                            _loading
                                ? 'Please wait...'
                                : (_isRegister
                                    ? (_isNonCollegeEmail ? 'Request Owner Approval' : 'Create Account')
                                    : 'Sign In'),
                          ),
                        ),
                        TextButton(
                          onPressed: () => setState(() {
                            _isRegister = !_isRegister;
                            _error = null;
                            _info = null;
                          }),
                          child: Text(_isRegister ? 'Already have an account? Sign In' : 'New here? Create Account'),
                        ),
                        TextButton(
                          onPressed: () => setState(() => _showServerSettings = !_showServerSettings),
                          child: Text(
                            _showServerSettings ? 'Hide Server URL' : 'Server URL Settings',
                            style: const TextStyle(fontSize: 12),
                          ),
                        ),
                        if (_showServerSettings) ...[
                          TextField(
                            controller: _serverUrlCtrl,
                            keyboardType: TextInputType.url,
                            decoration: const InputDecoration(
                              labelText: 'Backend API URL',
                              hintText: 'http://10.194.68.71:8000/api/v1',
                              border: OutlineInputBorder(),
                            ),
                          ),
                          const SizedBox(height: 8),
                          OutlinedButton(
                            onPressed: _loading ? null : _saveServerUrl,
                            child: const Text('Save Server URL'),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
