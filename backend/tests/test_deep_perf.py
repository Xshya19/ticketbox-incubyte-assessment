"""Performance smoke tests (deep-test audit, domain 09).

SLOW BY DESIGN — this file must NOT run in the default suite.
Run it explicitly, against its own test database::

    cd backend && DATABASE_URL=postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox \\
        TICKETBOX_TEST_DB=ticketbox_test_d9 \\
        .venv/bin/python -m pytest -q -p no:cacheprovider tests/test_deep_perf.py

Every test is marked ``@pytest.mark.slow`` for that reason.

What is covered (plan §4 architecture, §7 test lists):

* Seed 500 events in the TEST database and measure list latency
  (page 1, page 50) and search latency (by name, category, date
  range, price range, combined filters).
* N+1 check: query counts for list / search / detail / my-bookings
  via ``CaptureQueriesContext`` — the count must be bounded and
  identical at 12 events and at 500 events (or 5 vs 200 bookings).
* Pagination behaviour at scale: page beyond last, page_size cap,
  count correctness.
* Booking latency with many existing bookings on the event (does the
  locked decrement slow down?).
* My-bookings latency with many bookings per user.

Timing assertions are deliberately LOOSE (generous upper bounds):
the machine has ~1.5 shared CPUs and 15 other agents run
concurrently, so absolute timings are noisy. A test fails only on a
gross regression. Query counts are the hard evidence; timings are
indicative and are printed (``[perf]`` lines — run with ``-s`` to
see them) and recorded in the domain report.
"""

import time
from datetime import timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from accounts.services import issue_tokens
from bookings.models import Booking
from events.models import Event

EVENTS_URL = "/api/events"
SEARCH_URL = "/api/events/search"
BOOKINGS_ME_URL = "/api/bookings/me"

# Loose upper bounds (ms). Expected values on an idle machine are
# one to two orders of magnitude below these; the bounds exist only
# to catch gross regressions, not to flake on a loaded machine.
MAX_LIST_MS = 5000
MAX_SEARCH_MS = 5000
MAX_BOOK_MS = 5000
MAX_MY_BOOKINGS_MS = 5000

# Hard query-count bounds. The real N+1 detector is the
# small-vs-large equality assertion in each test; these caps only
# catch an unexpectedly chatty endpoint (auth + count + page fetch
# is 3 queries for a list; detail and my-bookings are similar).
MAX_LIST_QUERIES = 8
MAX_SEARCH_QUERIES = 8
MAX_DETAIL_QUERIES = 8
MAX_MY_BOOKINGS_QUERIES = 8

CATEGORIES = ["concert", "conference", "sports", "theatre", "other"]


def _user_client(api_client, email="perf-user@example.com"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Perf User", password="UserPass1"
    )
    tokens = issue_tokens(user)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return api_client, user


def _seed_events(count=500, offset=0):
    """Bulk-create ``count`` future events with a deterministic mix.

    Deterministic mix (so expected search counts are exact):
    * every 10th event is named ``Rock Night <n>``  -> q=rock hits count/10
    * category cycles the 5 categories            -> each hits count/5
    * price cycles 100..2000 in steps of 100      -> 500..1000 hits 6/20
    * date_time spreads over the next 365 days

    ``offset`` shifts the index base so a second seed in the same
    test does not reuse codes (``code`` is unique).
    """
    now = timezone.now()
    events = [
        Event(
            code=f"PERF-{offset + index:04d}",
            name=f"Rock Night {offset + index}"
            if (offset + index) % 10 == 0
            else f"Perf Event {offset + index}",
            venue=f"Venue {(offset + index) % 25}",
            category=CATEGORIES[(offset + index) % len(CATEGORIES)],
            date_time=now
            + timedelta(
                days=((offset + index) % 365) + 1,
                hours=(offset + index) % 24,
            ),
            ticket_price=Decimal(100 + ((offset + index) % 20) * 100),
            seats_available=100,
            total_seats=100,
        )
        for index in range(count)
    ]
    Event.objects.bulk_create(events)
    return list(Event.objects.order_by("code"))


def _seed_bookings(user, events, count):
    """Bulk-create ``count`` confirmed bookings for ``user`` spread over ``events``."""
    bookings = [
        Booking(
            user=user,
            event=events[index % len(events)],
            tickets=1,
            total_price=Decimal("100.00"),
            status=Booking.Status.CONFIRMED,
        )
        for index in range(count)
    ]
    Booking.objects.bulk_create(bookings)


def _timed(func):
    """Run ``func()`` and return ``(result, elapsed_ms)``."""
    start = time.perf_counter()
    result = func()
    return result, (time.perf_counter() - start) * 1000


def _count_queries(func):
    """Run ``func()`` and return ``(result, query_count)``."""
    with CaptureQueriesContext(connection) as ctx:
        result = func()
    return result, len(ctx)


def _perf(name, **metrics):
    detail = ", ".join(f"{key}={value}" for key, value in metrics.items())
    print(f"[perf] {name}: {detail}")


# ---------------------------------------------------------------------------
# List latency at scale
# ---------------------------------------------------------------------------


@pytest.mark.slow
@pytest.mark.django_db
def test_list_page_1_latency_with_500_events(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    response, elapsed_ms = _timed(lambda: client.get(EVENTS_URL))
    _perf("list page 1 (500 events)", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 200
    assert response.data["count"] == 500
    assert len(response.data["results"]) == 10
    assert elapsed_ms < MAX_LIST_MS


@pytest.mark.slow
@pytest.mark.django_db
def test_list_page_50_latency_with_500_events(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    response, elapsed_ms = _timed(lambda: client.get(EVENTS_URL, {"page": 50}))
    _perf("list page 50 (500 events)", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 200
    assert response.data["count"] == 500
    assert len(response.data["results"]) == 10  # last of 50 pages of 10
    assert response.data["next"] is None
    assert elapsed_ms < MAX_LIST_MS


# ---------------------------------------------------------------------------
# Search latency at scale
# ---------------------------------------------------------------------------


@pytest.mark.slow
@pytest.mark.django_db
def test_search_by_name_latency_with_500_events(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    response, elapsed_ms = _timed(lambda: client.get(SEARCH_URL, {"q": "rock"}))
    _perf("search by name 'rock' (500 events)", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 200
    assert response.data["count"] == 50  # every 10th event
    assert elapsed_ms < MAX_SEARCH_MS


@pytest.mark.slow
@pytest.mark.django_db
def test_search_by_category_latency_with_500_events(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    response, elapsed_ms = _timed(lambda: client.get(SEARCH_URL, {"category": "concert"}))
    _perf("search by category 'concert' (500 events)", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 200
    assert response.data["count"] == 100  # one of five categories
    assert elapsed_ms < MAX_SEARCH_MS


@pytest.mark.slow
@pytest.mark.django_db
def test_search_by_date_range_latency_with_500_events(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)
    date_from = (timezone.now() + timedelta(days=10)).date().isoformat()
    date_to = (timezone.now() + timedelta(days=110)).date().isoformat()
    expected = Event.objects.filter(
        date_time__date__gte=date_from, date_time__date__lte=date_to
    ).count()

    response, elapsed_ms = _timed(
        lambda: client.get(SEARCH_URL, {"date_from": date_from, "date_to": date_to})
    )
    _perf("search by date range 10..110d (500 events)", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 200
    assert response.data["count"] == expected
    assert response.data["count"] > 100
    assert elapsed_ms < MAX_SEARCH_MS


@pytest.mark.slow
@pytest.mark.django_db
def test_search_by_price_range_latency_with_500_events(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    response, elapsed_ms = _timed(
        lambda: client.get(SEARCH_URL, {"min_price": "500", "max_price": "1000"})
    )
    _perf("search by price range 500..1000 (500 events)", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 200
    assert response.data["count"] == 150  # 6 of the 20 price steps
    assert elapsed_ms < MAX_SEARCH_MS


@pytest.mark.slow
@pytest.mark.django_db
def test_search_combined_filters_latency_with_500_events(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    params = {"q": "rock", "category": "concert", "min_price": "1000"}
    response, elapsed_ms = _timed(lambda: client.get(SEARCH_URL, params))
    _perf("search combined q+category+price (500 events)", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 200
    # Rock events are every 10th (prices 100/1100 alternating by
    # index%20); concert is implied (index%10==0 -> index%5==0);
    # min_price 1000 keeps only the 1100 ones: index%20==10 -> 25.
    assert response.data["count"] == 25
    assert elapsed_ms < MAX_SEARCH_MS


# ---------------------------------------------------------------------------
# N+1 query-count checks: cost must be independent of data volume
# ---------------------------------------------------------------------------


@pytest.mark.slow
@pytest.mark.django_db
def test_list_query_count_is_constant_as_events_grow(api_client):
    client, _ = _user_client(api_client)
    _seed_events(12)

    _, small_count = _count_queries(lambda: client.get(EVENTS_URL))
    _seed_events(488, offset=12)  # now 500 events in total (indices 0..499)
    _, large_count = _count_queries(lambda: client.get(EVENTS_URL))
    _perf("list queries", at_12_events=small_count, at_500_events=large_count)

    assert small_count <= MAX_LIST_QUERIES
    assert large_count <= MAX_LIST_QUERIES
    assert large_count == small_count, (
        f"list query count grew with data volume: {small_count} at 12 events, "
        f"{large_count} at 500 events (N+1 suspected)"
    )


@pytest.mark.slow
@pytest.mark.django_db
def test_search_query_count_is_constant_as_events_grow(api_client):
    client, _ = _user_client(api_client)
    _seed_events(12)

    _, small_count = _count_queries(lambda: client.get(SEARCH_URL, {"category": "concert"}))
    _seed_events(488, offset=12)  # now 500 events in total (indices 0..499)
    _, large_count = _count_queries(lambda: client.get(SEARCH_URL, {"category": "concert"}))
    _perf("search queries", at_12_events=small_count, at_500_events=large_count)

    assert small_count <= MAX_SEARCH_QUERIES
    assert large_count <= MAX_SEARCH_QUERIES
    assert large_count == small_count, (
        f"search query count grew with data volume: {small_count} at 12 events, "
        f"{large_count} at 500 events (N+1 suspected)"
    )


@pytest.mark.slow
@pytest.mark.django_db
def test_detail_query_count_is_bounded(api_client):
    client, _ = _user_client(api_client)
    events = _seed_events(500)
    event = events[250]

    _, query_count = _count_queries(lambda: client.get(f"{EVENTS_URL}/{event.id}"))
    _perf("detail queries (500 events)", queries=query_count)

    assert query_count <= MAX_DETAIL_QUERIES


@pytest.mark.slow
@pytest.mark.django_db
def test_my_bookings_query_count_is_constant_as_bookings_grow(api_client):
    client, user = _user_client(api_client)
    events = _seed_events(20)
    _seed_bookings(user, events, 5)

    _, small_count = _count_queries(lambda: client.get(BOOKINGS_ME_URL))
    _seed_bookings(user, events, 195)
    _, large_count = _count_queries(lambda: client.get(BOOKINGS_ME_URL))
    _perf("my-bookings queries", at_5_bookings=small_count, at_200_bookings=large_count)

    assert small_count <= MAX_MY_BOOKINGS_QUERIES
    assert large_count <= MAX_MY_BOOKINGS_QUERIES
    assert large_count == small_count, (
        f"my-bookings query count grew with data volume: {small_count} at 5 bookings, "
        f"{large_count} at 200 bookings (N+1 suspected)"
    )


# ---------------------------------------------------------------------------
# Pagination behaviour at scale
# ---------------------------------------------------------------------------


@pytest.mark.slow
@pytest.mark.django_db
def test_page_beyond_last_with_500_events_returns_empty_page(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    response = client.get(EVENTS_URL, {"page": 200, "page_size": 10})

    assert response.status_code == 200
    assert response.data["results"] == []
    assert response.data["count"] == 500
    assert response.data["next"] is None
    assert response.data["previous"] is not None
    assert "page=50" in response.data["previous"]


@pytest.mark.slow
@pytest.mark.django_db
def test_page_size_cap_enforced_with_500_events(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    response = client.get(EVENTS_URL, {"page_size": 100})

    assert response.status_code == 200
    assert response.data["count"] == 500
    assert len(response.data["results"]) == 50  # capped at max_page_size


@pytest.mark.slow
@pytest.mark.django_db
def test_list_count_correct_across_pages_with_500_events(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    first = client.get(EVENTS_URL, {"page_size": 50})
    assert first.status_code == 200
    assert first.data["count"] == 500
    assert len(first.data["results"]) == 50

    last = client.get(EVENTS_URL, {"page": 10, "page_size": 50})
    assert last.status_code == 200
    assert last.data["count"] == 500
    assert len(last.data["results"]) == 50
    assert last.data["next"] is None

    # No event appears on two pages and none is lost: the union of
    # all pages is the full set of 500 ids.
    seen = set()
    for page in range(1, 11):
        response = client.get(EVENTS_URL, {"page": page, "page_size": 50})
        assert response.status_code == 200
        for event in response.data["results"]:
            assert event["id"] not in seen, f"event {event['id']} duplicated across pages"
            seen.add(event["id"])
    assert len(seen) == 500


@pytest.mark.slow
@pytest.mark.django_db
def test_search_count_correct_at_scale(api_client):
    client, _ = _user_client(api_client)
    _seed_events(500)

    concert = client.get(SEARCH_URL, {"category": "concert", "page_size": 50})
    assert concert.status_code == 200
    assert concert.data["count"] == 100
    assert len(concert.data["results"]) == 50

    second = client.get(SEARCH_URL, {"category": "concert", "page": 2, "page_size": 50})
    assert second.status_code == 200
    assert len(second.data["results"]) == 50
    assert second.data["next"] is None


# ---------------------------------------------------------------------------
# Booking latency with many existing bookings on the event
# ---------------------------------------------------------------------------


def _make_bookable_event(code, seats):
    return Event.objects.create(
        code=code,
        name=f"Event {code}",
        venue="Town Hall, Bhuj",
        category="concert",
        date_time=timezone.now() + timedelta(days=30),
        ticket_price=Decimal("100.00"),
        seats_available=seats,
        total_seats=seats,
    )


@pytest.mark.slow
@pytest.mark.django_db
def test_booking_latency_on_fresh_event_baseline(api_client):
    client, _ = _user_client(api_client)
    event = _make_bookable_event("PERF-BOOK-0", seats=1000)

    response, elapsed_ms = _timed(
        lambda: client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json")
    )
    _perf("book 1 ticket, 0 prior bookings", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 201
    event.refresh_from_db()
    assert event.seats_available == 999
    assert elapsed_ms < MAX_BOOK_MS


@pytest.mark.slow
@pytest.mark.django_db
def test_booking_latency_with_200_existing_bookings(api_client):
    client, user = _user_client(api_client)
    event = _make_bookable_event("PERF-BOOK-200", seats=1000)
    # 200 confirmed bookings already exist; 200 seats are gone.
    _seed_bookings(user, [event], 200)
    Event.objects.filter(pk=event.pk).update(seats_available=800)
    event.refresh_from_db()
    assert event.seats_available == 800

    response, elapsed_ms = _timed(
        lambda: client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json")
    )
    _perf("book 1 ticket, 200 prior bookings", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 201
    event.refresh_from_db()
    assert event.seats_available == 799
    assert elapsed_ms < MAX_BOOK_MS


# ---------------------------------------------------------------------------
# My-bookings latency with many bookings per user
# ---------------------------------------------------------------------------


@pytest.mark.slow
@pytest.mark.django_db
def test_my_bookings_latency_with_5_bookings_baseline(api_client):
    client, user = _user_client(api_client)
    events = _seed_events(20)
    _seed_bookings(user, events, 5)

    response, elapsed_ms = _timed(lambda: client.get(BOOKINGS_ME_URL))
    _perf("my-bookings, 5 bookings", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 200
    assert response.data["count"] == 5
    assert len(response.data["results"]) == 5
    assert elapsed_ms < MAX_MY_BOOKINGS_MS


@pytest.mark.slow
@pytest.mark.django_db
def test_my_bookings_latency_with_200_bookings(api_client):
    client, user = _user_client(api_client)
    events = _seed_events(20)
    _seed_bookings(user, events, 200)

    response, elapsed_ms = _timed(lambda: client.get(BOOKINGS_ME_URL))
    _perf("my-bookings page 1, 200 bookings", ms=f"{elapsed_ms:.1f}")

    assert response.status_code == 200
    assert response.data["count"] == 200
    assert len(response.data["results"]) == 10

    last_page, last_ms = _timed(lambda: client.get(BOOKINGS_ME_URL, {"page": 20}))
    _perf("my-bookings page 20, 200 bookings", ms=f"{last_ms:.1f}")
    assert last_page.status_code == 200
    assert len(last_page.data["results"]) == 10
    assert last_page.data["next"] is None
    assert elapsed_ms < MAX_MY_BOOKINGS_MS
    assert last_ms < MAX_MY_BOOKINGS_MS
