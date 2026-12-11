"""Deep auth / authorization audit tests (domain 02).

Covers plan §5.4 error codes (INVALID_TOKEN 401, FORBIDDEN 403,
NOT_BOOKING_OWNER 403, INVALID_CREDENTIALS 400), §4.3 JWT design
(role claim in token, permission re-checks DB role), A1 (role never
settable via API) and A13 (no rotation / no blacklist).

All tests hit the real API (DRF APIClient) against real PostgreSQL.
Tokens are crafted with the real signing key / SimpleJWT classes —
never mocked — so a forged role claim or wrong-secret token exercises
the exact code path a real attacker would hit.
"""

import base64
import json
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import jwt
import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from accounts.services import issue_tokens, promote_to_admin
from bookings.models import Booking
from events.models import Event

REGISTER_URL = "/api/auth/register"
LOGIN_URL = "/api/auth/login"
REFRESH_URL = "/api/auth/refresh"
EVENTS_URL = "/api/events"
ME_URL = "/api/bookings/me"


# ---------------------------------------------------------------- helpers


def _make_user(email, role="user", password="Passw0rd!"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Test User", password=password
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _authed(api_client, email, role="user", password="Passw0rd!"):
    """Fresh APIClient authed as a newly created user; returns (client, user, tokens)."""
    user = _make_user(email, role=role, password=password)
    tokens = issue_tokens(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return client, user, tokens


def _event(code="ROCK25", **overrides):
    defaults = {
        "code": code,
        "name": "Rock Night Live",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": timezone.now() + timedelta(days=30),
        "ticket_price": "1500.00",
        "seats_available": 20,
        "total_seats": 20,
    }
    defaults.update(overrides)
    return Event.objects.create(**defaults)


def _event_payload(**overrides):
    data = {
        "code": "ROCK25",
        "name": "Rock Night Live",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": (timezone.now() + timedelta(days=30)).isoformat(),
        "ticket_price": "1500.00",
        "seats_available": 200,
    }
    data.update(overrides)
    return data


def _book(client, event, tickets=2):
    response = client.post(f"/api/events/{event.id}/book", {"tickets": tickets}, format="json")
    assert response.status_code == 201, response.data
    return response.data["id"]


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _craft_access(user, **claims):
    """Real SimpleJWT access token with overridden claims (e.g. forged role)."""
    token = AccessToken.for_user(user)
    for key, value in claims.items():
        token[key] = value
    return str(token)


def _encode_with_secret(payload, secret=None, algorithm="HS256"):
    return jwt.encode(payload, secret or settings.SECRET_KEY, algorithm=algorithm)


def _payload_of(token_str):
    return jwt.decode(token_str, options={"verify_signature": False})


def _register(api_client, email="aayush@example.com", password="Passw0rd!", **overrides):
    payload = {
        "email": email,
        "full_name": "Aayush Tiwari",
        "password": password,
        "password2": password,
    }
    payload.update(overrides)
    return api_client.post(REGISTER_URL, payload, format="json")


def _err(response):
    data = response.data if hasattr(response, "data") else response.json()
    assert "error" in data, data
    return data["error"]


# ------------------------------------------------------- expired / malformed JWTs


@pytest.mark.django_db
def test_expired_access_token_rejected_on_events_list(api_client):
    user = _make_user("exp1@example.com")
    token = AccessToken.for_user(user)
    token.set_exp(lifetime=timedelta(seconds=-1))
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    response = api_client.get(EVENTS_URL)

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_expired_access_token_rejected_on_my_bookings(api_client):
    user = _make_user("exp2@example.com")
    token = AccessToken.for_user(user)
    token.set_exp(lifetime=timedelta(seconds=-1))
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    response = api_client.get(ME_URL)

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_expired_access_token_rejected_on_admin_endpoint(api_client):
    """Expired token must be 401 INVALID_TOKEN, not 403 — auth runs first."""
    user = _make_user("exp3@example.com", role="admin")
    token = AccessToken.for_user(user)
    token.set_exp(lifetime=timedelta(seconds=-1))
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    response = api_client.post(EVENTS_URL, _event_payload(), format="json")

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
@pytest.mark.parametrize(
    "label,make_token",
    [
        ("garbage", lambda user, valid: "garbage-string-not-a-jwt"),
        ("bad-signature", lambda user, valid: valid[:-5] + "XXXXX"),
        (
            "wrong-secret",
            lambda user, valid: _encode_with_secret(_payload_of(valid), secret="wrong-secret"),
        ),
        ("truncated", lambda user, valid: valid[: len(valid) // 2]),
        ("no-signature-part", lambda user, valid: ".".join(valid.split(".")[:2])),
        (
            "none-alg",
            lambda user, valid: (
                _b64url(json.dumps({"alg": "none", "typ": "JWT"}).encode())
                + "."
                + _b64url(json.dumps(_payload_of(valid)).encode())
                + "."
            ),
        ),
        (
            "wrong-token-type",
            lambda user, valid: str(RefreshToken.for_user(user)),
        ),
        (
            "unknown-user-id",
            lambda user, valid: _encode_with_secret({**_payload_of(valid), "user_id": 999999}),
        ),
        (
            "missing-user-id-claim",
            lambda user, valid: _encode_with_secret(
                {k: v for k, v in _payload_of(valid).items() if k != "user_id"}
            ),
        ),
        (
            "missing-exp-claim",
            lambda user, valid: _encode_with_secret(
                {k: v for k, v in _payload_of(valid).items() if k != "exp"}
            ),
        ),
    ],
    ids=lambda v: v if isinstance(v, str) else "",
)
def test_malformed_access_tokens_rejected(api_client, label, make_token):
    user = _make_user(f"malformed-{label}@example.com")
    valid = str(AccessToken.for_user(user))
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {make_token(user, valid)}")

    response = api_client.get(EVENTS_URL)

    assert response.status_code == 401, (label, response.status_code, response.data)
    assert _err(response)["code"] == "INVALID_TOKEN", label


@pytest.mark.django_db
@pytest.mark.parametrize(
    "header",
    [
        "Bearer",  # scheme, no token
        "Bearer ",  # scheme + blank
        "Token {token}",  # wrong scheme
        "{token}",  # bare token, no scheme
        "Basic dXNlcjpwYXNz",  # basic auth, not bearer
    ],
)
def test_bad_authorization_header_schemes_rejected(api_client, header):
    user = _make_user("scheme@example.com")
    token = str(AccessToken.for_user(user))
    api_client.credentials(HTTP_AUTHORIZATION=header.format(token=token))

    response = api_client.get(EVENTS_URL)

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_lowercase_bearer_scheme_is_accepted(api_client):
    """RFC 6750: the auth scheme is case-insensitive; a lowercase
    'bearer' prefix must still authenticate."""
    user = _make_user("lowercase@example.com")
    token = str(AccessToken.for_user(user))
    api_client.credentials(HTTP_AUTHORIZATION=f"bearer {token}")

    response = api_client.get(EVENTS_URL)

    assert response.status_code == 200


@pytest.mark.django_db
def test_token_in_query_param_does_not_authenticate(api_client):
    """Tokens are honoured only via the Authorization header, never
    via ?token= / ?access= (which would leak into logs)."""
    user = _make_user("queryparam@example.com")
    token = str(AccessToken.for_user(user))

    response = api_client.get(f"{EVENTS_URL}?token={token}")

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


# ------------------------------------------------------- missing token, every endpoint


@pytest.mark.django_db
def test_missing_token_on_every_protected_endpoint(api_client):
    """No-token request to every protected route -> 401 INVALID_TOKEN."""
    event = _event()
    client, user, _t = _authed(api_client, "owner-missing@example.com")
    booking_id = _book(client, event)
    cases = [
        ("get", EVENTS_URL),
        ("get", f"{EVENTS_URL}/search"),
        ("get", f"{EVENTS_URL}/{event.id}"),
        ("post", EVENTS_URL),
        ("put", f"{EVENTS_URL}/{event.id}"),
        ("patch", f"{EVENTS_URL}/{event.id}"),
        ("delete", f"{EVENTS_URL}/{event.id}"),
        ("post", f"{EVENTS_URL}/{event.id}/book"),
        ("post", f"{EVENTS_URL}/{event.id}/add-seats"),
        ("get", ME_URL),
        ("post", f"/api/bookings/{booking_id}/cancel"),
    ]
    anon = APIClient()
    for method, url in cases:
        body = {}
        if method in ("post", "put", "patch"):
            body = (
                _event_payload()
                if "book" not in url and "cancel" not in url
                else ({"tickets": 1} if "book" in url else {})
            )
            if "add-seats" in url:
                body = {"seats": 5}
        response = getattr(anon, method)(url, body, format="json")
        assert response.status_code == 401, (method, url, response.status_code)
        assert _err(response)["code"] == "INVALID_TOKEN", (method, url)


# ------------------------------------------------------- refresh tokens


@pytest.mark.django_db
def test_refresh_with_expired_refresh_token(api_client):
    user = _make_user("refresh-exp@example.com")
    refresh = RefreshToken.for_user(user)
    refresh.set_exp(lifetime=timedelta(seconds=-1))

    response = api_client.post(REFRESH_URL, {"refresh": str(refresh)}, format="json")

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
@pytest.mark.parametrize(
    "label,make_refresh",
    [
        ("garbage", lambda user, valid: "not-a-token"),
        ("truncated", lambda user, valid: valid[: len(valid) // 2]),
        (
            "wrong-secret",
            lambda user, valid: _encode_with_secret(_payload_of(valid), secret="wrong-secret"),
        ),
        ("two-parts", lambda user, valid: ".".join(valid.split(".")[:2])),
    ],
)
def test_refresh_with_malformed_refresh_token(api_client, label, make_refresh):
    user = _make_user(f"refresh-malformed-{label}@example.com")
    valid = str(RefreshToken.for_user(user))

    response = api_client.post(REFRESH_URL, {"refresh": make_refresh(user, valid)}, format="json")

    assert response.status_code == 401, (label, response.data)
    assert _err(response)["code"] == "INVALID_TOKEN", label


@pytest.mark.django_db
def test_refresh_with_access_token_is_rejected(api_client):
    """An access token is not a refresh token: token_type mismatch -> 401."""
    _client, _user, tokens = _authed(api_client, "refresh-access@example.com")

    response = api_client.post(REFRESH_URL, {"refresh": tokens["access"]}, format="json")

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_refresh_rotates_and_blacklists_presented_token(api_client):
    """Rotation (hardening): each refresh returns a NEW refresh token
    and blacklists the presented one — reuse of the old token is 401,
    while the replacement keeps the session alive."""
    _client, _user, tokens = _authed(api_client, "refresh-reuse@example.com")

    first = api_client.post(REFRESH_URL, {"refresh": tokens["refresh"]}, format="json")
    assert first.status_code == 200
    assert first.data["access"]
    assert first.data["refresh"] and first.data["refresh"] != tokens["refresh"]

    reused = api_client.post(REFRESH_URL, {"refresh": tokens["refresh"]}, format="json")
    assert reused.status_code == 401
    assert _err(reused)["code"] == "INVALID_TOKEN"

    second = api_client.post(REFRESH_URL, {"refresh": first.data["refresh"]}, format="json")
    assert second.status_code == 200
    assert second.data["access"]


@pytest.mark.django_db
def test_logout_blacklists_refresh_token(api_client):
    _client, _user, tokens = _authed(api_client, "logout@example.com")

    out = api_client.post("/api/auth/logout", {"refresh": tokens["refresh"]}, format="json")
    assert out.status_code == 200

    refreshed = api_client.post(REFRESH_URL, {"refresh": tokens["refresh"]}, format="json")
    assert refreshed.status_code == 401
    assert _err(refreshed)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_refresh_after_user_deleted_is_rejected(api_client):
    _client, user, tokens = _authed(api_client, "refresh-deleted@example.com")
    user.delete()

    response = api_client.post(REFRESH_URL, {"refresh": tokens["refresh"]}, format="json")

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


# ------------------------------------------------------- tokens for deleted / inactive users


@pytest.mark.django_db
def test_access_token_for_deleted_user_is_rejected(api_client):
    _client, user, tokens = _authed(api_client, "deleted@example.com")
    user.delete()
    anon = APIClient()
    anon.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    response = anon.get(EVENTS_URL)

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_access_token_for_deactivated_user_is_rejected(api_client):
    _client, user, tokens = _authed(api_client, "deactivated@example.com")
    user.is_active = False
    user.save(update_fields=["is_active"])
    anon = APIClient()
    anon.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    response = anon.get(EVENTS_URL)

    assert response.status_code == 401
    assert _err(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_deleted_user_bookings_are_gone_and_others_unaffected(api_client):
    event = _event()
    client_a, user_a, _ = _authed(api_client, "gone-a@example.com")
    booking_a = _book(client_a, event)
    client_b, _user_b, _ = _authed(api_client, "gone-b@example.com")
    booking_b = _book(client_b, event)

    user_a.delete()

    assert not Booking.objects.filter(id=booking_a).exists()
    assert Booking.objects.filter(id=booking_b).exists()
    response = client_b.get(ME_URL)
    assert [b["id"] for b in response.data["results"]] == [str(booking_b)]


# ------------------------------------------------------- cross-user booking access


@pytest.mark.django_db
def test_my_bookings_scoped_to_caller_only(api_client):
    event = _event()
    client_a, _a, _ = _authed(api_client, "scope-a@example.com")
    booking_a = _book(client_a, event)
    client_b, _b, _ = _authed(api_client, "scope-b@example.com")
    booking_b = _book(client_b, event)

    mine_a = client_a.get(ME_URL)
    mine_b = client_b.get(ME_URL)

    assert [b["id"] for b in mine_a.data["results"]] == [str(booking_a)]
    assert [b["id"] for b in mine_b.data["results"]] == [str(booking_b)]


@pytest.mark.django_db
def test_user_b_cannot_cancel_user_a_booking(api_client):
    event = _event()
    client_a, _a, _ = _authed(api_client, "cancel-a@example.com")
    booking_id = _book(client_a, event)
    client_b, _b, _ = _authed(api_client, "cancel-b@example.com")

    response = client_b.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")

    assert response.status_code == 403
    assert _err(response)["code"] == "NOT_BOOKING_OWNER"
    assert Booking.objects.get(id=booking_id).status == "confirmed"


@pytest.mark.django_db
def test_admin_cannot_cancel_another_users_booking(api_client):
    """BR-5 is owner-only with no admin exception: an admin cancelling
    someone else's booking must also get 403 NOT_BOOKING_OWNER."""
    event = _event()
    client_u, _u, _ = _authed(api_client, "cancel-user@example.com")
    booking_id = _book(client_u, event)
    client_admin, _a, _ = _authed(api_client, "cancel-admin@example.com", role="admin")

    response = client_admin.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")

    assert response.status_code == 403
    assert _err(response)["code"] == "NOT_BOOKING_OWNER"
    assert Booking.objects.get(id=booking_id).status == "confirmed"


@pytest.mark.django_db
def test_no_booking_detail_route_to_read_anothers_booking(api_client):
    """There is no GET /api/bookings/:id — probing it must not leak
    another user's booking (404 NOT_FOUND, not the booking)."""
    event = _event()
    client_a, _a, _ = _authed(api_client, "detail-a@example.com")
    booking_id = _book(client_a, event)
    client_b, _b, _ = _authed(api_client, "detail-b@example.com")

    response = client_b.get(f"/api/bookings/{booking_id}")

    assert response.status_code == 404
    assert _err(response)["code"] == "NOT_FOUND"


@pytest.mark.django_db
def test_user_cannot_cancel_booking_by_guessing_id_after_it_is_cancelled(api_client):
    """A non-owner probing a cancelled booking still gets 403
    NOT_BOOKING_OWNER, not information about its state."""
    event = _event()
    client_a, _a, _ = _authed(api_client, "probe-a@example.com")
    booking_id = _book(client_a, event)
    assert client_a.post(f"/api/bookings/{booking_id}/cancel", {}, format="json").status_code == 200
    client_b, _b, _ = _authed(api_client, "probe-b@example.com")

    response = client_b.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")

    assert response.status_code == 403
    assert _err(response)["code"] == "NOT_BOOKING_OWNER"


# ------------------------------------------------------- non-admin on admin endpoints


@pytest.mark.django_db
@pytest.mark.parametrize(
    "method,url_fn,body_fn",
    [
        ("post", lambda eid: EVENTS_URL, lambda: _event_payload()),
        ("put", lambda eid: f"{EVENTS_URL}/{eid}", lambda: _event_payload(code="ROCK99")),
        ("delete", lambda eid: f"{EVENTS_URL}/{eid}", lambda: {}),
        ("post", lambda eid: f"{EVENTS_URL}/{eid}/add-seats", lambda: {"seats": 50}),
    ],
)
def test_non_admin_forbidden_on_every_admin_endpoint(api_client, method, url_fn, body_fn):
    event = _event()
    client, _user, _t = _authed(api_client, "nonadmin@example.com", role="user")
    seats_before = Event.objects.get(id=event.id).seats_available

    response = getattr(client, method)(url_fn(event.id), body_fn(), format="json")

    assert response.status_code == 403, (method, url_fn(event.id), response.data)
    assert _err(response)["code"] == "FORBIDDEN", method
    # No side effect from the forbidden attempt.
    assert Event.objects.filter(id=event.id).exists()
    assert Event.objects.get(id=event.id).seats_available == seats_before


@pytest.mark.django_db
def test_non_admin_put_does_not_change_event(api_client):
    event = _event()
    client, _u, _t = _authed(api_client, "nonadmin-put@example.com")

    response = client.put(
        f"{EVENTS_URL}/{event.id}", _event_payload(name="Hacked Name"), format="json"
    )

    assert response.status_code == 403
    assert Event.objects.get(id=event.id).name == "Rock Night Live"


@pytest.mark.django_db
def test_non_admin_delete_does_not_delete_event(api_client):
    event = _event()
    client, _u, _t = _authed(api_client, "nonadmin-del@example.com")

    response = client.delete(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 403
    assert Event.objects.filter(id=event.id).exists()


@pytest.mark.django_db
def test_non_admin_can_still_read_events_and_book(api_client):
    """Non-admin is forbidden only on admin writes; reads and booking
    are open to any authenticated user."""
    event = _event()
    client, _u, _t = _authed(api_client, "nonadmin-read@example.com")

    assert client.get(EVENTS_URL).status_code == 200
    assert client.get(f"{EVENTS_URL}/{event.id}").status_code == 200
    assert client.get(f"{EVENTS_URL}/search?q=Rock").status_code == 200
    assert (
        client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json").status_code
        == 201
    )


@pytest.mark.django_db
@pytest.mark.parametrize(
    "path",
    ["/api/auth/make_admin", "/api/auth/make-admin", "/api/admin/make_admin"],
)
def test_no_http_make_admin_endpoint(api_client, path):
    """Plan A1: admin is granted only by the make_admin management
    command / seed. No HTTP route may promote a user."""
    client, _u, _t = _authed(api_client, "nohttp-admin@example.com")
    user = get_user_model().objects.get(email="nohttp-admin@example.com")

    response = client.post(path, {"email": "nohttp-admin@example.com"}, format="json")

    assert response.status_code == 404
    assert _err(response)["code"] == "NOT_FOUND"
    user.refresh_from_db()
    assert user.role == "user"


# ------------------------------------------------------- admin on user endpoints


@pytest.mark.django_db
def test_admin_can_book_as_a_user(api_client):
    event = _event()
    client, admin, _t = _authed(api_client, "admin-booker@example.com", role="admin")

    response = client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 2}, format="json")

    assert response.status_code == 201
    booking = Booking.objects.get(id=response.data["id"])
    assert booking.user == admin
    assert booking.status == "confirmed"


@pytest.mark.django_db
def test_admin_my_bookings_scoped_to_admin_only(api_client):
    """An admin's /me list contains only the admin's own bookings —
    admin role does not grant visibility into other users' bookings."""
    event = _event()
    client_admin, _a, _ = _authed(api_client, "admin-scope@example.com", role="admin")
    admin_booking = _book(client_admin, event)
    client_user, _u, _ = _authed(api_client, "admin-scope-user@example.com")
    _book(client_user, event)

    response = client_admin.get(ME_URL)

    assert response.status_code == 200
    assert [b["id"] for b in response.data["results"]] == [str(admin_booking)]


@pytest.mark.django_db
def test_admin_can_cancel_own_booking(api_client):
    event = _event()
    client, _a, _t = _authed(api_client, "admin-cancel@example.com", role="admin")
    booking_id = _book(client, event)

    response = client.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")

    assert response.status_code == 200
    assert response.data["status"] == "cancelled"


# ------------------------------------------------------- role changes vs issued tokens


@pytest.mark.django_db
def test_old_token_gains_admin_after_promotion(api_client):
    """Plan §4.3: the permission re-checks request.user.role from the
    DB, so a token issued BEFORE promotion must gain admin power —
    the stale 'user' claim inside the token must not hold it back."""
    client, user, tokens = _authed(api_client, "promoted@example.com")
    assert AccessToken(tokens["access"])["role"] == "user"

    promote_to_admin(email=user.email)

    assert AccessToken(tokens["access"])["role"] == "user"  # claim is stale by design
    response = client.post(EVENTS_URL, _event_payload(), format="json")
    assert response.status_code == 201, response.data


@pytest.mark.django_db
def test_old_admin_token_loses_admin_after_demotion(api_client):
    client, user, _t = _authed(api_client, "demoted@example.com", role="admin")
    assert client.post(EVENTS_URL, _event_payload(), format="json").status_code == 201

    user.role = "user"
    user.save(update_fields=["role"])

    response = client.post(EVENTS_URL, _event_payload(code="ROCK98"), format="json")
    assert response.status_code == 403
    assert _err(response)["code"] == "FORBIDDEN"


@pytest.mark.django_db
def test_fresh_login_after_promotion_reflects_admin(api_client):
    assert _register(api_client, email="fresh-admin@example.com").status_code == 201
    promote_to_admin(email="fresh-admin@example.com")

    response = api_client.post(
        LOGIN_URL, {"email": "fresh-admin@example.com", "password": "Passw0rd!"}, format="json"
    )

    assert response.status_code == 200
    assert response.data["user"]["role"] == "admin"
    assert AccessToken(response.data["access"])["role"] == "admin"
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
    assert api_client.post(EVENTS_URL, _event_payload(), format="json").status_code == 201


@pytest.mark.django_db
def test_forged_admin_role_claim_does_not_escalate(api_client):
    """CRITICAL: the token's role claim is attacker-controlled input
    once signed — but only the server signs it; here the claim is set
    via the server's own token factory to simulate a token whose claim
    disagrees with the DB. The DB role must win: 403, not 201."""
    user = _make_user("forged-admin@example.com", role="user")
    forged = _craft_access(user, role="admin")
    assert AccessToken(forged)["role"] == "admin"
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {forged}")

    response = client.post(EVENTS_URL, _event_payload(), format="json")

    assert response.status_code == 403
    assert _err(response)["code"] == "FORBIDDEN"
    assert not Event.objects.filter(code="ROCK25").exists()


@pytest.mark.django_db
def test_admin_user_with_user_role_claim_still_has_admin(api_client):
    """Mirror image: an admin whose token claim says 'user' must still
    be allowed — the DB role wins in both directions."""
    user = _make_user("claim-user-admin@example.com", role="admin")
    token = _craft_access(user, role="user")
    assert AccessToken(token)["role"] == "user"
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    response = client.post(EVENTS_URL, _event_payload(), format="json")

    assert response.status_code == 201, response.data


@pytest.mark.django_db
def test_token_user_id_is_authoritative_not_email_claim(api_client):
    """The JWT's email claim is informational: booking ownership must
    follow user_id, so a token carrying someone else's email still
    books as the token's user_id owner."""
    attacker = _make_user("attacker@example.com")
    victim = _make_user("victim@example.com")
    token = _craft_access(attacker, email=victim.email)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    event = _event()

    response = client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json")

    assert response.status_code == 201
    booking = Booking.objects.get(id=response.data["id"])
    assert booking.user == attacker
    assert booking.user != victim


@pytest.mark.django_db
def test_refreshed_access_token_after_promotion_grants_admin(api_client):
    """A refresh token issued before promotion, used after promotion,
    must yield an access token that can do admin work (DB re-check)."""
    _client, user, tokens = _authed(api_client, "refresh-promoted@example.com")
    promote_to_admin(email=user.email)

    refreshed = api_client.post(REFRESH_URL, {"refresh": tokens["refresh"]}, format="json")
    assert refreshed.status_code == 200
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {refreshed.data['access']}")

    response = client.post(EVENTS_URL, _event_payload(), format="json")
    assert response.status_code == 201, response.data


@pytest.mark.django_db
def test_refreshed_access_token_role_claim_matches_db_after_promotion(api_client):
    """The refreshed access token's role claim should reflect the
    current DB role, not the stale claim copied from the old refresh
    token — a stale claim misleads any consumer that trusts it."""
    _client, user, tokens = _authed(api_client, "refresh-claim@example.com")
    promote_to_admin(email=user.email)

    refreshed = api_client.post(REFRESH_URL, {"refresh": tokens["refresh"]}, format="json")

    assert refreshed.status_code == 200
    assert AccessToken(refreshed.data["access"])["role"] == "admin"


# ------------------------------------------------------- register: role field variations


@pytest.mark.django_db
@pytest.mark.parametrize(
    "role_value", ["admin", "ADMIN", "Admin", "superuser", "staff", 123, ["admin"]]
)
def test_register_role_field_variations_are_ignored(api_client, role_value):
    response = _register(api_client, role=role_value)

    assert response.status_code == 201, (role_value, response.data)
    assert response.data["user"]["role"] == "user"
    assert get_user_model().objects.get(email="aayush@example.com").role == "user"


@pytest.mark.django_db
def test_login_payload_role_field_is_ignored(api_client):
    assert _register(api_client).status_code == 201

    response = api_client.post(
        LOGIN_URL,
        {"email": "aayush@example.com", "password": "Passw0rd!", "role": "admin"},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["user"]["role"] == "user"


# ------------------------------------------------------- login case sensitivity


@pytest.mark.django_db
def test_login_with_uppercase_email_succeeds(api_client):
    assert _register(api_client, email="CaseUser@Example.com").status_code == 201

    response = api_client.post(
        LOGIN_URL, {"email": "CASEUSER@EXAMPLE.COM", "password": "Passw0rd!"}, format="json"
    )

    assert response.status_code == 200
    assert response.data["user"]["email"] == "caseuser@example.com"


@pytest.mark.django_db
def test_login_password_is_case_sensitive(api_client):
    assert _register(api_client).status_code == 201

    response = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": "passw0rd!"}, format="json"
    )

    assert response.status_code == 400
    assert _err(response)["code"] == "INVALID_CREDENTIALS"


@pytest.mark.django_db
def test_login_rejects_missing_email_field(api_client):
    response = api_client.post(LOGIN_URL, {"password": "Passw0rd!"}, format="json")

    assert response.status_code == 400
    assert _err(response)["code"] == "VALIDATION_ERROR"
    assert "email" in _err(response)["details"]


@pytest.mark.django_db
def test_login_rejects_empty_password(api_client):
    assert _register(api_client).status_code == 201

    response = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": ""}, format="json"
    )

    assert response.status_code == 400
    assert _err(response)["code"] in ("INVALID_CREDENTIALS", "VALIDATION_ERROR")


# ------------------------------------------------------- password edge cases


@pytest.mark.django_db
def test_password_exactly_8_chars_with_letter_and_digit_accepted(api_client):
    # 8 chars exactly — and not on Django's common-password list.
    response = _register(api_client, password="Xk9!mz72")

    assert response.status_code == 201, response.data
    login = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": "Xk9!mz72"}, format="json"
    )
    assert login.status_code == 200


@pytest.mark.django_db
def test_password_7_chars_rejected(api_client):
    response = _register(api_client, password="Abcde12")

    assert response.status_code == 400
    assert _err(response)["code"] == "VALIDATION_ERROR"
    assert "password" in _err(response)["details"]


@pytest.mark.django_db
@pytest.mark.parametrize(
    "password",
    ["Password!", "12345678", "        ", "abcdefgh", "!!!!!!!!"],
)
def test_password_without_letter_or_digit_rejected(api_client, password):
    response = _register(api_client, password=password)

    assert response.status_code == 400, password
    assert _err(response)["code"] == "VALIDATION_ERROR"
    assert "password" in _err(response)["details"]


@pytest.mark.django_db
def test_password_length_cap_128_accepted_129_rejected(api_client):
    # Hashing-DoS bound: passwords are capped at 128 chars (the previous
    # unbounded behavior accepted a 200-char password here).
    accepted = ("Xk9!mz72Qv!-" * 11)[:128]
    assert len(accepted) == 128
    response = _register(api_client, password=accepted)
    assert response.status_code == 201, response.data
    login = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": accepted}, format="json"
    )
    assert login.status_code == 200

    rejected = _register(
        api_client, email="second@example.com", password=accepted + "x"
    )
    assert rejected.status_code == 400
    assert _err(rejected)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_password_with_surrounding_spaces_is_verbatim(api_client):
    """Passwords are not trimmed: registering with spaces and logging
    in with the trimmed password must fail; the exact password works."""
    padded = "  Xk9!mz72Q  "
    assert _register(api_client, password=padded).status_code == 201

    trimmed = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": "Xk9!mz72Q"}, format="json"
    )
    assert trimmed.status_code == 400
    assert _err(trimmed)["code"] == "INVALID_CREDENTIALS"

    exact = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": padded}, format="json"
    )
    assert exact.status_code == 200


@pytest.mark.django_db
def test_register_rejects_mismatched_passwords_differing_only_by_space(api_client):
    response = _register(api_client, password="Passw0rd!", password2="Passw0rd! ")

    assert response.status_code == 400
    assert _err(response)["code"] == "VALIDATION_ERROR"
    assert "password2" in _err(response)["details"]


# ------------------------------------------------------- duplicate registration races


@pytest.mark.django_db(transaction=True)
def test_parallel_duplicate_registration_exactly_one_201():
    """Two simultaneous registers, same email: exactly one 201, the
    loser gets 400 VALIDATION_ERROR — never a 500, never two users."""
    barrier = threading.Barrier(2)
    payload = {
        "email": "parallel-d2@example.com",
        "full_name": "Parallel User",
        "password": "Passw0rd!",
        "password2": "Passw0rd!",
    }

    def _one(_i):
        connection.close()
        try:
            client = APIClient()
            barrier.wait(timeout=30)
            return client.post(REGISTER_URL, payload, format="json")
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(_one, [0, 1]))

    assert sorted(r.status_code for r in responses) == [201, 400]
    loser = next(r for r in responses if r.status_code == 400)
    assert _err(loser)["code"] == "VALIDATION_ERROR"
    assert "email" in _err(loser)["details"]
    assert get_user_model().objects.filter(email="parallel-d2@example.com").count() == 1


@pytest.mark.django_db(transaction=True)
def test_parallel_duplicate_registration_different_email_case_exactly_one_201():
    """Same race with different-case spellings of one address: the
    lowercasing (B1) must make the second spelling collide, not
    create a second account."""
    barrier = threading.Barrier(2)
    payloads = [
        {
            "email": "RaceCase@Example.com",
            "full_name": "Parallel User",
            "password": "Passw0rd!",
            "password2": "Passw0rd!",
        },
        {
            "email": "racecase@example.com",
            "full_name": "Parallel User",
            "password": "Passw0rd!",
            "password2": "Passw0rd!",
        },
    ]

    def _one(i):
        connection.close()
        try:
            client = APIClient()
            barrier.wait(timeout=30)
            return client.post(REGISTER_URL, payloads[i], format="json")
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(_one, [0, 1]))

    assert sorted(r.status_code for r in responses) == [201, 400]
    assert get_user_model().objects.filter(email="racecase@example.com").count() == 1
