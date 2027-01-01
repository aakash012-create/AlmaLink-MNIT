"""Versioned API URL routing under /api/v1/ + OpenAPI docs + health check (Blueprint Page 9)."""
from django.contrib import admin
from django.http import JsonResponse
from django.urls import path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.accounts.views import (
    AdminOtpOverviewView, AdminOtpSendView, AdminOtpVerifyView,
    AdminOverviewView, AuthConfigView, GoogleAuthView, LoginView, LogoutView, MeView,
    OwnerApprovalDecisionView, OwnerApprovalQueueView, PasswordResetConfirmView,
    PasswordResetRequestView, RefreshView, RegisterView, ResendEmailOtpView, VerifyEmailView,
)
from apps.ads.views import (
    ActiveAdsListView, AdClickView, AdImpressionView, AdminAdsDetailView, AdminAdsListCreateView,
)
from apps.campus_live.views import (
    CampusPingDeleteView, CampusPingJoinToggleView, CampusPingListCreateView,
    PollDeleteView, PollListCreateView, PollVoteView,
    StoryDeleteView, StoryListCreateView, StoryMediaStreamView, StoryViewMarkView,
)
from apps.reels.views import (
    ReelBookmarkToggleView, ReelCommentDeleteView, ReelCommentListCreateView,
    ReelDetailView, ReelLikeToggleView, ReelListCreateView, ReelStreamView,
)
from apps.alumni.views import AlumniDirectoryView, OwnAlumniProfileView
from apps.comments.views import CommentDeleteView, PostCommentListCreateView
from apps.connections.views import (
    BlockListCreateView, ConnectionListCreateView, ConnectionRespondView,
    FollowToggleView, UnblockView,
)
from apps.events.views import EventListCreateView, EventRegisterView
from apps.feed.views import (
    PostBookmarkToggleView, PostDetailView, PostLikeToggleView,
    PostListCreateView, PostMediaStreamView,
)
from apps.knowledge.views import KnowledgeListCreateView, KnowledgeUpvoteView
from apps.lost_found.views import LostFoundDetailView, LostFoundListCreateView
from apps.marketplace.views import ListingDetailView, ListingListCreateView
from apps.memories.views import BatchMemoryListCreateView
from apps.mentorship.views import (
    MentorListView, MentorOptInView, MentorshipRequestListCreateView, MentorshipRespondView,
)
from apps.messaging.views import (
    ChatAttachmentStreamView, ConversationAcceptView, ConversationAddMembersView,
    ConversationLeaveView, ConversationListCreateView, ConversationMarkReadView,
    ConversationMessagesView, ConversationMuteView, ConversationPinView,
    ConversationUnreadCountView, MessageDetailView, MessageReactView,
)
from apps.moderation.views import (
    AuditLogListView, ReportActionView, ReportCreateView, ReportQueueView,
)
from apps.notifications.views import (
    NotificationListView, NotificationMarkAllReadView, NotificationReadView, RegisterDeviceTokenView,
)
from apps.opportunities.views import (
    OpportunityApplyView, OpportunityBookmarkToggleView,
    OpportunityDetailView, OpportunityListCreateView,
)
from apps.profiles.views import (
    OwnAvatarUploadView, OwnProfileView, ProfileAvatarStreamView, PublicProfileDetailView, UserDirectoryView,
)
from apps.projects.views import ProjectApplyView, ProjectListCreateView
from apps.verification.views import (
    ReviewVerificationView, SubmitVerificationView, VerificationQueueView,
)


admin.site.site_header = "LinkUp MNIT Admin"
admin.site.site_title = "LinkUp MNIT"
admin.site.index_title = "LinkUp MNIT Administration"


def healthz(_request):
    return JsonResponse({"status": "ok", "service": "LinkUp MNIT API", "version": "1.0.0"})


urlpatterns = [
    path("healthz", healthz, name="healthz"),
    path("admin/", admin.site.urls),
    # OpenAPI / Swagger documentation (Blueprint Page 9)
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),

    # Auth & Entry
    path("api/v1/auth/config/", AuthConfigView.as_view()),
    path("api/v1/auth/register/", RegisterView.as_view()),
    path("api/v1/auth/google/", GoogleAuthView.as_view()),
    path("api/v1/auth/login/", LoginView.as_view()),
    path("api/v1/auth/refresh/", RefreshView.as_view()),
    path("api/v1/auth/logout/", LogoutView.as_view()),
    path("api/v1/auth/verify-email/", VerifyEmailView.as_view()),
    path("api/v1/auth/resend-otp/", ResendEmailOtpView.as_view()),
    path("api/v1/auth/password-reset/", PasswordResetRequestView.as_view()),
    path("api/v1/auth/password-reset/confirm/", PasswordResetConfirmView.as_view()),
    path("api/v1/auth/me/", MeView.as_view()),

    # Owner Dashboard & Access Approvals
    path("api/v1/admin/overview/", AdminOverviewView.as_view()),
    path("api/v1/admin/pending-users/", OwnerApprovalQueueView.as_view()),
    path("api/v1/admin/pending-users/<uuid:pk>/decision/", OwnerApprovalDecisionView.as_view()),
    path("api/v1/admin/otp/", AdminOtpOverviewView.as_view()),
    path("api/v1/admin/otp/send/", AdminOtpSendView.as_view()),
    path("api/v1/admin/otp/verify/", AdminOtpVerifyView.as_view()),

    # Profiles & Directory
    path("api/v1/profile/me/", OwnProfileView.as_view()),
    path("api/v1/profile/me/avatar/", OwnAvatarUploadView.as_view()),
    path("api/v1/profile/<uuid:user_id>/avatar/", ProfileAvatarStreamView.as_view()),
    path("api/v1/users/", UserDirectoryView.as_view()),
    path("api/v1/users/<uuid:user_id>/", PublicProfileDetailView.as_view()),

    # Verification
    path("api/v1/verification/", SubmitVerificationView.as_view()),
    path("api/v1/admin/verifications/", VerificationQueueView.as_view()),
    path("api/v1/admin/verifications/<uuid:pk>/review/", ReviewVerificationView.as_view()),

    # Connections, Follows & Blocks
    path("api/v1/connections/", ConnectionListCreateView.as_view()),
    path("api/v1/connections/<uuid:pk>/respond/", ConnectionRespondView.as_view()),
    path("api/v1/follows/<uuid:user_id>/", FollowToggleView.as_view()),
    path("api/v1/blocks/", BlockListCreateView.as_view()),
    path("api/v1/blocks/<uuid:user_id>/", UnblockView.as_view()),

    # Feed & Comments
    path("api/v1/posts/", PostListCreateView.as_view()),
    path("api/v1/posts/media/<uuid:media_id>/", PostMediaStreamView.as_view()),
    path("api/v1/posts/<uuid:pk>/", PostDetailView.as_view()),
    path("api/v1/posts/<uuid:pk>/like/", PostLikeToggleView.as_view()),
    path("api/v1/posts/<uuid:pk>/bookmark/", PostBookmarkToggleView.as_view()),
    path("api/v1/posts/<uuid:post_id>/comments/", PostCommentListCreateView.as_view()),
    path("api/v1/comments/<uuid:pk>/", CommentDeleteView.as_view()),

    # Mentorship
    path("api/v1/mentors/", MentorListView.as_view()),
    path("api/v1/mentorship/profile/", MentorOptInView.as_view()),
    path("api/v1/mentorship/requests/", MentorshipRequestListCreateView.as_view()),
    path("api/v1/mentorship/requests/<uuid:pk>/respond/", MentorshipRespondView.as_view()),

    # Alumni
    path("api/v1/alumni/", AlumniDirectoryView.as_view()),
    path("api/v1/alumni/me/", OwnAlumniProfileView.as_view()),

    # Opportunities
    path("api/v1/opportunities/", OpportunityListCreateView.as_view()),
    path("api/v1/opportunities/<uuid:pk>/", OpportunityDetailView.as_view()),
    path("api/v1/opportunities/<uuid:pk>/bookmark/", OpportunityBookmarkToggleView.as_view()),
    path("api/v1/opportunities/<uuid:pk>/apply/", OpportunityApplyView.as_view()),

    # Messaging (1-to-1 DMs & Group Chats)
    path("api/v1/conversations/", ConversationListCreateView.as_view()),
    path("api/v1/conversations/unread-count/", ConversationUnreadCountView.as_view()),
    path("api/v1/conversations/attachments/<uuid:attachment_id>/", ChatAttachmentStreamView.as_view()),
    path("api/v1/conversations/<uuid:conversation_id>/messages/", ConversationMessagesView.as_view()),
    path("api/v1/conversations/<uuid:conversation_id>/messages/<uuid:message_id>/", MessageDetailView.as_view()),
    path("api/v1/conversations/<uuid:conversation_id>/messages/<uuid:message_id>/react/", MessageReactView.as_view()),
    path("api/v1/conversations/<uuid:conversation_id>/accept/", ConversationAcceptView.as_view()),
    path("api/v1/conversations/<uuid:conversation_id>/members/", ConversationAddMembersView.as_view()),
    path("api/v1/conversations/<uuid:conversation_id>/leave/", ConversationLeaveView.as_view()),
    path("api/v1/conversations/<uuid:conversation_id>/mute/", ConversationMuteView.as_view()),
    path("api/v1/conversations/<uuid:conversation_id>/pin/", ConversationPinView.as_view()),
    path("api/v1/conversations/<uuid:conversation_id>/read/", ConversationMarkReadView.as_view()),

    # Notifications & FCM Device Tokens
    path("api/v1/notifications/", NotificationListView.as_view()),
    path("api/v1/notifications/read-all/", NotificationMarkAllReadView.as_view()),
    path("api/v1/notifications/<uuid:pk>/read/", NotificationReadView.as_view()),
    path("api/v1/notifications/device-token/", RegisterDeviceTokenView.as_view()),

    # Phase 2 & Later Modules
    path("api/v1/events/", EventListCreateView.as_view()),
    path("api/v1/events/<uuid:pk>/register/", EventRegisterView.as_view()),
    path("api/v1/projects/", ProjectListCreateView.as_view()),
    path("api/v1/projects/<uuid:pk>/apply/", ProjectApplyView.as_view()),
    path("api/v1/marketplace/", ListingListCreateView.as_view()),
    path("api/v1/marketplace/<uuid:pk>/", ListingDetailView.as_view()),
    path("api/v1/lost-found/", LostFoundListCreateView.as_view()),
    path("api/v1/lost-found/<uuid:pk>/", LostFoundDetailView.as_view()),
    path("api/v1/knowledge/", KnowledgeListCreateView.as_view()),
    path("api/v1/knowledge/<uuid:pk>/upvote/", KnowledgeUpvoteView.as_view()),
    path("api/v1/memories/", BatchMemoryListCreateView.as_view()),

    # Trust, Reports, Moderation & Audit Logs
    path("api/v1/reports/", ReportCreateView.as_view()),
    path("api/v1/admin/reports/", ReportQueueView.as_view()),
    path("api/v1/admin/reports/<uuid:pk>/action/", ReportActionView.as_view()),
    path("api/v1/admin/audit-logs/", AuditLogListView.as_view()),

    # Sponsored Ads & Owner Ads Manager
    path("api/v1/ads/", ActiveAdsListView.as_view()),
    path("api/v1/ads/<uuid:pk>/impression/", AdImpressionView.as_view()),
    path("api/v1/ads/<uuid:pk>/click/", AdClickView.as_view()),
    path("api/v1/admin/ads/", AdminAdsListCreateView.as_view()),
    path("api/v1/admin/ads/<uuid:pk>/", AdminAdsDetailView.as_view()),

    # Vertical Reels (short video uploads)
    path("api/v1/reels/", ReelListCreateView.as_view()),
    path("api/v1/reels/<uuid:pk>/", ReelDetailView.as_view()),
    path("api/v1/reels/<uuid:pk>/stream/", ReelStreamView.as_view()),
    path("api/v1/reels/<uuid:pk>/like/", ReelLikeToggleView.as_view()),
    path("api/v1/reels/<uuid:pk>/bookmark/", ReelBookmarkToggleView.as_view()),
    path("api/v1/reels/<uuid:pk>/comments/", ReelCommentListCreateView.as_view()),
    path("api/v1/reels/comments/<uuid:pk>/", ReelCommentDeleteView.as_view()),

    # Interactive Campus Live (24h Stories, Live Polls, Hangout/Ride-Share Pings)
    path("api/v1/stories/", StoryListCreateView.as_view()),
    path("api/v1/stories/<uuid:pk>/", StoryDeleteView.as_view()),
    path("api/v1/stories/<uuid:pk>/media/", StoryMediaStreamView.as_view()),
    path("api/v1/stories/<uuid:pk>/view/", StoryViewMarkView.as_view()),
    path("api/v1/polls/", PollListCreateView.as_view()),
    path("api/v1/polls/<uuid:pk>/", PollDeleteView.as_view()),
    path("api/v1/polls/<uuid:pk>/vote/", PollVoteView.as_view()),
    path("api/v1/pings/", CampusPingListCreateView.as_view()),
    path("api/v1/pings/<uuid:pk>/", CampusPingDeleteView.as_view()),
    path("api/v1/pings/<uuid:pk>/join/", CampusPingJoinToggleView.as_view()),
]
