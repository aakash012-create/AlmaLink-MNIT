from django.contrib import admin

from .models import Reel, ReelLike


@admin.register(Reel)
class ReelAdmin(admin.ModelAdmin):
    list_display = ("caption", "author", "campus_spot", "created_at")
    search_fields = ("caption", "author__email", "campus_spot")


@admin.register(ReelLike)
class ReelLikeAdmin(admin.ModelAdmin):
    list_display = ("reel", "user", "created_at")
