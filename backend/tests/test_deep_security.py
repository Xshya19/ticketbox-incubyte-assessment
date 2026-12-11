"""Deep security audit tests (domain 03): IDOR, mass assignment, SQL
injection, error leakage, secret leakage, CORS, security headers, and
the (absent) login/register throttling.

Authority: plan.md §5.4 (error envelope) and §7 test lists. These
tests prove behaviour; they do not fix anything. A test that FAILS
here is a finding, not a broken test — see the domain report for the
severity table.

Notes on the design under test:
- Event and booking ids are UUIDs (``models.UUIDField``), not
  sequential integers, so "guess the next id" is not an attack vector;
  the IDOR tests below prove the ownership/404 behaviour instead.
- Detail routes accept a path segment and validate ids in the service,
  so malformed event and booking ids use scoped 404 error codes.
- Uppercase hexadecimal UUIDs resolve to the same event as lowercase.
"""

import uuid

import pytest
from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import path
from django.utils import timezone
from rest_framework.views import APIView

from accounts.services import issue_tokens
from bookings.models import Booking
from core.exceptions import ticketbox_exception_handler
from events.models import Event

EVENTS_URL = "/api/events"
SEARCH_URL = "/api/events/search"
BOOKINGS_URL = "/api/bookings"
REGISTER_URL = "/api/auth/register"
LOGIN_URL = "/api/auth/login"

ALLOWED_ORIGIN = "http://localhost:5173"
DISALLOWED_ORIGIN = "http://evil.example.com"

LEAK_MARKERS = (
    "Traceback",
    "File \"",
    "django/db",
    "psycopg",
    "SELECT ",
    "INSERT INTO",
    "DROP TABLE",
    "pbkdf2_sha256",
    "argon2",
    "bcrypt",
    "/home/",
    "ticketbox/backend",
)


def _make_user(email, role="user"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Test User", password="TestPass1"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _authed(api_client, email, role="user"):
    user = _make_user(email, role)
    tokens = issue_tokens(user)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return api_client, user


def _make_event(code="ROCK25", seats=10):
    return Event.objects.create(
        code=code,
        name="Rock Night Live",
        venue="Town Hall, Bhuj",
        category="concert",
        date_time=timezone.now() + timezone.timedelta(days=30),
        ticket_price="1500.00",
        seats_available=seats,
        total_seats=seats,
    )


def _valid_event_payload(code="ROCK25", **overrides):
    payload = {
        "code": code,
        "name": "Rock Night Live",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": (timezone.now() + timezone.timedelta(days=30)).isoformat(),
        "ticket_price": "1500.00",
        "seats_available": 10,
    }
    payload.update(overrides)
    return payload


def _book(api_client, user_email, event, tickets=2):
    client, user = _authed(api_client, user_email)
    response = client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": tickets}, format="json")
    assert response.status_code == 201, response.content
    return client, user, response.data["id"]


def _assert_no_secret_strings(body: str):
    lowered = body.lower()
    assert "pbkdf2_sha256" not in lowered
    assert "argon2" not in lowered
    assert "traceback" not in lowered
    assert "secret_key" not in lowered


# ---------------------------------------------------------------------------
# IDOR — event ids
# ---------------------------------------------------------------------------


@pytest.mark.django_db
def test_event_ids_are_uuids_not_sequential(api_client):
    """IDs are UUIDs: enumerating 1, 2, 3 ... must never resolve to an event."""
    client, _ = _authed(api_client, "idor-uuid@example.com")
    e1, e2 = _make_event("ROCK25"), _make_event("JAZZ26")
    assert isinstance(e1.id, uuid.UUID) and isinstance(e2.id, uuid.UUID)
    assert e1.id != e2.id
    for guess in ("1", "2", "3", str(e1.id.int), "00000000-0000-0000-0000-000000000001"):
        response = client.get(f"{EVENTS_URL}/{guess}")
        assert response.status_code == 404, guess


@pytest.mark.django_db
def test_event_detail_other_users_event_is_readable_by_design(api_client):
    """Any authenticated role may read any event (plan §5.2: reads are
    role-agnostic). This is NOT an IDOR hole — but it must stay read-only."""
    client, _ = _authed(api_client, "reader@example.com")
    event = _make_event()
    response = client.get(f"{EVENTS_URL}/{event.id}")
    assert response.status_code == 200
    assert response.data["id"] == str(event.id)
    # ...and the representation must not leak who created it.
    assert "created_by" not in response.data


@pytest.mark.django_db
def test_event_detail_nonexistent_uuid_is_event_not_found(api_client):
    client, _ = _authed(api_client, "nf@example.com")
    response = client.get(f"{EVENTS_URL}/{uuid.uuid4()}")
    assert response.status_code == 404
    assert response.data["error"]["code"] == "EVENT_NOT_FOUND"


@pytest.mark.django_db
def test_event_detail_nil_uuid_is_event_not_found(api_client):
    client, _ = _authed(api_client, "nil@example.com")
    response = client.get(f"{EVENTS_URL}/00000000-0000-0000-0000-000000000000")
    assert response.status_code == 404
    assert response.data["error"]["code"] == "EVENT_NOT_FOUND"


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_event_detail_string_id_is_event_not_found(api_client):
    """Malformed ids use the event-specific 404 envelope."""
    client, _ = _authed(api_client, "strid@example.com")
    for bad_id in ("abc", "0", "-1", "99999999999999999999999999", "1.5", "ROCK25"):
        response = client.get(f"{EVENTS_URL}/{bad_id}")
        assert response.status_code == 404, bad_id
        assert response.json()["error"]["code"] == "EVENT_NOT_FOUND", bad_id
        _assert_no_secret_strings(response.content.decode())


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_event_detail_uppercase_uuid_resolves(api_client):
    """UUID hexadecimal casing does not change the referenced event."""
    client, _ = _authed(api_client, "upper@example.com")
    event = _make_event()
    response = client.get(f"{EVENTS_URL}/{str(event.id).upper()}")
    assert response.status_code == 200
    assert response.data["id"] == str(event.id)


@pytest.mark.django_db
def test_event_update_by_non_admin_is_forbidden_and_unchanged(api_client):
    """IDOR-flavoured write: a plain user PUTting someone else's (any)
    event must get 403 and the row must be untouched."""
    client, _ = _authed(api_client, "plain@example.com", role="user")
    event = _make_event()
    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _valid_event_payload(name="Hijacked Name"),
        format="json",
    )
    assert response.status_code == 403
    assert response.data["error"]["code"] == "FORBIDDEN"
    event.refresh_from_db()
    assert event.name == "Rock Night Live"


@pytest.mark.django_db
def test_event_delete_by_non_admin_is_forbidden(api_client):
    client, _ = _authed(api_client, "plain2@example.com", role="user")
    event = _make_event()
    response = client.delete(f"{EVENTS_URL}/{event.id}")
    assert response.status_code == 403
    assert Event.objects.filter(pk=event.id).exists()


@pytest.mark.django_db
def test_event_book_nonexistent_uuid_is_event_not_found(api_client):
    client, _ = _authed(api_client, "booknf@example.com")
    response = client.post(
        f"{EVENTS_URL}/{uuid.uuid4()}/book", {"tickets": 1}, format="json"
    )
    assert response.status_code == 404
    assert response.data["error"]["code"] == "EVENT_NOT_FOUND"


@pytest.mark.django_db
def test_event_add_seats_nonexistent_uuid_is_event_not_found(api_client):
    client, _ = _authed(api_client, "addnf@example.com", role="admin")
    response = client.post(
        f"{EVENTS_URL}/{uuid.uuid4()}/add-seats", {"seats": 5}, format="json"
    )
    assert response.status_code == 404
    assert response.data["error"]["code"] == "EVENT_NOT_FOUND"


# ---------------------------------------------------------------------------
# IDOR — booking ids
# ---------------------------------------------------------------------------


@pytest.mark.django_db
def test_cancel_other_users_booking_is_forbidden(api_client):
    """The core booking IDOR: knowing another user's booking UUID must
    not let you cancel it — 403 NOT_BOOKING_OWNER, booking untouched."""
    event = _make_event()
    _, _, booking_id = _book(api_client, "owner@example.com", event)
    other, _ = _authed(api_client, "attacker@example.com")
    response = other.post(f"{BOOKINGS_URL}/{booking_id}/cancel", {}, format="json")
    assert response.status_code == 403
    assert response.data["error"]["code"] == "NOT_BOOKING_OWNER"
    booking = Booking.objects.get(pk=booking_id)
    assert booking.status == Booking.Status.CONFIRMED
    assert Event.objects.get(pk=event.id).seats_available == 8


@pytest.mark.django_db
def test_cancel_nonexistent_booking_uuid_is_booking_not_found(api_client):
    client, _ = _authed(api_client, "cancnf@example.com")
    response = client.post(f"{BOOKINGS_URL}/{uuid.uuid4()}/cancel", {}, format="json")
    assert response.status_code == 404
    assert response.data["error"]["code"] == "BOOKING_NOT_FOUND"


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_cancel_string_booking_id_is_booking_not_found(api_client):
    client, _ = _authed(api_client, "cancelstr@example.com")
    for bad_id in ("abc", "0", "-1", "1", "999999999999999999999"):
        response = client.post(f"{BOOKINGS_URL}/{bad_id}/cancel", {}, format="json")
        assert response.status_code == 404, bad_id
        assert response.json()["error"]["code"] == "BOOKING_NOT_FOUND", bad_id


@pytest.mark.django_db
def test_my_bookings_lists_only_own_bookings(api_client):
    """GET /api/bookings/me must never leak another user's bookings,
    even though booking ids are UUIDs."""
    event = _make_event()
    _book(api_client, "alice@example.com", event)
    client, _ = _authed(api_client, "bob@example.com")
    response = client.get(f"{BOOKINGS_URL}/me")
    assert response.status_code == 200
    assert response.data["results"] == []
    # Bob books one of his own; Alice's must still not appear.
    client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json")
    response = client.get(f"{BOOKINGS_URL}/me")
    assert len(response.data["results"]) == 1


@pytest.mark.django_db
def test_cancel_probes_do_not_reveal_booking_state(api_client):
    """A non-owner probing a *cancelled* booking still gets 403, not a
    state-revealing 400 — ownership is checked before state."""
    event = _make_event()
    owner_client, _, booking_id = _book(api_client, "owner2@example.com", event)
    owner_client.post(f"{BOOKINGS_URL}/{booking_id}/cancel", {}, format="json")
    other, _ = _authed(api_client, "attacker2@example.com")
    response = other.post(f"{BOOKINGS_URL}/{booking_id}/cancel", {}, format="json")
    assert response.status_code == 403
    assert response.data["error"]["code"] == "NOT_BOOKING_OWNER"


# ---------------------------------------------------------------------------
# Mass assignment
# ---------------------------------------------------------------------------


@pytest.mark.django_db
def test_register_mass_assignment_role_is_staff_is_superuser_ignored(api_client):
    response = api_client.post(
        REGISTER_URL,
        {
            "email": "mass@example.com",
            "full_name": "Mass Assign",
            "password": "TestPass1",
            "password2": "TestPass1",
            "role": "admin",
            "is_staff": True,
            "is_superuser": True,
            "id": str(uuid.uuid4()),
        },
        format="json",
    )
    assert response.status_code == 201, response.content
    user = get_user_model().objects.get(email="mass@example.com")
    assert user.role == "user"
    assert user.is_staff is False
    assert user.is_superuser is False
    assert response.data["user"]["role"] == "user"


@pytest.mark.django_db
def test_register_response_never_contains_password_or_hash(api_client):
    response = api_client.post(
        REGISTER_URL,
        {
            "email": "nohash@example.com",
            "full_name": "No Hash",
            "password": "TestPass1",
            "password2": "TestPass1",
        },
        format="json",
    )
    assert response.status_code == 201
    body = response.content.decode()
    _assert_no_secret_strings(body)
    assert "password" not in body.lower()
    assert set(response.data["user"].keys()) == {"id", "email", "full_name", "role"}


@pytest.mark.django_db
def test_login_response_never_contains_password_or_hash(api_client):
    _make_user("loginleak@example.com")
    response = api_client.post(
        LOGIN_URL,
        {"email": "loginleak@example.com", "password": "TestPass1"},
        format="json",
    )
    assert response.status_code == 200
    body = response.content.decode()
    _assert_no_secret_strings(body)
    assert "password" not in body.lower()
    assert set(response.data["user"].keys()) == {"id", "email", "full_name", "role"}
    assert "access" in response.data and "refresh" in response.data


@pytest.mark.django_db
def test_event_create_mass_assignment_ignored(api_client):
    """id / created_by / total_seats / computed flags sent on create
    must not stick: the server owns all of them."""
    admin, admin_user = _authed(api_client, "massadmin@example.com", role="admin")
    victim = _make_user("victim@example.com")
    forged_id = uuid.uuid4()
    response = admin.post(
        EVENTS_URL,
        _valid_event_payload(
            code="MASS01",
            id=str(forged_id),
            created_by=str(victim.id),
            total_seats=9999,
            seats_available=10,
            is_sold_out=True,
            has_started=True,
            is_bookable=False,
            created_at="2000-01-01T00:00:00Z",
        ),
        format="json",
    )
    assert response.status_code == 201, response.content
    assert response.data["id"] != str(forged_id)
    assert response.data["total_seats"] == 10
    assert response.data["is_sold_out"] is False
    assert response.data["has_started"] is False
    assert response.data["is_bookable"] is True
    event = Event.objects.get(code="MASS01")
    assert event.created_by_id == admin_user.id
    assert event.total_seats == 10


@pytest.mark.django_db
def test_event_update_mass_assignment_ignored(api_client):
    """PUT with total_seats / created_by / id must not move them; the
    only seat change allowed is the seats_available delta rule."""
    admin, admin_user = _authed(api_client, "massadmin2@example.com", role="admin")
    victim = _make_user("victim2@example.com")
    event = _make_event("MASS02", seats=10)
    response = admin.put(
        f"{EVENTS_URL}/{event.id}",
        _valid_event_payload(
            code="MASS02",
            id=str(uuid.uuid4()),
            created_by=str(victim.id),
            total_seats=9999,
            seats_available=12,
        ),
        format="json",
    )
    assert response.status_code == 200, response.content
    event.refresh_from_db()
    assert event.created_by_id != victim.id
    # total_seats moves by the seats_available delta only: 10 -> 12.
    assert event.total_seats == 12
    assert event.seats_available == 12


@pytest.mark.django_db
def test_book_mass_assignment_ignored(api_client):
    """Booking payload fields (user, status, total_price, event, id)
    must not stick — only `tickets` is honoured."""
    event = _make_event("MASS03", seats=10)
    client, user = _authed(api_client, "booker@example.com")
    victim = _make_user("victim3@example.com")
    response = client.post(
        f"{EVENTS_URL}/{event.id}/book",
        {
            "tickets": 2,
            "user": str(victim.id),
            "status": "cancelled",
            "total_price": "0.01",
            "event": str(uuid.uuid4()),
            "id": str(uuid.uuid4()),
        },
        format="json",
    )
    assert response.status_code == 201, response.content
    booking = Booking.objects.get(pk=response.data["id"])
    assert booking.user_id == user.id
    assert booking.status == Booking.Status.CONFIRMED
    assert str(booking.total_price) == "3000.00"
    assert booking.event_id == event.id


@pytest.mark.django_db
def test_add_seats_mass_assignment_ignored(api_client):
    admin, _ = _authed(api_client, "massadmin3@example.com", role="admin")
    event = _make_event("MASS04", seats=10)
    response = admin.post(
        f"{EVENTS_URL}/{event.id}/add-seats",
        {"seats": 5, "total_seats": 9999, "seats_available": 9999, "code": "PWNED"},
        format="json",
    )
    assert response.status_code == 200, response.content
    event.refresh_from_db()
    assert event.seats_available == 15
    assert event.total_seats == 15
    assert event.code == "MASS04"


# ---------------------------------------------------------------------------
# SQL injection — search q, filters, ordering
# ---------------------------------------------------------------------------

SQLI_PAYLOADS = [
    "' OR '1'='1",
    "' OR 1=1 --",
    "'; DROP TABLE events_event; --",
    "'; DROP TABLE bookings_booking; --",
    "%",
    "_",
    "%%",
    "\\",
    "\" OR \"1\"=\"1",
    "Rock%' OR 'x'='x",
    "1; SELECT * FROM accounts_customuser",
    "Robert'); DROP TABLE events_event;--",
]


@pytest.mark.django_db
@pytest.mark.parametrize("payload", SQLI_PAYLOADS)
def test_search_q_sql_injection_is_neutralised(api_client, payload):
    """Injection strings in `q` must yield a normal 200 (empty or
    literal-match results), never a 500, never a data leak, and the
    tables must survive."""
    client, _ = _authed(api_client, "sqli@example.com")
    _make_event("SQLI01")
    response = client.get(SEARCH_URL, {"q": payload})
    assert response.status_code == 200, (payload, response.content[:300])
    body = response.content.decode()
    _assert_no_secret_strings(body)
    assert "Traceback" not in body
    # No leak: results may only be events whose name/venue literally
    # contains the payload (none of the seeded ones do).
    assert response.data["results"] == []
    # Tables still alive.
    assert Event.objects.count() >= 1
    assert Booking.objects.count() == 0


@pytest.mark.django_db
@pytest.mark.parametrize("payload", SQLI_PAYLOADS)
def test_search_venue_filter_sql_injection_is_neutralised(api_client, payload):
    client, _ = _authed(api_client, "sqli2@example.com")
    _make_event("SQLI02")
    response = client.get(SEARCH_URL, {"venue": payload})
    assert response.status_code == 200, (payload, response.content[:300])
    assert response.data["results"] == []
    assert Event.objects.count() >= 1


@pytest.mark.django_db
def test_search_percent_underscore_are_literal_not_wildcards(api_client):
    """`%`/`_` in `q` must be treated literally by icontains (Django
    escapes LIKE wildcards); a bare '%' must not match every event."""
    client, _ = _authed(api_client, "wild@example.com")
    _make_event("WILD01")
    _make_event("WILD02")
    for payload in ("%", "_", "%%"):
        response = client.get(SEARCH_URL, {"q": payload})
        assert response.status_code == 200
        assert response.data["results"] == [], payload


@pytest.mark.django_db
def test_search_injection_in_price_and_category_is_rejected_cleanly(api_client):
    client, _ = _authed(api_client, "sqli3@example.com")
    for params in (
        {"min_price": "' OR '1'='1"},
        {"max_price": "1; DROP TABLE events_event"},
        {"category": "' OR '1'='1"},
        {"date_from": "2026-01-01' OR '1'='1"},
        {"date_from": "2026-13-45"},
    ):
        response = client.get(SEARCH_URL, params)
        assert response.status_code == 400, (params, response.content[:300])
        assert response.data["error"]["code"] in ("VALIDATION_ERROR", "INVALID_DATE")
        _assert_no_secret_strings(response.content.decode())
        assert Event.objects.count() >= 0  # table intact


@pytest.mark.django_db
def test_ordering_param_is_ignored_not_injectable(api_client):
    """There is no ordering support; `ordering` must be ignored (default
    date ascending) and must never reach the ORM as raw SQL."""
    client, _ = _authed(api_client, "ord@example.com")
    _make_event("ORD01")
    _make_event("ORD02")
    for ordering in ("-ticket_price", "ticket_price; DROP TABLE events_event", "id", "-date_time"):
        response = client.get(EVENTS_URL, {"ordering": ordering})
        assert response.status_code == 200, ordering
        assert Event.objects.count() >= 2
    response = client.get(EVENTS_URL, {"ordering": "-ticket_price"})
    dates = [r["date_time"] for r in response.data["results"]]
    assert dates == sorted(dates)


@pytest.mark.django_db
def test_search_q_does_not_leak_other_fields(api_client):
    """A matching search result exposes only the public event shape —
    no created_by, no internal ids beyond the event UUID."""
    client, _ = _authed(api_client, "leakq@example.com")
    _make_event("LEAK01")
    response = client.get(SEARCH_URL, {"q": "Rock"})
    assert response.status_code == 200
    assert len(response.data["results"]) == 1
    assert "created_by" not in response.data["results"][0]
    assert "password" not in response.content.decode().lower()


# ---------------------------------------------------------------------------
# Error leakage — forced 500s
# ---------------------------------------------------------------------------


class BoomView(APIView):
    """Test view that always raises, to force a real 500 through the
    full stack (mirrors tests/test_error_envelope.py's approach)."""

    def get(self, request):
        raise RuntimeError("boom — secret internal detail")


urlpatterns = [path("boom", BoomView.as_view(), name="boom")]


@pytest.mark.django_db
@override_settings(
    ROOT_URLCONF="tests.test_deep_security", DEBUG=False, ALLOWED_HOSTS=["testserver"]
)
def test_forced_500_is_generic_internal_error(api_client):
    response = api_client.get("/boom")
    assert response.status_code == 500
    assert response.data["error"] == {
        "code": "INTERNAL_ERROR",
        "message": "An unexpected error occurred.",
    }
    body = response.content.decode()
    assert "RuntimeError" not in body
    assert "boom" not in body
    assert "Traceback" not in body
    assert "test_deep_security" not in body


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_unknown_route_500_never_leaks_paths(api_client):
    response = api_client.get("/api/no-such-route")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"
    _assert_no_secret_strings(response.content.decode())


@pytest.mark.django_db
def test_handler_maps_unexpected_exception_to_generic_500():
    response = ticketbox_exception_handler(ValueError("db password=hunter2"), context={})
    assert response.status_code == 500
    assert response.data["error"] == {
        "code": "INTERNAL_ERROR",
        "message": "An unexpected error occurred.",
    }
    assert "hunter2" not in str(response.data)


@pytest.mark.django_db
def test_error_bodies_never_contain_secrets(api_client):
    """Sweep of error paths: no error body may echo back secrets,
    tracebacks, or SQL."""
    client, _ = _authed(api_client, "errleak@example.com")
    probes = [
        lambda: client.get(f"{EVENTS_URL}/{uuid.uuid4()}"),
        lambda: client.post(REGISTER_URL, {"email": "x", "password": "y"}, format="json"),
        lambda: client.post(
            LOGIN_URL,
            {"email": "nope@example.com", "password": "bad"},
            format="json",
        ),
        lambda: client.get(SEARCH_URL, {"min_price": "not-a-number"}),
        lambda: client.post(f"{EVENTS_URL}/{uuid.uuid4()}/book", {"tickets": "x"}, format="json"),
        lambda: client.get("/api/definitely-not-here"),
    ]
    for probe in probes:
        response = probe()
        assert response.status_code in (400, 404), response.content[:200]
        body = response.content.decode(errors="replace")
        for marker in LEAK_MARKERS:
            assert marker not in body, (marker, response.status_code)


# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------


@pytest.mark.django_db
def test_preflight_allowed_origin_gets_cors_headers(api_client):
    response = api_client.options(
        EVENTS_URL,
        HTTP_ORIGIN=ALLOWED_ORIGIN,
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
        HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization, content-type",
    )
    assert response.status_code == 200
    assert response["Access-Control-Allow-Origin"] == ALLOWED_ORIGIN
    assert "GET" in response["Access-Control-Allow-Methods"]
    assert "authorization" in response["Access-Control-Allow-Headers"].lower()


@pytest.mark.django_db
def test_preflight_disallowed_origin_gets_no_cors_headers(api_client):
    response = api_client.options(
        EVENTS_URL,
        HTTP_ORIGIN=DISALLOWED_ORIGIN,
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
        HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization",
    )
    assert "Access-Control-Allow-Origin" not in response
    assert DISALLOWED_ORIGIN not in response.content.decode()


@pytest.mark.django_db
def test_preflight_does_not_reflect_arbitrary_origin(api_client):
    """The origin must come from the allowlist, never be echoed back
    verbatim for an arbitrary Origin header."""
    for origin in (
        "http://evil.example.com",
        "https://localhost:5173.evil.com",
        "http://localhost:5173@evil.com",
        "null",
    ):
        response = api_client.options(
            EVENTS_URL,
            HTTP_ORIGIN=origin,
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
        )
        assert response.get("Access-Control-Allow-Origin") != origin, origin


@pytest.mark.django_db
def test_cors_credentials_not_allowed_by_default(api_client):
    """CORS_ALLOW_CREDENTIALS is unset (False): no
    Access-Control-Allow-Credentials header is emitted, so a browser
    cannot send cookies/credentials cross-origin to this API."""
    response = api_client.options(
        EVENTS_URL,
        HTTP_ORIGIN=ALLOWED_ORIGIN,
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
    )
    assert "Access-Control-Allow-Credentials" not in response
    client, _ = _authed(api_client, "corscred@example.com")
    response = client.get(EVENTS_URL, HTTP_ORIGIN=ALLOWED_ORIGIN)
    assert "Access-Control-Allow-Credentials" not in response


@pytest.mark.django_db
def test_cors_allowed_origin_on_auth_endpoints(api_client):
    """Preflight to the public auth endpoints from the allowed origin
    is answered; from a disallowed origin it is not."""
    allowed = api_client.options(
        REGISTER_URL,
        HTTP_ORIGIN=ALLOWED_ORIGIN,
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
        HTTP_ACCESS_CONTROL_REQUEST_HEADERS="content-type",
    )
    assert allowed["Access-Control-Allow-Origin"] == ALLOWED_ORIGIN
    denied = api_client.options(
        REGISTER_URL,
        HTTP_ORIGIN=DISALLOWED_ORIGIN,
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
    )
    assert "Access-Control-Allow-Origin" not in denied


# ---------------------------------------------------------------------------
# Security headers (observed, compared against Django defaults)
# ---------------------------------------------------------------------------


@pytest.mark.django_db
def test_security_headers_present_on_api_response(api_client):
    """Django SecurityMiddleware defaults: nosniff + frame deny.
    Asserted as observed behaviour, not as a plan requirement."""
    client, _ = _authed(api_client, "hdr@example.com")
    response = client.get(EVENTS_URL)
    assert response.status_code == 200
    assert response["X-Content-Type-Options"] == "nosniff"
    assert response["X-Frame-Options"] == "DENY"


@pytest.mark.django_db
def test_security_headers_present_on_error_response(api_client):
    client, _ = _authed(api_client, "hdr2@example.com")
    response = client.get(f"{EVENTS_URL}/{uuid.uuid4()}")
    assert response.status_code == 404
    assert response["X-Content-Type-Options"] == "nosniff"
    assert response["X-Frame-Options"] == "DENY"


@pytest.mark.django_db
def test_hsts_and_csp_headers_absent_recorded(api_client):
    """Recorded observation (not a plan requirement): no HSTS and no
    Content-Security-Policy headers are emitted — SECURE_HSTS_SECONDS
    and any CSP middleware are unset in settings. This is expected
    for a local dev server, but a production deployment behind HTTPS
    would want HSTS; see the domain report."""
    client, _ = _authed(api_client, "hdr3@example.com")
    response = client.get(EVENTS_URL)
    assert "Strict-Transport-Security" not in response
    assert "Content-Security-Policy" not in response
    assert "Referrer-Policy" in response  # Django default: same-origin


# ---------------------------------------------------------------------------
# Throttling — confirm it is still ABSENT (known gap, do not implement)
# ---------------------------------------------------------------------------


@pytest.mark.django_db
def test_rapid_failed_logins_are_not_throttled(api_client):
    """Known gap (plan limitation, open user step: add throttling before
    going live): 30 rapid failed logins must all return 400, never 429.
    If this test ever starts failing with 429s, throttling was added —
    update this test and the report."""
    from django.conf import settings as dj_settings

    assert not getattr(dj_settings, "REST_FRAMEWORK", {}).get("DEFAULT_THROTTLE_CLASSES")
    statuses = set()
    for _ in range(30):
        response = api_client.post(
            LOGIN_URL,
            {"email": "brute@example.com", "password": "WrongPass1"},
            format="json",
        )
        statuses.add(response.status_code)
    assert statuses == {400}, statuses
    assert response.data["error"]["code"] == "INVALID_CREDENTIALS"


@pytest.mark.django_db
def test_rapid_failed_registers_are_not_throttled(api_client):
    """Same absence on register: repeated invalid payloads are never 429."""
    statuses = set()
    for _ in range(20):
        response = api_client.post(
            REGISTER_URL,
            {"email": "not-an-email", "full_name": "X", "password": "short", "password2": "short"},
            format="json",
        )
        statuses.add(response.status_code)
    assert statuses == {400}, statuses
