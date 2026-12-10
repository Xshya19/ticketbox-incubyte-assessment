"""Serializers for the accounts app: validation and representation."""

from typing import Any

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
    password = serializers.CharField(write_only=True)


class RegisterSerializer(serializers.Serializer):
    """Registration input.

    Note (Phase 1, commit #7): `role` is accepted here and passed to the
    service. Commit #10/#11 removes it — role must never be settable via
    the API (plan A1); this naive first pass is what that test catches.
    """

    email = serializers.EmailField(validators=[UniqueValidator(queryset=CustomUser.objects.all())])
    full_name = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True)
    password2 = serializers.CharField(write_only=True)
    role = serializers.ChoiceField(
        choices=CustomUser.Role.choices, required=False, default=CustomUser.Role.USER
    )

    def validate_password(self, value: str) -> str:
        has_letter = any(char.isalpha() for char in value)
        has_digit = any(char.isdigit() for char in value)
        if len(value) < 8 or not has_letter or not has_digit:
            raise serializers.ValidationError(PASSWORD_POLICY_MESSAGE)
        return value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["password"] != attrs["password2"]:
            raise serializers.ValidationError({"password2": "Passwords do not match."})
        return attrs
