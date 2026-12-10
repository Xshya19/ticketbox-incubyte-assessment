"""Seed demo data (dev only).

Usage: SEED_DEMO=true python manage.py seed_demo

Creates the admin user (admin@ticketbox.dev / Admin@123) and 12 demo
events across all 5 categories, spread over the next 60 days: one
sold out, one starting in 2 hours, one past event (to prove the list
hides it). Safe to re-run: users and events are keyed by email/code.

Refuses to run unless DEBUG is True and SEED_DEMO=true. The past
event is created directly (not via the event service) because the
service rightly forbids past dates — the seed exists to prove the list
hides such events.
"""

import os
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from accounts.models import CustomUser
from accounts.services import promote_to_admin
from events.models import Event

ADMIN_EMAIL = "admin@ticketbox.dev"
ADMIN_PASSWORD = "Admin@123"
ADMIN_NAME = "TicketBox Admin"

# (code, name, venue, category, offset, ticket_price, seats, total)
DEMO_EVENTS = [
    (
        "ROCK25",
        "Rock Night Live",
        "Town Hall, Bhuj",
        "concert",
        timedelta(days=5),
        "1500.00",
        200,
        200,
    ),
    (
        "JAZZ26",
        "Jazz Under the Stars",
        "Riverfront Amphitheatre",
        "concert",
        timedelta(days=12),
        "999.00",
        150,
        150,
    ),
    (
        "PYCON26",
        "Python Developers Conference",
        "Convention Centre, Bhuj",
        "conference",
        timedelta(days=20),
        "2500.00",
        300,
        300,
    ),
    (
        "TECH26",
        "Tech Summit 2026",
        "Convention Centre, Bhuj",
        "conference",
        timedelta(days=35),
        "4999.00",
        500,
        500,
    ),
    (
        "CRIC26",
        "Bhuj Premier League Final",
        "District Cricket Ground",
        "sports",
        timedelta(days=8),
        "750.00",
        5000,
        5000,
    ),
    (
        "FOOT26",
        "Inter-College Football Derby",
        "Polytechnic Sports Ground",
        "sports",
        timedelta(days=45),
        "199.00",
        800,
        800,
    ),
    (
        "PLAY26",
        "Hamlet — Evening Theatre",
        "Town Hall, Bhuj",
        "theatre",
        timedelta(days=15),
        "650.00",
        120,
        120,
    ),
    (
        "DANCE26",
        "Classical Dance Recital",
        "Cultural Hall, Bhuj",
        "theatre",
        timedelta(days=55),
        "450.00",
        200,
        200,
    ),
    (
        "FOOD26",
        "Bhuj Food Festival",
        "Lake View Ground",
        "other",
        timedelta(days=25),
        "99.00",
        1000,
        1000,
    ),
    (
        "SOLD26",
        "Sold-Out Rock Encore",
        "Town Hall, Bhuj",
        "concert",
        timedelta(days=18),
        "1200.00",
        0,
        150,
    ),
    (
        "SOON26",
        "Acoustic Evening",
        "Café Courtyard, Bhuj",
        "concert",
        timedelta(hours=2),
        "299.00",
        80,
        80,
    ),
    (
        "PAST26",
        "Last Season Gala",
        "Town Hall, Bhuj",
        "other",
        timedelta(days=-10),
        "499.00",
        50,
        200,
    ),
]


class Command(BaseCommand):
    help = "Seed the dev admin user and 12 demo events (dev only)."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_demo refuses to run when DEBUG is False.")
        if os.environ.get("SEED_DEMO") != "true":
            raise CommandError("seed_demo requires SEED_DEMO=true.")
        admin = self._seed_admin()
        for code, name, venue, category, offset, price, seats, total in DEMO_EVENTS:
            Event.objects.update_or_create(
                code=code,
                defaults={
                    "name": name,
                    "venue": venue,
                    "category": category,
                    "date_time": timezone.now() + offset,
                    "ticket_price": price,
                    "seats_available": seats,
                    "total_seats": total,
                    "created_by": admin,
                },
            )
        self.stdout.write(
            self.style.SUCCESS(f"Seeded admin {ADMIN_EMAIL} and {len(DEMO_EVENTS)} events.")
        )

    def _seed_admin(self):
        user, _ = CustomUser.objects.get_or_create(
            email=ADMIN_EMAIL, defaults={"full_name": ADMIN_NAME}
        )
        user.set_password(ADMIN_PASSWORD)
        user.save(update_fields=["password"])
        return promote_to_admin(email=ADMIN_EMAIL)
