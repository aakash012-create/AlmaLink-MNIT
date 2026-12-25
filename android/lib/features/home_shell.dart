import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../core/constants.dart';
import '../core/theme.dart';
import '../services/api_service.dart';

/// Live Android shell connected to Django /api/v1/ with Blueprint bottom navigation:
/// Home, Network, Messages, Explore, Profile.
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
  String? _error;
  List<Map<String, dynamic>> _items = const [];

  static const _tabs = [
    _ScreenSpec('Home Feed', '/posts/', 'assets/01-mobile-app/04-core-home-feed-vltc-390x844.svg'),
    _ScreenSpec('Network & Hostels', '/users/', 'assets/01-mobile-app/06-network-hostels-390x844.svg'),
    _ScreenSpec('Messages', '/conversations/', 'assets/01-mobile-app/09-messages-annapurna-courtyard-390x844.svg'),
    _ScreenSpec('Events & Explore', '/events/', 'assets/01-mobile-app/10-explore-grounds-390x844.svg'),
    _ScreenSpec('Alumni & Mentors', '/mentors/', 'assets/01-mobile-app/11-profile-library-390x844.svg'),
  ];

  @override
  void initState() {
    super.initState();
    _loadTab();
  }

  Future<void> _loadTab() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await _api.fetchList(_tabs[_index].endpoint);
      if (mounted) setState(() => _items = rows);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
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
          IconButton(onPressed: _loadTab, icon: const Icon(Icons.refresh)),
          IconButton(onPressed: _logout, icon: const Icon(Icons.logout)),
        ],
      ),
      floatingActionButton: _index == 0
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
            opacity: 0.38,
            child: SvgPicture.asset(tab.svgAsset, fit: BoxFit.cover, alignment: Alignment.bottomCenter),
          ),
          _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null
                  ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)))
                  : _items.isEmpty
                      ? const Center(child: Text('No entries yet.'))
                      : ListView.builder(
                          padding: const EdgeInsets.all(14),
                          itemCount: _items.length + 1,
                          itemBuilder: (context, i) {
                            if (i == _items.length) {
                              return const Padding(
                                padding: EdgeInsets.all(12),
                                child: Text(AppConstants.disclaimer, style: TextStyle(fontSize: 11), textAlign: TextAlign.center),
                              );
                            }
                            final row = _items[i];
                            final title = (row['title'] ?? row['display_name'] ?? row['id'] ?? 'Item').toString();
                            final subtitle = (row['body'] ?? row['headline'] ?? row['venue'] ?? row['department'] ?? '').toString();
                            return Card(
                              child: ListTile(
                                title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
                                subtitle: subtitle.isEmpty ? null : Text(subtitle, maxLines: 2, overflow: TextOverflow.ellipsis),
                                trailing: const Icon(Icons.chevron_right, color: AlmaLinkTheme.terracotta),
                              ),
                            );
                          },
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
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.people_outline), selectedIcon: Icon(Icons.people), label: 'Network'),
          NavigationDestination(icon: Icon(Icons.chat_bubble_outline), selectedIcon: Icon(Icons.chat_bubble), label: 'Messages'),
          NavigationDestination(icon: Icon(Icons.explore_outlined), selectedIcon: Icon(Icons.explore), label: 'Explore'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'Profile'),
        ],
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
