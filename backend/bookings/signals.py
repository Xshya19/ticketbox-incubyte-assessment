"""Keep event inventory consistent when a user and their bookings are deleted."""

from django.conf import settings
from django.db.models import F, Sum
from django.db.models.signals import pre_delete
from django.dispatch import receiver

from bookings.models import Booking
from events.models import Event


@receiver(pre_delete, sender=settings.AUTH_USER_MODEL)
def restore_confirmed_booking_seats(sender, instance, using, **kwargs):
    """Refund seats from confirmed bookings before the FK cascade removes them."""
    confirmed = (
        Booking.objects.using(using)
        .filter(user_id=instance.pk, status=Booking.Status.CONFIRMED)
        .values("event_id")
        .annotate(tickets_to_restore=Sum("tickets"))
    )
    for row in confirmed:
        Event.objects.using(using).filter(pk=row["event_id"]).update(
            seats_available=F("seats_available") + row["tickets_to_restore"]
        )
