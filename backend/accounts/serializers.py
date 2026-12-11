"""Serializers for the accounts app: validation and representation."""

from typing import Any

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework.validators import UniqueValidator

from accounts.models import CustomUser

PASSWORD_POLICY_MESSAGE = (
    "Password must be at least 8 characters long and contain at least one letter and one digit."
)


class UserSerializer(serializers.ModelSerializer):
    """Public representation of a user. Never includes the password."""

    class Meta:
        model = CustomUser
        fields = ("id", "email", "full_name", "role")
        read_only_fields = fields


class LoginSerializer(serializers.Serializer):
    """Login input: email + password, nothing else."""

    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)

    def validate_email(self, value: str) -> str:
        # Emails are stored lowercased (B1); normalise at the boundary
        # so login is case-insensitive on the whole address.
        return value.lower()


class RegisterSerializer(serializers.Serializer):
    """Registration input.

    `role` is deliberately absent: it is never settable via the API
    (plan A1) and defaults to `user` on the model. A payload containing
    `role` is silently ignored — DRF drops undeclared fields.
    """

    email = serializers.EmailField(validators=[UniqueValidator(queryset=CustomUser.objects.all())])
    full_name = serializers.CharField(max_length=150)

    def validate_email(self, value: str) -> str:
        # Emails are stored lowercased (B1); normalise at the boundary
        # so a second spelling of an existing address is caught.
        return value.lower()

    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    password2 = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)

    def validate_password(self, value: str) -> str:
        has_letter = any(char.isalpha() for char in value)
        has_digit = any(char.isdigit() for char in value)
        if len(value) < 8 or not has_letter or not has_digit:
            raise serializers.ValidationError(PASSWORD_POLICY_MESSAGE)
        return value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["password"] != attrs["password2"]:
            raise serializers.ValidationError({"password2": "Passwords do not match."})
        # The AUTH_PASSWORD_VALIDATORS in settings were dead config until
        # now: enforce similarity/common/numeric rules at the API boundary
        # (seeded/demo users created via the ORM are unaffected).
        candidate = CustomUser(email=attrs["email"], full_name=attrs["full_name"])
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)}) from exc
        return attrs
