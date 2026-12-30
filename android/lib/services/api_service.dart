import 'dart:async';
import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import '../core/constants.dart';
import '../models/models.dart';

class RegisterResult {
  final bool pendingApproval;
  final String? message;
  final String? error;
  const RegisterResult({
    this.pendingApproval = false,
    this.message,
    this.error,
  });
}

/// Live REST API client for AlmaLink MNIT (/api/v1/) with secure JWT storage & refresh rotation.
class ApiService {
  static const Duration _timeout = Duration(seconds: 10);
  static const String _apiBaseUrlKey = 'api_base_url';
  final FlutterSecureStorage _storage = const FlutterSecureStorage();

  Future<String> getApiBaseUrl() async {
    final saved = await _storage.read(key: _apiBaseUrlKey);
    final raw = (saved != null && saved.trim().isNotEmpty)
        ? saved.trim()
        : AppConstants.apiBaseUrl;
    return raw.endsWith('/') ? raw.substring(0, raw.length - 1) : raw;
  }

  Future<void> setApiBaseUrl(String url) async {
    final cleaned = url.trim();
    if (cleaned.isEmpty) {
      await _storage.delete(key: _apiBaseUrlKey);
      return;
    }
    final normalized =
        cleaned.endsWith('/') ? cleaned.substring(0, cleaned.length - 1) : cleaned;
    await _storage.write(key: _apiBaseUrlKey, value: normalized);
  }

  Future<String?> getAccessToken() => _storage.read(key: 'access_token');
  Future<String?> getRefreshToken() => _storage.read(key: 'refresh_token');

  Future<void> saveTokens(String access, String refresh) async {
    await _storage.write(key: 'access_token', value: access);
    await _storage.write(key: 'refresh_token', value: refresh);
  }

  Future<void> clearTokens() async {
    await _storage.delete(key: 'access_token');
    await _storage.delete(key: 'refresh_token');
  }

  Future<String?> login(String email, String password) async {
    final baseUrl = await getApiBaseUrl();
    final res = await http
        .post(
          Uri.parse('$baseUrl/auth/login/'),
          headers: const {'Content-Type': 'application/json'},
          body: jsonEncode(<String, String>{
            'email': email.trim().toLowerCase(),
            'password': password,
          }),
        )
        .timeout(_timeout);
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      await saveTokens(data['access'] as String, data['refresh'] as String);
      return null;
    }
    return _extractErrorMessage(res, 'Sign in failed');
  }

  String _extractErrorMessage(http.Response res, String fallback) {
    try {
      final decoded = jsonDecode(res.body);
      if (decoded is Map<String, dynamic>) {
        if (decoded['detail'] is String && (decoded['detail'] as String).isNotEmpty) {
          return decoded['detail'] as String;
        }
        for (final entry in decoded.entries) {
          final value = entry.value;
          final label = entry.key == 'non_field_errors'
              ? ''
              : '${entry.key.replaceAll('_', ' ')}: ';
          if (value is List && value.isNotEmpty) {
            return '$label${value.first}';
          }
          if (value is String && value.isNotEmpty) {
            return '$label$value';
          }
        }
      }
    } catch (_) {
      // Non-JSON response (e.g., Django DisallowedHost HTML page).
    }
    return '$fallback (${res.statusCode}).';
  }

  Future<RegisterResult> register({
    required String displayName,
    required String email,
    required String password,
    required String department,
    required String role,
    String approvalNote = '',
  }) async {
    final baseUrl = await getApiBaseUrl();
    final res = await http
        .post(
          Uri.parse('$baseUrl/auth/register/'),
          headers: const {'Content-Type': 'application/json'},
          body: jsonEncode(<String, dynamic>{
            'display_name': displayName.trim(),
            'email': email.trim().toLowerCase(),
            'password': password,
            'department': department.trim(),
            'role': role,
            'approval_note': approvalNote.trim(),
          }),
        )
        .timeout(_timeout);
    if (res.statusCode == 201) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final requiresOtp = data['requires_email_otp'] == true || data['tokens'] == null;
      if (requiresOtp) {
        return RegisterResult(
          pendingApproval: data['requires_owner_approval'] == true && data['requires_email_otp'] != true,
          message: data['message']?.toString() ??
              'We sent a 6-digit OTP to your email. Verify it to continue.',
        );
      }
      final tokens = data['tokens'] as Map<String, dynamic>;
      await saveTokens(tokens['access'] as String, tokens['refresh'] as String);
      return RegisterResult(message: data['message']?.toString());
    }
    return RegisterResult(error: _extractErrorMessage(res, 'Registration failed'));
  }

  Future<RegisterResult> googleSignIn({
    required String idToken,
    String role = 'student',
    String department = '',
    String approvalNote = '',
  }) async {
    final baseUrl = await getApiBaseUrl();
    final res = await http
        .post(
          Uri.parse('$baseUrl/auth/google/'),
          headers: const {'Content-Type': 'application/json'},
          body: jsonEncode(<String, dynamic>{
            'id_token': idToken,
            'role': role,
            'department': department.trim(),
            'approval_note': approvalNote.trim(),
          }),
        )
        .timeout(_timeout);
    if (res.statusCode == 200 || res.statusCode == 201) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final pending = data['requires_owner_approval'] == true || data['tokens'] == null;
      if (pending) {
        return RegisterResult(
          pendingApproval: true,
          message: data['message']?.toString() ??
              'Your non-college Google account is waiting for approval from the app owner.',
        );
      }
      final tokens = data['tokens'] as Map<String, dynamic>;
      await saveTokens(tokens['access'] as String, tokens['refresh'] as String);
      return RegisterResult(message: data['message']?.toString());
    }
    return RegisterResult(error: _extractErrorMessage(res, 'Google sign in failed'));
  }

  Future<void> logout() async {
    final refresh = await getRefreshToken();
    if (refresh != null) {
      try {
        final baseUrl = await getApiBaseUrl();
        await http
            .post(
              Uri.parse('$baseUrl/auth/logout/'),
              headers: const {'Content-Type': 'application/json'},
              body: jsonEncode(<String, String>{'refresh': refresh}),
            )
            .timeout(_timeout);
      } catch (_) {}
    }
    await clearTokens();
  }

  Future<http.Response> _authedRequest(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool retried = false,
  }) async {
    final baseUrl = await getApiBaseUrl();
    final token = await getAccessToken();
    final uri = Uri.parse('$baseUrl$path');
    final headers = <String, String>{
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
    final encoded = body != null ? jsonEncode(body) : null;
    final res = method == 'POST'
        ? await http.post(uri, headers: headers, body: encoded).timeout(_timeout)
        : await http.get(uri, headers: headers).timeout(_timeout);

    if (res.statusCode == 401 && !retried) {
      final refresh = await getRefreshToken();
      if (refresh != null) {
        final rr = await http
            .post(
              Uri.parse('$baseUrl/auth/refresh/'),
              headers: const {'Content-Type': 'application/json'},
              body: jsonEncode(<String, String>{'refresh': refresh}),
            )
            .timeout(_timeout);
        if (rr.statusCode == 200) {
          final rd = jsonDecode(rr.body) as Map<String, dynamic>;
          await saveTokens(
            rd['access'] as String,
            (rd['refresh'] ?? refresh) as String,
          );
          return _authedRequest(method, path, body: body, retried: true);
        }
      }
    }
    return res;
  }

  Future<List<FeedPost>> fetchFeed() async {
    final res = await _authedRequest('GET', '/posts/');
    if (res.statusCode != 200) {
      throw Exception('Failed to load feed (${res.statusCode})');
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final results = data['results'] as List<dynamic>? ?? <dynamic>[];
    return results
        .map((dynamic e) => FeedPost.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<Map<String, dynamic>>> fetchList(String path) async {
    final res = await _authedRequest('GET', path);
    if (res.statusCode != 200) {
      throw Exception('Failed to load $path (${res.statusCode})');
    }
    final dynamic decoded = jsonDecode(res.body);
    if (decoded is List) {
      return decoded.cast<Map<String, dynamic>>();
    }
    final results =
        (decoded as Map<String, dynamic>)['results'] as List<dynamic>? ??
            <dynamic>[];
    return results.cast<Map<String, dynamic>>();
  }

  Future<Map<String, dynamic>> fetchMe() async {
    final res = await _authedRequest('GET', '/auth/me/');
    if (res.statusCode != 200) {
      throw Exception('Failed to load account (${res.statusCode})');
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<String> resendOtp(String email) async {
    final baseUrl = await getApiBaseUrl();
    final res = await http
        .post(
          Uri.parse('$baseUrl/auth/resend-otp/'),
          headers: const {'Content-Type': 'application/json'},
          body: jsonEncode(<String, String>{
            'email': email.trim().toLowerCase(),
          }),
        )
        .timeout(_timeout);
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      return data['detail']?.toString() ??
          'A fresh 6-digit OTP has been sent to your email.';
    }
    throw Exception(_extractErrorMessage(res, 'Could not send OTP'));
  }

  Future<RegisterResult> verifyEmailOtp(String email, String code) async {
    final baseUrl = await getApiBaseUrl();
    final res = await http
        .post(
          Uri.parse('$baseUrl/auth/verify-email/'),
          headers: const {'Content-Type': 'application/json'},
          body: jsonEncode(<String, String>{
            'email': email.trim().toLowerCase(),
            'code': code.trim(),
          }),
        )
        .timeout(_timeout);
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final pending = data['requires_owner_approval'] == true || data['tokens'] == null;
      if (pending) {
        return RegisterResult(
          pendingApproval: true,
          message: data['detail']?.toString() ??
              'Email verified! Your non-college email request has been sent to the app owner for approval.',
        );
      }
      final tokens = data['tokens'] as Map<String, dynamic>;
      await saveTokens(tokens['access'] as String, tokens['refresh'] as String);
      return RegisterResult(message: data['detail']?.toString());
    }
    return RegisterResult(error: _extractErrorMessage(res, 'Invalid or expired OTP code'));
  }

  Future<Map<String, dynamic>> adminGetOtpOverview() async {
    final res = await _authedRequest('GET', '/admin/otp/');
    if (res.statusCode != 200) {
      throw Exception(_extractErrorMessage(res, 'Owner access required'));
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<String> adminSendOtp(
    String email, {
    String purpose = 'verify_email',
  }) async {
    final res = await _authedRequest(
      'POST',
      '/admin/otp/send/',
      body: <String, dynamic>{
        'email': email.trim().toLowerCase(),
        'purpose': purpose,
      },
    );
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      return data['detail']?.toString() ?? '6-digit OTP sent.';
    }
    throw Exception(_extractErrorMessage(res, 'Failed to send OTP'));
  }

  Future<String> adminVerifyOtp(String email, String code) async {
    final res = await _authedRequest(
      'POST',
      '/admin/otp/verify/',
      body: <String, dynamic>{
        'email': email.trim().toLowerCase(),
        'code': code.trim(),
      },
    );
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      return data['detail']?.toString() ?? 'Email verified.';
    }
    throw Exception(_extractErrorMessage(res, 'OTP verification failed'));
  }

  Future<void> createPost({
    required String title,
    required String body,
    String postType = 'update',
  }) async {
    final res = await _authedRequest(
      'POST',
      '/posts/',
      body: <String, dynamic>{
        'title': title.trim(),
        'body': body.trim(),
        'post_type': postType,
        'tags': <String>[],
      },
    );
    if (res.statusCode != 201) {
      throw Exception('Could not publish post (${res.statusCode})');
    }
  }

  Future<Map<String, dynamic>> startConversation(String recipientId) async {
    final res = await _authedRequest(
      'POST',
      '/conversations/',
      body: <String, dynamic>{'recipient_id': recipientId},
    );
    if (res.statusCode != 200 && res.statusCode != 201) {
      throw Exception(_extractErrorMessage(res, 'Could not start chat'));
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> createGroupConversation(
    String name,
    List<String> memberIds,
  ) async {
    final res = await _authedRequest(
      'POST',
      '/conversations/',
      body: <String, dynamic>{
        'is_group': true,
        'name': name.trim(),
        'member_ids': memberIds,
      },
    );
    if (res.statusCode != 201 && res.statusCode != 200) {
      throw Exception(_extractErrorMessage(res, 'Could not create group'));
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<List<Map<String, dynamic>>> fetchMessages(String conversationId) async {
    final res = await _authedRequest('GET', '/conversations/$conversationId/messages/');
    if (res.statusCode != 200) {
      throw Exception(_extractErrorMessage(res, 'Could not load messages'));
    }
    final decoded = jsonDecode(res.body);
    if (decoded is List) return decoded.cast<Map<String, dynamic>>();
    return <Map<String, dynamic>>[];
  }

  Future<Map<String, dynamic>> sendMessage(String conversationId, String body) async {
    final res = await _authedRequest(
      'POST',
      '/conversations/$conversationId/messages/',
      body: <String, dynamic>{'body': body.trim()},
    );
    if (res.statusCode != 201) {
      throw Exception(_extractErrorMessage(res, 'Could not send message'));
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<List<Map<String, dynamic>>> fetchActiveAds({String placement = 'mobile_banner'}) async {
    try {
      final res = await _authedRequest('GET', '/ads/?placement=$placement');
      if (res.statusCode != 200) return const [];
      final decoded = jsonDecode(res.body);
      if (decoded is List) return decoded.cast<Map<String, dynamic>>();
      return const [];
    } catch (_) {
      return const [];
    }
  }

  Future<void> trackAdImpression(String adId) async {
    try {
      await _authedRequest('POST', '/ads/$adId/impression/');
    } catch (_) {}
  }

  Future<String?> trackAdClick(String adId) async {
    try {
      final res = await _authedRequest('POST', '/ads/$adId/click/');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return data['target_url']?.toString();
      }
    } catch (_) {}
    return null;
  }

  Future<void> createReel({
    required String videoUrl,
    required String caption,
    String campusSpot = '',
  }) async {
    final res = await _authedRequest(
      'POST',
      '/reels/',
      body: <String, dynamic>{
        'video_url': videoUrl.trim(),
        'caption': caption.trim(),
        'campus_spot': campusSpot.trim(),
      },
    );
    if (res.statusCode != 201) {
      throw Exception(_extractErrorMessage(res, 'Could not upload reel'));
    }
  }

  Future<void> toggleReelLike(String reelId) async {
    final res = await _authedRequest('POST', '/reels/$reelId/like/');
    if (res.statusCode != 200) {
      throw Exception(_extractErrorMessage(res, 'Could not toggle like'));
    }
  }
}
