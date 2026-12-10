"""Views for the accounts app.

Views never touch the ORM: they validate input with a serializer, call a
service, and render the response. Error bodies use the TicketBox envelope
``{"code", "message", "details?"}``.
"""

from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.serializers import RegisterSerializer, UserSerializer
from accounts.services import issue_tokens, register_user


class RegisterView(APIView):
    """POST /api/auth/register — public. Creates the user and logs them in."""

    permission_classes = [AllowAny]

    def post(self, request: Request) -> Response:
        serializer = RegisterSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "code": "VALIDATION_ERROR",
                    "message": "Validation failed.",
                    "details": serializer.errors,
                },
                status=400,
            )
        data = serializer.validated_data
        user = register_user(
            email=data["email"],
            full_name=data["full_name"],
            password=data["password"],
            role=data.get("role", "user"),
        )
        return Response(
            {**issue_tokens(user), "user": UserSerializer(user).data},
            status=201,
        )
