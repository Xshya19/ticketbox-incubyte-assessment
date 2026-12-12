"""Create the public demo accounts during Vercel production builds."""

import os

from django.core.management.base import BaseCommand, CommandError

from accounts.models import CustomUser


REVIEWER_ACCOUNTS = (
    {
        "email": "attendee@ticketbox.demo",
        "full_name": "TicketBox Demo Attendee",
        "password": "9r6PJXlr69Rs4arxxMxUvhoN",
        "role": CustomUser.Role.USER,
    },
    {
        "email": "organizer@ticketbox.demo",
        "full_name": "TicketBox Demo Organizer",
        "password": "AdA0BorHrD8CAJTDPwbeUCLs",
        "role": CustomUser.Role.ADMIN,
    },
    {
        "email": "userdemo@ticketbox.demo",
        "full_name": "TicketBox Sample Attendee",
        "password": "userdemo",
        "role": CustomUser.Role.USER,
    },
    {
        "email": "admindemo@ticketbox.demo",
        "full_name": "TicketBox Sample Organizer",
        "password": "admindemo",
        "role": CustomUser.Role.ADMIN,
    },
)


class Command(BaseCommand):
    help = "Seed the documented public attendee and organizer review accounts."

    def handle(self, *args, **options):
        if os.environ.get("VERCEL_ENV") != "production":
            raise CommandError("Reviewer accounts may only be seeded in Vercel production.")

        for account in REVIEWER_ACCOUNTS:
            user, _ = CustomUser.objects.get_or_create(
                email=account["email"],
                defaults={
                    "full_name": account["full_name"],
                    "role": account["role"],
                },
            )
            user.full_name = account["full_name"]
            user.role = account["role"]
            user.is_active = True
            user.is_staff = False
            user.is_superuser = False
            user.set_password(account["password"])
            user.save(
                update_fields=[
                    "full_name",
                    "role",
                    "is_active",
                    "is_staff",
                    "is_superuser",
                    "password",
                ]
            )
            self.stdout.write(f"Ready: {account['email']} ({account['role']}).")
