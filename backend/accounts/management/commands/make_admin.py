"""Grant the admin role to an existing user.

Usage: python manage.py make_admin <email>

One of only two ways to become an admin (plan A1); the other is the dev
seed command. Registration can never set the role.
"""

from django.core.management.base import BaseCommand, CommandError

from accounts.models import CustomUser
from accounts.services import promote_to_admin


class Command(BaseCommand):
    help = "Grant the admin role to the user with the given email."

    def add_arguments(self, parser):
        parser.add_argument("email", type=str, help="Email of the user to promote.")

    def handle(self, *args, **options):
        email = options["email"]
        try:
            promote_to_admin(email=email)
        except CustomUser.DoesNotExist:
            raise CommandError(f"No user found with email {email}.") from None
        self.stdout.write(self.style.SUCCESS(f"{email} is now an admin."))
