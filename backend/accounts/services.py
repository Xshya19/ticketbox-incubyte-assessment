"""Services for the accounts app: transactions and rules.

Views never touch the ORM; serializers own validation and
representation. Everything here is a plain function over the model.
"""

from django.contrib.auth import authenticate
from django.db import IntegrityError, transaction
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import CustomUser
from core.exceptions import DomainError


def authenticate_user(*, email: str, password: str) -> CustomUser | None:
    """Return the user for valid credentials, else None.

    One generic None for both unknown-email and wrong-password: the view
    reports the same message either way (no user enumeration).
    """
    # Stored emails are lowercased (B1), so look up lowercased too:
    # a user registered as User@x.com logs in as user@x.com.
    user = authenticate(username=email.lower(), password=password)
    return user if isinstance(user, CustomUser) else None


def promote_to_admin(*, email: str) -> CustomUser:
    """Grant the admin role to an existing user.

    This and the dev seed are the only ways to become an admin (plan A1).
    Raises CustomUser.DoesNotExist when no user has the email. Only the
    app role is changed; Django admin-site access (`is_staff`) is not.
    """
    user = CustomUser.objects.get(email=email)
    user.role = CustomUser.Role.ADMIN
    user.save(update_fields=["role"])
    return user


def register_user(*, email: str, full_name: str, password: str) -> CustomUser:
    """Create a user with a hashed password. Role always defaults to `user`.

    The serializer's UniqueValidator is only a pre-check: two
    simultaneous registrations with the same email can both pass it,
    so the loser hits the DB unique constraint. Catch that
    IntegrityError (B2) and report it as 400 VALIDATION_ERROR with
    the email detail, never a 500 INTERNAL_ERROR.
    """
    try:
        with transaction.atomic():
            return CustomUser.objects.create_user(
                email=email, full_name=full_name, password=password
            )
    except IntegrityError:
        raise DomainError(
            "VALIDATION_ERROR",
            "Validation failed.",
            status=400,
            details={"email": ["A user with this email already exists."]},
        ) from None


def issue_tokens(user: CustomUser) -> dict[str, str]:
    """Issue a refresh/access pair carrying `user_id`, `email` and `role`."""
    refresh = RefreshToken.for_user(user)
    refresh["email"] = user.email
    refresh["role"] = user.role
    access = refresh.access_token
    access["email"] = user.email
    access["role"] = user.role
    return {"access": str(access), "refresh": str(refresh)}
