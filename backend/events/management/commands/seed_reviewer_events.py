"""Create the sample events used by the public production review demo."""

import os

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from accounts.models import CustomUser
from events.management.commands.seed_demo import DEMO_EVENTS
from events.models import Event


class Command(BaseCommand):
    help = "Seed the public review events during Vercel production builds."

    def handle(self, *args, **options):
        if os.environ.get("VERCEL_ENV") != "production":
            raise CommandError("Reviewer events may only be seeded in Vercel production.")

        organizer = CustomUser.objects.get(email="organizer@ticketbox.demo")
        for code, name, venue, category, offset, price, seats, total in DEMO_EVENTS:
            Event.objects.get_or_create(
                code=code,
                defaults={
                    "name": name,
                    "venue": venue,
                    "category": category,
                    "date_time": timezone.now() + offset,
                    "ticket_price": price,
                    "seats_available": seats,
                    "total_seats": total,
                    "created_by": organizer,
                },
            )

        self.stdout.write(self.style.SUCCESS(f"Ready: {len(DEMO_EVENTS)} reviewer events."))
