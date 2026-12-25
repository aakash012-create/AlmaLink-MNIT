import uuid
from django.conf import settings
from django.db import models


class Listing(models.Model):
    class Category(models.TextChoices):
        BOOKS = "books", "Books & Notes"
        CYCLES = "cycles", "Cycles"
        CALCULATORS = "calculators", "Calculators"
        ELECTRONICS = "electronics", "Electronics"
        OTHER = "other", "Hostel Essentials"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seller = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="listings")
    title = models.CharField(max_length=140)
    category = models.CharField(max_length=24, choices=Category.choices, default=Category.BOOKS)
    price_inr = models.PositiveIntegerField()
    condition = models.CharField(max_length=40, default="Good")
    description = models.TextField(blank=True, default="")
    status = models.CharField(max_length=20, default="available")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class ListingImage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name="images")
    storage_key = models.CharField(max_length=255)
