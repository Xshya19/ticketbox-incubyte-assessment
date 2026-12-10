"""Services for the accounts app: transactions and rules.

Views never touch the ORM; serializers own validation and
representation. Everything here is a plain function over the model.
"""

from django.contrib.auth import authenticate
from django.db import transaction
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import CustomUser


def authenticate_user(*, email: str, password: str) -> CustomUser | None:
    """Return the user for valid credentials, else None.

    One generic None for both unknown-email and wrong-password: the view
    reports the same message either way (no user enumeration).
    """
    user = authenticate(username=email, password=password)
    return user if isinstance(user, CustomUser) else None


def register_user(
    *, email: str, full_name: str, password: str, role: str = CustomUser.Role.USER
) -> CustomUser:
    """Create a user with a hashed password. `role` defaults to `user`."""
    with transaction.atomic():
        return CustomUser.objects.create_user(
            email=email, full_name=full_name, password=password, role=role
        )


def issue_tokens(user: CustomUser) -> dict[str, str]:
    """Issue a refresh/access pair carrying `user_id`, `email` and `role`."""
    refresh = RefreshToken.for_user(user)
    refresh["email"] = user.email
    refresh["role"] = user.role
    access = refresh.access_token
    access["email"] = user.email
    access["role"] = user.role
    return {"access": str(access), "refresh": str(refresh)}
