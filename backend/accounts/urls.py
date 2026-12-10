"""URL configuration for the accounts app (mounted at /api/auth/)."""

from django.urls import path

from accounts.views import RegisterView

urlpatterns = [
    path("register", RegisterView.as_view(), name="register"),
]
