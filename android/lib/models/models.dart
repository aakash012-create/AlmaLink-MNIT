class FeedPost {
  final String id;
  final String authorName;
  final String department;
  final String verificationStatus;
  final String title;
  final String body;
  final int likesCount;

  const FeedPost({
    required this.id,
    required this.authorName,
    required this.department,
    required this.verificationStatus,
    required this.title,
    required this.body,
    required this.likesCount,
  });

  factory FeedPost.fromJson(Map<String, dynamic> json) => FeedPost(
        id: json['id']?.toString() ?? '',
        authorName: json['author_name']?.toString() ?? 'Member',
        department: json['author_department']?.toString() ?? '',
        verificationStatus: json['author_verification']?.toString() ?? 'unverified',
        title: json['title']?.toString() ?? '',
        body: json['body']?.toString() ?? '',
        likesCount: (json['likes_count'] as num?)?.toInt() ?? 0,
      );
}

class MemberCardModel {
  final String name;
  final String department;
  final String hostel;
  final String headline;
  final bool verifiedAlumni;

  const MemberCardModel({
    required this.name,
    required this.department,
    required this.hostel,
    required this.headline,
    this.verifiedAlumni = false,
  });
}
