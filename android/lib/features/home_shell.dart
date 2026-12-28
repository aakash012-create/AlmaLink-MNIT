import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../core/constants.dart';
import '../core/theme.dart';
import '../services/api_service.dart';
import 'chat_screen.dart';

/// Chat-first WhatsApp-style Android shell for AlmaLink MNIT:
/// Tabs: Chats, Reels, Alumni, Students, Feed — plus Sponsored Ads & Owner OTP tool.
class HomeShell extends StatefulWidget {
  final VoidCallback onSignedOut;
  const HomeShell({super.key, required this.onSignedOut});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  final _api = ApiService();
  int _index = 0;
  bool _loading = true;
  bool _isOwner = false;
  String _myUserId = '';
  String? _error;
  List<Map<String, dynamic>> _items = const [];
  List<Map<String, dynamic>> _ads = const [];
  final Set<String> _trackedAdIds = <String>{};

  static const _tabs = [
    _ScreenSpec('MNIT Chats', '/conversations/', 'assets/01-mobile-app/09-messages-annapurna-courtyard-390x844.svg'),
    _ScreenSpec('Campus Reels', '/reels/', 'assets/01-mobile-app/10-explore-grounds-390x844.svg'),
    _ScreenSpec('Alumni Connect', '/alumni/', 'assets/01-mobile-app/11-profile-library-390x844.svg'),
    _ScreenSpec('MNIT Students', '/users/', 'assets/01-mobile-app/06-network-hostels-390x844.svg'),
    _ScreenSpec('Campus Feed', '/posts/', 'assets/01-mobile-app/04-core-home-feed-vltc-390x844.svg'),
  ];

  @override
  void initState() {
    super.initState();
    _loadRole();
    _loadTab();
  }

  Future<void> _loadRole() async {
    try {
      final me = await _api.fetchMe();
      final isOwner = me['role'] == 'admin' || me['is_superuser'] == true;
      final uid = me['id']?.toString() ?? '';
      if (mounted) {
        setState(() {
          _isOwner = isOwner;
          _myUserId = uid;
        });
      }
    } catch (_) {
      // Ignore role probe errors; tab load surfaces connectivity issues.
    }
  }

  Future<void> _loadTab() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await _api.fetchList(_tabs[_index].endpoint);
      final ads = (_index == 0 || _index == 1 || _index == 4)
          ? await _api.fetchActiveAds(placement: _index == 0 ? 'chat_list' : 'mobile_banner')
          : const <Map<String, dynamic>>[];
      if (mounted) {
        setState(() {
          _items = rows;
          _ads = ads;
        });
        for (final ad in ads.take(1)) {
          final id = ad['id']?.toString() ?? '';
          if (id.isNotEmpty && !_trackedAdIds.contains(id)) {
            _trackedAdIds.add(id);
            _api.trackAdImpression(id);
          }
        }
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openChatWith(String userId, String name) async {
    try {
      final conv = await _api.startConversation(userId);
      if (!mounted) return;
      await Navigator.push(
        context,
        MaterialPageRoute<void>(
          builder: (_) => ChatScreen(
            conversationId: conv['id'].toString(),
            peerName: name,
            myUserId: _myUserId,
          ),
        ),
      );
      if (_index == 0) _loadTab();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    }
  }

  Future<void> _showCreateGroupDialog() async {
    List<Map<String, dynamic>> users = const [];
    try {
      users = (await _api.fetchList('/users/'))
          .where((u) => u['user_id']?.toString() != _myUserId)
          .toList();
    } catch (_) {}
    if (!mounted) return;
    final nameCtrl = TextEditingController();
    final selected = <String>{};
    final created = await showDialog<Map<String, dynamic>?>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Create Group Chat'),
          content: SizedBox(
            width: 340,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(labelText: 'Group Name (e.g. AIDE 2026)'),
                  ),
                  const SizedBox(height: 10),
                  for (final u in users)
                    CheckboxListTile(
                      dense: true,
                      value: selected.contains(u['user_id'].toString()),
                      title: Text((u['display_name'] ?? 'Member').toString()),
                      subtitle: Text('${u['department'] ?? 'MNIT Jaipur'} · ${u['role'] ?? 'student'}'),
                      onChanged: (v) {
                        setDialogState(() {
                          final uid = u['user_id'].toString();
                          if (v == true) {
                            selected.add(uid);
                          } else {
                            selected.remove(uid);
                          }
                        });
                      },
                    ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, null), child: const Text('Cancel')),
            FilledButton(
              onPressed: () async {
                if (nameCtrl.text.trim().isEmpty) return;
                final grp = await _api.createGroupConversation(nameCtrl.text, selected.toList());
                if (ctx.mounted) Navigator.pop(ctx, grp);
              },
              child: const Text('Create'),
            ),
          ],
        ),
      ),
    );
    nameCtrl.dispose();
    if (created != null && mounted) {
      final members = (created['members'] as List<dynamic>? ?? const []);
      await Navigator.push(
        context,
        MaterialPageRoute<void>(
          builder: (_) => ChatScreen(
            conversationId: created['id'].toString(),
            peerName: (created['name'] ?? 'Group Chat').toString(),
            myUserId: _myUserId,
            isGroup: true,
            memberCount: members.length,
          ),
        ),
      );
      if (_index == 0) _loadTab();
    }
  }

  Future<void> _showNewChatPicker() async {
    List<Map<String, dynamic>> users = const [];
    try {
      users = (await _api.fetchList('/users/'))
          .where((u) => u['user_id']?.toString() != _myUserId)
          .toList();
    } catch (_) {}
    if (!mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: ListView(
          shrinkWrap: true,
          children: [
            ListTile(
              leading: const CircleAvatar(
                backgroundColor: AlmaLinkTheme.terracotta,
                foregroundColor: Colors.white,
                child: Icon(Icons.group_add),
              ),
              title: const Text('Create Group Chat', style: TextStyle(fontWeight: FontWeight.w700)),
              subtitle: const Text('Talk with multiple students & alumni'),
              onTap: () {
                Navigator.pop(ctx);
                _showCreateGroupDialog();
              },
            ),
            const Divider(),
            if (users.isEmpty)
              const Padding(
                padding: EdgeInsets.all(20),
                child: Text('No other students or alumni registered yet.'),
              )
            else
              for (final u in users)
                ListTile(
                  leading: CircleAvatar(
                    child: Text(((u['display_name'] ?? 'M').toString()).substring(0, 1).toUpperCase()),
                  ),
                  title: Text((u['display_name'] ?? 'Member').toString()),
                  subtitle: Text('${u['department'] ?? 'MNIT Jaipur'} · ${u['role'] ?? 'student'}'),
                  onTap: () {
                    Navigator.pop(ctx);
                    _openChatWith(u['user_id'].toString(), (u['display_name'] ?? 'Member').toString());
                  },
                ),
          ],
        ),
      ),
    );
  }

  Future<void> _showNewReelDialog() async {
    final urlCtrl = TextEditingController();
    final captionCtrl = TextEditingController();
    final spotCtrl = TextEditingController();
    final published = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Upload Reel'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: urlCtrl, decoration: const InputDecoration(labelText: 'Direct Video URL (https://...mp4)')),
            const SizedBox(height: 8),
            TextField(controller: captionCtrl, decoration: const InputDecoration(labelText: 'Caption')),
            const SizedBox(height: 8),
            TextField(controller: spotCtrl, decoration: const InputDecoration(labelText: 'Campus spot (optional)')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              if (urlCtrl.text.trim().isEmpty) return;
              await _api.createReel(
                videoUrl: urlCtrl.text,
                caption: captionCtrl.text,
                campusSpot: spotCtrl.text,
              );
              if (ctx.mounted) Navigator.pop(ctx, true);
            },
            child: const Text('Publish'),
          ),
        ],
      ),
    );
    urlCtrl.dispose();
    captionCtrl.dispose();
    spotCtrl.dispose();
    if (published == true) _loadTab();
  }

  Future<void> _showNewPostDialog() async {
    final titleCtrl = TextEditingController();
    final bodyCtrl = TextEditingController();
    final published = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Post'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: titleCtrl, decoration: const InputDecoration(labelText: 'Headline (optional)')),
            const SizedBox(height: 8),
            TextField(controller: bodyCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Share an update or question')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              if (bodyCtrl.text.trim().isEmpty) return;
              await _api.createPost(title: titleCtrl.text, body: bodyCtrl.text);
              if (ctx.mounted) Navigator.pop(ctx, true);
            },
            child: const Text('Publish'),
          ),
        ],
      ),
    );
    titleCtrl.dispose();
    bodyCtrl.dispose();
    if (published == true) _loadTab();
  }

  Future<void> _showOwnerOtpSheet() async {
    final sendEmailCtrl = TextEditingController();
    final verifyEmailCtrl = TextEditingController();
    final verifyCodeCtrl = TextEditingController();
    String purpose = 'verify_email';
    String? feedback;
    String? errText;
    bool busy = false;
    bool loaded = false;
    Map<String, dynamic>? delivery;
    List<dynamic> recentCodes = const [];

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          Future<void> refreshOverview() async {
            try {
              final data = await _api.adminGetOtpOverview();
              if (!ctx.mounted) return;
              setModalState(() {
                delivery = data['email_delivery'] as Map<String, dynamic>?;
                recentCodes = data['recent_codes'] as List<dynamic>? ?? const [];
              });
            } catch (e) {
              if (!ctx.mounted) return;
              setModalState(() => errText = e.toString().replaceFirst('Exception: ', ''));
            }
          }

          if (!loaded) {
            loaded = true;
            busy = true;
            Future.microtask(() async {
              await refreshOverview();
              if (ctx.mounted) setModalState(() => busy = false);
            });
          }

          final configured = delivery?['configured'] == true;
          final mode = delivery?['mode']?.toString() ?? 'unknown';

          return Padding(
            padding: EdgeInsets.only(
              left: 20,
              right: 20,
              top: 20,
              bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('Owner Email OTP System', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text(
                    configured
                        ? '${mode == 'gmail_api' ? 'Gmail API' : 'SMTP'} Live (${delivery?['from_email'] ?? delivery?['host']})'
                        : 'Email sending not live (mode: $mode). Configure GMAIL_* vars on Render for real emails.',
                    style: TextStyle(
                      fontSize: 12,
                      color: configured ? Colors.green.shade800 : Colors.orange.shade900,
                    ),
                  ),
                  const SizedBox(height: 12),
                  const Text('1. Generate & Send 6-Digit OTP', style: TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 6),
                  TextField(
                    controller: sendEmailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(labelText: 'User email', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: purpose,
                    decoration: const InputDecoration(labelText: 'Purpose', border: OutlineInputBorder()),
                    items: const [
                      DropdownMenuItem(value: 'verify_email', child: Text('Email Verification')),
                      DropdownMenuItem(value: 'password_reset', child: Text('Password Reset')),
                    ],
                    onChanged: (v) => setModalState(() => purpose = v ?? 'verify_email'),
                  ),
                  const SizedBox(height: 8),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: AlmaLinkTheme.terracotta),
                    onPressed: busy
                        ? null
                        : () async {
                            if (sendEmailCtrl.text.trim().isEmpty) return;
                            setModalState(() { busy = true; feedback = null; errText = null; });
                            try {
                              final msg = await _api.adminSendOtp(sendEmailCtrl.text, purpose: purpose);
                              verifyEmailCtrl.text = sendEmailCtrl.text.trim().toLowerCase();
                              await refreshOverview();
                              if (ctx.mounted) setModalState(() => feedback = msg);
                            } catch (e) {
                              if (ctx.mounted) setModalState(() => errText = e.toString().replaceFirst('Exception: ', ''));
                            } finally {
                              if (ctx.mounted) setModalState(() => busy = false);
                            }
                          },
                    child: Text(busy ? 'Please wait...' : 'Send 6-Digit OTP'),
                  ),
                  const Divider(height: 24),
                  const Text('2. Verify 6-Digit OTP Code', style: TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 6),
                  TextField(
                    controller: verifyEmailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(labelText: 'User email', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: verifyCodeCtrl,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    decoration: const InputDecoration(labelText: '6-digit OTP code', border: OutlineInputBorder()),
                  ),
                  FilledButton(
                    onPressed: busy
                        ? null
                        : () async {
                            if (verifyEmailCtrl.text.trim().isEmpty || verifyCodeCtrl.text.trim().length != 6) return;
                            setModalState(() { busy = true; feedback = null; errText = null; });
                            try {
                              final msg = await _api.adminVerifyOtp(verifyEmailCtrl.text, verifyCodeCtrl.text);
                              verifyCodeCtrl.clear();
                              await refreshOverview();
                              if (ctx.mounted) setModalState(() => feedback = msg);
                            } catch (e) {
                              if (ctx.mounted) setModalState(() => errText = e.toString().replaceFirst('Exception: ', ''));
                            } finally {
                              if (ctx.mounted) setModalState(() => busy = false);
                            }
                          },
                    child: const Text('Verify OTP Code'),
                  ),
                  if (feedback != null) ...[
                    const SizedBox(height: 10),
                    Text(feedback!, style: const TextStyle(color: Colors.green)),
                  ],
                  if (errText != null) ...[
                    const SizedBox(height: 10),
                    Text(errText!, style: const TextStyle(color: Colors.red)),
                  ],
                  if (recentCodes.isNotEmpty) ...[
                    const Divider(height: 24),
                    const Text('Recent OTP Requests (codes hidden)', style: TextStyle(fontWeight: FontWeight.w700)),
                    for (final item in recentCodes.take(5))
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text((item as Map<String, dynamic>)['user_email'].toString()),
                        subtitle: Text('${item['purpose']} · ${item['status']}'),
                      ),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );

    sendEmailCtrl.dispose();
    verifyEmailCtrl.dispose();
    verifyCodeCtrl.dispose();
  }

  Widget _buildSponsoredCard(Map<String, dynamic> ad) {
    final sponsor = (ad['sponsor_name'] ?? 'Sponsor').toString();
    final title = (ad['title'] ?? '').toString();
    final body = (ad['body'] ?? '').toString();
    final cta = (ad['cta_label'] ?? 'Learn More').toString();
    return Card(
      color: const Color(0xFFFAF3EA),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: Color(0x66B88B4A)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.campaign_outlined, size: 16, color: AlmaLinkTheme.terracotta),
                const SizedBox(width: 6),
                Text('Sponsored · $sponsor', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: AlmaLinkTheme.terracotta)),
              ],
            ),
            const SizedBox(height: 6),
            Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
            if (body.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(body, style: const TextStyle(fontSize: 12.5, color: Colors.black87)),
            ],
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton(
                onPressed: () async {
                  final url = await _api.trackAdClick(ad['id'].toString());
                  if (mounted && url != null) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text('Sponsored link: $url')),
                    );
                  }
                },
                child: Text(cta),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _logout() async {
    await _api.logout();
    widget.onSignedOut();
  }

  @override
  Widget build(BuildContext context) {
    final tab = _tabs[_index];
    return Scaffold(
      appBar: AppBar(
        title: Text(tab.title, style: const TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          if (_isOwner)
            IconButton(
              tooltip: 'Owner Email OTP',
              onPressed: _showOwnerOtpSheet,
              icon: const Icon(Icons.mark_email_read_outlined),
            ),
          IconButton(onPressed: _loadTab, icon: const Icon(Icons.refresh)),
          IconButton(onPressed: _logout, icon: const Icon(Icons.logout)),
        ],
      ),
      floatingActionButton: _index == 0
          ? FloatingActionButton(
              onPressed: _showNewChatPicker,
              backgroundColor: AlmaLinkTheme.terracotta,
              foregroundColor: Colors.white,
              child: const Icon(Icons.chat),
            )
          : _index == 1
              ? FloatingActionButton(
                  onPressed: _showNewReelDialog,
                  backgroundColor: AlmaLinkTheme.terracotta,
                  foregroundColor: Colors.white,
                  child: const Icon(Icons.video_call),
                )
              : _index == 4
                  ? FloatingActionButton(
                      onPressed: _showNewPostDialog,
                      backgroundColor: AlmaLinkTheme.terracotta,
                      foregroundColor: Colors.white,
                      child: const Icon(Icons.add),
                    )
                  : null,
      body: Stack(
        fit: StackFit.expand,
        children: [
          Opacity(
            opacity: 0.34,
            child: SvgPicture.asset(tab.svgAsset, fit: BoxFit.cover, alignment: Alignment.bottomCenter),
          ),
          _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null
                  ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)))
                  : ListView(
                      padding: const EdgeInsets.all(14),
                      children: [
                        if (_items.isEmpty)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 42),
                            child: Text(
                              _index == 0
                                  ? 'No chats yet. Tap the chat button below to message any student or alumni!'
                                  : _index == 1
                                      ? 'No reels yet. Tap the video button below to post a Reel!'
                                      : 'No entries yet.',
                              textAlign: TextAlign.center,
                            ),
                          ),
                        for (int i = 0; i < _items.length; i++) ...[
                          _buildItemCard(_items[i]),
                          if (_index == 4 && _ads.isNotEmpty && ((i + 1) % 3 == 0 || (_items.length < 3 && i == _items.length - 1)))
                            _buildSponsoredCard(_ads[(i ~/ 3) % _ads.length]),
                        ],
                        if ((_index == 0 || _index == 1) && _ads.isNotEmpty)
                          _buildSponsoredCard(_ads.first),
                        const Padding(
                          padding: EdgeInsets.all(12),
                          child: Text(AppConstants.disclaimer, style: TextStyle(fontSize: 11), textAlign: TextAlign.center),
                        ),
                      ],
                    ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) {
          setState(() => _index = i);
          _loadTab();
        },
        destinations: const [
          NavigationDestination(icon: Icon(Icons.chat_bubble_outline), selectedIcon: Icon(Icons.chat_bubble), label: 'Chats'),
          NavigationDestination(icon: Icon(Icons.video_library_outlined), selectedIcon: Icon(Icons.video_library), label: 'Reels'),
          NavigationDestination(icon: Icon(Icons.school_outlined), selectedIcon: Icon(Icons.school), label: 'Alumni'),
          NavigationDestination(icon: Icon(Icons.people_outline), selectedIcon: Icon(Icons.people), label: 'Students'),
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Feed'),
        ],
      ),
    );
  }

  Widget _buildItemCard(Map<String, dynamic> row) {
    if (_index == 0) {
      final isGroup = row['is_group'] == true;
      final members = (row['members'] as List<dynamic>? ?? const []).cast<Map<String, dynamic>>();
      final peer = members.firstWhere(
        (m) => m['user_id']?.toString() != _myUserId,
        orElse: () => members.isNotEmpty ? members.first : <String, dynamic>{},
      );
      final peerName = isGroup
          ? (row['name'] ?? 'Group Chat').toString()
          : (peer['display_name'] ?? 'Member').toString();
      final lastMsg = row['last_message'] as Map<String, dynamic>?;
      final preview = lastMsg != null
          ? (isGroup ? '${lastMsg['sender_name']}: ${lastMsg['body']}' : (lastMsg['body'] ?? '').toString())
          : (isGroup ? '${members.length} members' : 'Tap to start chatting');
      return Card(
        child: ListTile(
          leading: CircleAvatar(
            backgroundColor: isGroup ? AlmaLinkTheme.terracotta : AlmaLinkTheme.royalIndigo,
            foregroundColor: Colors.white,
            child: isGroup
                ? const Icon(Icons.groups, size: 20)
                : Text(peerName.isNotEmpty ? peerName[0].toUpperCase() : 'M'),
          ),
          title: Text(peerName, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text(preview, maxLines: 1, overflow: TextOverflow.ellipsis),
          trailing: const Icon(Icons.chevron_right, color: AlmaLinkTheme.terracotta),
          onTap: () async {
            await Navigator.push(
              context,
              MaterialPageRoute<void>(
                builder: (_) => ChatScreen(
                  conversationId: row['id'].toString(),
                  peerName: peerName,
                  myUserId: _myUserId,
                  isGroup: isGroup,
                  memberCount: members.length,
                ),
              ),
            );
            _loadTab();
          },
        ),
      );
    }

    if (_index == 1) {
      final caption = (row['caption'] ?? 'Campus Reel').toString();
      final author = (row['author_name'] ?? 'Member').toString();
      final spot = (row['campus_spot'] ?? '').toString();
      final likes = row['likes_count']?.toString() ?? '0';
      final isLiked = row['is_liked'] == true;
      final url = (row['playback_url'] ?? '').toString();
      return Card(
        child: ListTile(
          leading: const Icon(Icons.play_circle_fill, size: 36, color: AlmaLinkTheme.terracotta),
          title: Text(caption, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text('$author${spot.isNotEmpty ? ' · $spot' : ''}\n$url', maxLines: 2, overflow: TextOverflow.ellipsis),
          isThreeLine: true,
          trailing: IconButton(
            icon: Icon(isLiked ? Icons.favorite : Icons.favorite_border, color: isLiked ? Colors.red : null),
            tooltip: '$likes likes',
            onPressed: () async {
              await _api.toggleReelLike(row['id'].toString());
              _loadTab();
            },
          ),
        ),
      );
    }

    if (_index == 2 || _index == 3) {
      final name = (row['display_name'] ?? 'Member').toString();
      final userId = row['user_id']?.toString() ?? '';
      final subtitle = _index == 2
          ? '${row['current_role'] ?? 'Alumni'}${row['current_company'] != null && row['current_company'].toString().isNotEmpty ? ' @ ${row['current_company']}' : ''}'
          : (row['department'] ?? row['headline'] ?? 'MNIT Jaipur').toString();
      return Card(
        child: ListTile(
          leading: CircleAvatar(child: Text(name.isNotEmpty ? name[0].toUpperCase() : 'M')),
          title: Text(name, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis),
          trailing: userId.isNotEmpty && userId != _myUserId
              ? IconButton(
                  icon: const Icon(Icons.chat, color: AlmaLinkTheme.terracotta),
                  onPressed: () => _openChatWith(userId, name),
                )
              : null,
        ),
      );
    }

    final title = (row['title'] ?? 'Campus Update').toString();
    final body = (row['body'] ?? '').toString();
    final author = (row['author_name'] ?? '').toString();
    return Card(
      child: ListTile(
        title: Text(title.isEmpty ? author : title, style: const TextStyle(fontWeight: FontWeight.w700)),
        subtitle: Text(body, maxLines: 3, overflow: TextOverflow.ellipsis),
      ),
    );
  }
}

class _ScreenSpec {
  final String title;
  final String endpoint;
  final String svgAsset;
  const _ScreenSpec(this.title, this.endpoint, this.svgAsset);
}
