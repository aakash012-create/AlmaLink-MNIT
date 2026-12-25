import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import '../core/constants.dart';
import '../models/models.dart';

/// Live REST API client for AlmaLink MNIT (/api/v1/) with secure JWT storage & refresh rotation.
class ApiService {
  final FlutterSecureStorage _storage = const FlutterSecureStorage();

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

  Future<bool> login(String email, String password) async {
    final res = await http.post(
      Uri.parse('${AppConstants.apiBaseUrl}/auth/login/'),
      headers: const {'Content-Type': 'application/json'},
      body: jsonEncode(<String, String>{
        'email': email.trim().toLowerCase(),
        'password': password,
      }),
    );
    if (res.statusCode != 200) return false;
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    await saveTokens(data['access'] as String, data['refresh'] as String);
    return true;
  }

  Future<String?> register({
    required String displayName,
    required String email,
    required String password,
    required String department,
    required String role,
  }) async {
    final res = await http.post(
      Uri.parse('${AppConstants.apiBaseUrl}/auth/register/'),
      headers: const {'Content-Type': 'application/json'},
      body: jsonEncode(<String, dynamic>{
        'display_name': displayName.trim(),
        'email': email.trim().toLowerCase(),
        'password': password,
        'department': department.trim(),
        'role': role,
      }),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode == 201) {
      final tokens = data['tokens'] as Map<String, dynamic>;
      await saveTokens(tokens['access'] as String, tokens['refresh'] as String);
      return null;
    }
    return data['detail']?.toString() ?? 'Registration failed (${res.statusCode}).';
  }

  Future<void> logout() async {
    final refresh = await getRefreshToken();
    if (refresh != null) {
      try {
        await http.post(
          Uri.parse('${AppConstants.apiBaseUrl}/auth/logout/'),
          headers: const {'Content-Type': 'application/json'},
          body: jsonEncode(<String, String>{'refresh': refresh}),
        );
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
    final token = await getAccessToken();
    final uri = Uri.parse('${AppConstants.apiBaseUrl}$path');
    final headers = <String, String>{
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
    final encoded = body != null ? jsonEncode(body) : null;
    final res = method == 'POST'
        ? await http.post(uri, headers: headers, body: encoded)
        : await http.get(uri, headers: headers);

    if (res.statusCode == 401 && !retried) {
      final refresh = await getRefreshToken();
      if (refresh != null) {
        final rr = await http.post(
          Uri.parse('${AppConstants.apiBaseUrl}/auth/refresh/'),
          headers: const {'Content-Type': 'application/json'},
          body: jsonEncode(<String, String>{'refresh': refresh}),
        );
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
}
