"""Views for the accounts app.

Views never touch the ORM: they validate input with a serializer, call a
service, and render the response. Error bodies use the shared TicketBox
envelope (plan §5.4): ``{"error": {"code", "message", "details?"}}``.
"""

from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenBackendError, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings as jwt_api_settings
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from accounts.serializers import LoginSerializer, RegisterSerializer, UserSerializer
from accounts.services import authenticate_user, issue_tokens, register_user
from core.exceptions import INVALID_TOKEN_MESSAGE, error_response
from core.throttling import LoginRateThrottle, RefreshRateThrottle, RegisterRateThrottle

INVALID_CREDENTIALS_MESSAGE = "Email or password is incorrect."


def _validation_error(serializer) -> Response:
    return error_response("VALIDATION_ERROR", "Validation failed.", serializer.errors, status=400)


class RegisterView(APIView):
    """POST /api/auth/register — public. Creates the user and logs them in."""

    permission_classes = [AllowAny]
    throttle_classes = [RegisterRateThrottle]

    def post(self, request: Request) -> Response:
        serializer = RegisterSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error(serializer)
        data = serializer.validated_data
        user = register_user(
            email=data["email"],
            full_name=data["full_name"],
            password=data["password"],
        )
        return Response(
            {**issue_tokens(user), "user": UserSerializer(user).data},
            status=201,
        )


class LoginView(APIView):
    """POST /api/auth/login — public.

    Bad credentials return 400 INVALID_CREDENTIALS with one generic
    message for both unknown-email and wrong-password (no user
    enumeration). SimpleJWT's TokenObtainPairView returns 401 here, so
    this is a thin wrapper that converts it to the friendlier contract.
    """

    permission_classes = [AllowAny]
    throttle_classes = [LoginRateThrottle]

    def post(self, request: Request) -> Response:
        serializer = LoginSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error(serializer)
        user = authenticate_user(
            email=serializer.validated_data["email"],
            password=serializer.validated_data["password"],
        )
        if user is None:
            return error_response("INVALID_CREDENTIALS", INVALID_CREDENTIALS_MESSAGE, status=400)
        return Response({**issue_tokens(user), "user": UserSerializer(user).data})


class RefreshView(APIView):
    """POST /api/auth/refresh — public. Exchanges a refresh token for a
    new access token. Refresh tokens rotate on every use (the presented
    token is blacklisted), so the response carries the replacement
    refresh token too. An invalid or expired refresh token is 401
    INVALID_TOKEN."""

    permission_classes = [AllowAny]
    throttle_classes = [RefreshRateThrottle]

    def post(self, request: Request) -> Response:
        serializer = TokenRefreshSerializer(data=request.data)
        try:
            serializer.is_valid(raise_exception=True)
        except (TokenError, TokenBackendError, AuthenticationFailed):
            # SimpleJWT raises TokenBackendError for malformed/expired
            # tokens, TokenError for wrong-type tokens, and
            # AuthenticationFailed (InvalidToken) for the rest. All of
            # them are one contract error here: 401 INVALID_TOKEN.
            return error_response("INVALID_TOKEN", INVALID_TOKEN_MESSAGE, status=401)
        except get_user_model().DoesNotExist:
            return error_response("INVALID_TOKEN", INVALID_TOKEN_MESSAGE, status=401)
        except ValidationError:
            return _validation_error(serializer)
        try:
            # Read claims from the replacement token: the presented one
            # was just blacklisted by rotation, so verifying it again
            # would raise TokenError outside the contract errors above.
            presented = serializer.validated_data.get("refresh") or request.data["refresh"]
            # SimpleJWT 5.5.1 accepts an encoded string despite its Token annotation.
            refresh = RefreshToken(str(presented))  # type: ignore[arg-type]
            user = get_user_model().objects.get(
                pk=refresh[jwt_api_settings.USER_ID_CLAIM], is_active=True
            )
        except (
            KeyError,
            TypeError,
            ValueError,
            TokenError,
            TokenBackendError,
            get_user_model().DoesNotExist,
        ):
            return error_response("INVALID_TOKEN", INVALID_TOKEN_MESSAGE, status=401)

        access = AccessToken(serializer.validated_data["access"])
        access["email"] = user.email
        access["role"] = user.role
        body = {"access": str(access)}
        # Rotation: the serializer returns the replacement refresh token
        # (a RefreshToken object — serialise it to its JWT string).
        if serializer.validated_data.get("refresh"):
            body["refresh"] = str(serializer.validated_data["refresh"])
        return Response(body)


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField(trim_whitespace=False)


class LogoutView(APIView):
    """POST /api/auth/logout — blacklist the presented refresh token so
    it can never be exchanged for access tokens again."""

    permission_classes = [AllowAny]
    throttle_classes = [RefreshRateThrottle]

    def post(self, request: Request) -> Response:
        serializer = LogoutSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error(serializer)
        try:
            RefreshToken(serializer.validated_data["refresh"]).blacklist()
        except (TokenError, TokenBackendError, AuthenticationFailed):
            return error_response("INVALID_TOKEN", INVALID_TOKEN_MESSAGE, status=401)
        return Response({"detail": "Logged out."}, status=200)
