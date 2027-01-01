from rest_framework import serializers

from apps.profiles.serializers import resolve_user_avatar_url
from .models import CampusPing, Poll, Story


def _display_name(user) -> str:
    try:
        name = user.profile.display_name
        if name:
            return name
    except Exception:
        pass
    return user.email.split("@")[0] if getattr(user, "email", "") else "Member"


def _department(user) -> str:
    try:
        return user.profile.department or ""
    except Exception:
        return ""


class StorySerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(source="author.id", read_only=True)
    author_name = serializers.SerializerMethodField()
    author_avatar_url = serializers.SerializerMethodField()
    media_url = serializers.SerializerMethodField()
    is_viewed = serializers.SerializerMethodField()
    views_count = serializers.SerializerMethodField()

    class Meta:
        model = Story
        fields = (
            "id", "author_id", "author_name", "author_avatar_url",
            "caption", "campus_spot", "bg_style", "media_url",
            "is_viewed", "views_count", "created_at", "expires_at",
        )

    def get_author_name(self, obj: Story) -> str:
        return _display_name(obj.author)

    def get_author_avatar_url(self, obj: Story) -> str:
        return resolve_user_avatar_url(obj.author, request=self.context.get("request"))

    def get_media_url(self, obj: Story) -> str:
        if obj.image_url:
            return obj.image_url
        if obj.image_file:
            rel = f"/api/v1/stories/{obj.id}/media/"
            req = self.context.get("request")
            return req.build_absolute_uri(rel) if req else rel
        return ""

    def get_is_viewed(self, obj: Story) -> bool:
        req = self.context.get("request")
        me = getattr(req, "user", None)
        if not me or not me.is_authenticated:
            return False
        if obj.author_id == me.id:
            return True
        views = obj.views.all()
        return any(v.user_id == me.id for v in views)

    def get_views_count(self, obj: Story) -> int:
        return len(obj.views.all())


class PollSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(source="author.id", read_only=True)
    author_name = serializers.SerializerMethodField()
    author_avatar_url = serializers.SerializerMethodField()
    options = serializers.SerializerMethodField()
    total_votes = serializers.SerializerMethodField()
    my_option_id = serializers.SerializerMethodField()

    class Meta:
        model = Poll
        fields = (
            "id", "conversation", "author_id", "author_name", "author_avatar_url",
            "question", "is_active", "options", "total_votes", "my_option_id", "created_at",
        )

    def get_author_name(self, obj: Poll) -> str:
        return _display_name(obj.author)

    def get_author_avatar_url(self, obj: Poll) -> str:
        return resolve_user_avatar_url(obj.author, request=self.context.get("request"))

    def _vote_summary(self, obj: Poll):
        cache_key = f"_vote_summary_{obj.id}"
        cached = getattr(obj, cache_key, None)
        if cached is not None:
            return cached
        votes = list(obj.votes.all())
        counts: dict[str, int] = {}
        my_opt = None
        req = self.context.get("request")
        me = getattr(req, "user", None)
        me_id = me.id if me and me.is_authenticated else None
        for v in votes:
            key = str(v.option_id)
            counts[key] = counts.get(key, 0) + 1
            if me_id and v.user_id == me_id:
                my_opt = key
        res = (len(votes), counts, my_opt)
        setattr(obj, cache_key, res)
        return res

    def get_options(self, obj: Poll):
        total, counts, _ = self._vote_summary(obj)
        items = []
        for opt in obj.options.all():
            oid = str(opt.id)
            cnt = counts.get(oid, 0)
            pct = round((cnt * 100) / total) if total > 0 else 0
            items.append({"id": oid, "text": opt.text, "votes_count": cnt, "percentage": pct})
        return items

    def get_total_votes(self, obj: Poll) -> int:
        total, _, _ = self._vote_summary(obj)
        return total

    def get_my_option_id(self, obj: Poll):
        _, _, my_opt = self._vote_summary(obj)
        return my_opt


class CampusPingSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(source="author.id", read_only=True)
    author_name = serializers.SerializerMethodField()
    author_department = serializers.SerializerMethodField()
    author_avatar_url = serializers.SerializerMethodField()
    joined_count = serializers.SerializerMethodField()
    is_joined = serializers.SerializerMethodField()
    is_full = serializers.SerializerMethodField()
    participants = serializers.SerializerMethodField()

    class Meta:
        model = CampusPing
        fields = (
            "id", "author_id", "author_name", "author_department", "author_avatar_url",
            "category", "title", "location", "when_label", "max_people", "note",
            "joined_count", "is_joined", "is_full", "participants",
            "created_at", "expires_at",
        )

    def get_author_name(self, obj: CampusPing) -> str:
        return _display_name(obj.author)

    def get_author_department(self, obj: CampusPing) -> str:
        return _department(obj.author)

    def get_author_avatar_url(self, obj: CampusPing) -> str:
        return resolve_user_avatar_url(obj.author, request=self.context.get("request"))

    def get_joined_count(self, obj: CampusPing) -> int:
        return len(obj.joins.all())

    def get_is_joined(self, obj: CampusPing) -> bool:
        req = self.context.get("request")
        me = getattr(req, "user", None)
        if not me or not me.is_authenticated:
            return False
        return any(j.user_id == me.id for j in obj.joins.all())

    def get_is_full(self, obj: CampusPing) -> bool:
        if not obj.max_people:
            return False
        return len(obj.joins.all()) >= obj.max_people

    def get_participants(self, obj: CampusPing):
        req = self.context.get("request")
        return [
            {
                "user_id": str(j.user_id),
                "display_name": _display_name(j.user),
                "avatar_url": resolve_user_avatar_url(j.user, request=req),
            }
            for j in list(obj.joins.all())[:6]
        ]
