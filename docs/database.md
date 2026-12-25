# AlmaLink MNIT — Database Design

All tables use **UUID primary keys** (`uuid4`), UTC timestamps, foreign keys, unique constraints, and indexes for branch, year, skills, deadlines, and moderation status.

| Domain | Core Tables | Key Constraints & Privacy Rules |
|---|---|---|
| Accounts | `accounts_user`, `accounts_emailverificationcode` | Normalized unique `email`, Argon2 password hash, soft deactivation (`account_status='deleted'`) |
| Profiles | `profiles_profile` | One-to-one with User; `private_phone` & `enrollment_ref` stripped from public serializers; indexes on `(department, admission_year)` and `(academic_status, graduation_year)` |
| Verification | `verification_verificationrequest` | Stores opaque `evidence_key` only; never returned publicly; supports `student_to_alumni` persistent transition |
| Network | `connections_connection`, `connections_follow`, `connections_block` | Unique pairs (`uniq_connection_pair`, `uniq_follow_pair`, `uniq_block_pair`) |
| Feed & Comments | `feed_post`, `feed_postmedia`, `feed_like`, `feed_bookmark`, `comments_comment` | Soft delete (`is_deleted`); unique like & bookmark per `(user, post)` |
| Mentorship | `mentorship_mentorprofile`, `mentorship_mentorshiprequest`, `mentorship_mentorshipsession` | Opt-in mentor profiles; mentor/mentee FK to `User` |
| Alumni | `alumni_alumniprofile`, `alumni_alumniexperience` | Extends persistent `User` (zero duplicate accounts after graduation) |
| Opportunities | `opportunities_opportunity`, `opportunities_opportunitybookmark`, `opportunities_application` | Unique `(applicant, opportunity)` ensuring idempotent apply |
| Messaging | `messaging_conversation`, `messaging_conversationmember`, `messaging_message`, `messaging_attachment` | Unique `(conversation, user)`; strict membership check on every read/write |
| Phase 2 & Later | `events_event`, `events_eventregistration`, `projects_projectpost`, `projects_projectapplication`, `marketplace_listing`, `lost_found_lostfounditem`, `knowledge_knowledgepost`, `memories_batchmemory` | Unique registrations & teammate applications |
| Notifications | `notifications_notification`, `notifications_devicetoken` | FCM device token unique constraint |
| Safety | `moderation_report`, `moderation_moderationaction`, `moderation_auditlog` | Immutable audit entries (`on_delete=PROTECT` on moderator action FK) |
