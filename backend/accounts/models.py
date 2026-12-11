"""Custom user model for TicketBox (Phase 1).

Email is the login identifier (`USERNAME_FIELD = "email"`); the inherited
`username` field is removed. `role` is `user` by default and is never
settable via the API — admins are granted only by the `make_admin`
management command or the dev seed command.
"""

from django.contrib.auth.base_user import BaseUserManager
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models.functions import Lower


class CustomUserManager(BaseUserManager["CustomUser"]):
    """Manager for CustomUser: creates users by email, never username."""

    def create_user(self, email, full_name="", password=None, **extra_fields):
        if not email:
            raise ValueError("Users must have an email address.")
        # normalize_email lowercases only the domain; login and
        # registration must be case-insensitive on the whole address,
        # so lowercase it fully here (B1).
        email = self.normalize_email(email).lower()
        user = self.model(email=email, full_name=full_name, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, full_name="", password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("role", CustomUser.Role.ADMIN)
        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")
        return self.create_user(email, full_name, password, **extra_fields)


class CustomUser(AbstractUser):
    """TicketBox user: email login, display name, user/admin role."""

    class Role(models.TextChoices):
        USER = "user", "User"
        ADMIN = "admin", "Admin"

    username = None  # type: ignore[assignment]
    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=150)
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.USER)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    objects = CustomUserManager()  # type: ignore[assignment, misc]

    class Meta:
        constraints = [models.UniqueConstraint(Lower("email"), name="user_email_ci_unique")]

    def __str__(self) -> str:
        return self.email
