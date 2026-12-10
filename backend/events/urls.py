"""URL configuration for the events app (mounted at /api/events/).

``trailing_slash=False``: the plan's URLs have no trailing slash
(``POST /api/events``, ``GET /api/events/search``), matching the
accounts app's slash-less style. SimpleRouter (no API root view).
"""

from rest_framework.routers import SimpleRouter

from events.views import EventViewSet

router = SimpleRouter(trailing_slash=False)
router.register("events", EventViewSet, basename="event")

urlpatterns = router.urls
