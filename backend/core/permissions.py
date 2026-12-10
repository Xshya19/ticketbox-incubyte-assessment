"""Permissions shared by TicketBox apps."""

from rest_framework.permissions import BasePermission


class IsAdminRole(BasePermission):
    """Allows access only to authenticated users whose role is ``admin``.

    Used after ``IsAuthenticated``: unauthenticated requests are 401
    (``INVALID_TOKEN``) from the auth class, authenticated non-admins
    are 403 (``FORBIDDEN``) from here.
    """

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and getattr(user, "role", None) == "admin")
