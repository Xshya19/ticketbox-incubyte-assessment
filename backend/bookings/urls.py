"""URL configuration for the bookings app (mounted at /api/bookings/).

``trailing_slash=False``: the plan's URLs have no trailing slash,
matching the accounts and events apps. SimpleRouter (no API root).
"""

from rest_framework.routers import SimpleRouter

from bookings.views import BookingViewSet

router = SimpleRouter(trailing_slash=False)
router.register("bookings", BookingViewSet, basename="booking")

urlpatterns = router.urls
