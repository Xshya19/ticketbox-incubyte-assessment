"""Rate throttles for the public auth endpoints.

Login is throttled per (IP, email) pair so credential guessing against
one account is slowed without locking out other users behind the same
NAT; register/refresh are throttled per IP. Rates live in
``REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]`` (auth_login / auth_register
/ auth_refresh). Counters use Django's default cache; in tests the
conftest clears it between tests.
"""

from rest_framework.throttling import SimpleRateThrottle


class _IpThrottle(SimpleRateThrottle):
    """Base for IP-keyed throttles; subclasses set ``scope``."""

    scope: str | None = None

    def get_cache_key(self, request, view):
        return f"{self.scope}:{self.get_ident(request)}"


class RegisterRateThrottle(_IpThrottle):
    scope = "auth_register"


class RefreshRateThrottle(_IpThrottle):
    scope = "auth_refresh"


class LoginRateThrottle(SimpleRateThrottle):
    """Per (IP, email) throttle for POST /api/auth/login."""

    scope = "auth_login"

    def get_cache_key(self, request, view):
        email = ""
        if hasattr(request, "data") and isinstance(request.data, dict):
            email = str(request.data.get("email", "")).strip().lower()
        return f"{self.scope}:{self.get_ident(request)}:{email}"
