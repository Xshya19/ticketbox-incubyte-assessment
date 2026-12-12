"""Django settings for TicketBox.

PostgreSQL-only: the database is configured from ``DATABASE_URL`` and
defaults to a local PostgreSQL database. There is intentionally no
fallback to any other engine.
"""

import os
from datetime import timedelta
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


# Fail closed: DEBUG defaults to False; local development sets DEBUG=True
# via .env (see .env.example and start.sh).
DEBUG = _env_bool("DEBUG", default=False)
VERCEL_DEPLOYMENT = _env_bool("VERCEL", default=False)

DEV_SECRET_KEY = "django-insecure-dev-only-change-me-in-production"
# The dev-default SECRET_KEY is usable only when DEBUG is True (local
# dev). In production (DEBUG=False) a fresh value of at least 50
# characters must come from the environment — starting without one,
# with the public example key, or with a short guessable key fails
# fast. The raise is exercised by backend/tests/test_settings_security.py
# via a subprocess, so it is invisible to in-process coverage measurement.
SECRET_KEY = os.environ.get("SECRET_KEY")
# .strip(): a whitespace-only SECRET_KEY (" ") is truthy and used to
# pass this check; it is no key at all.
if not DEBUG and (
    not (SECRET_KEY or "").strip()
    or (SECRET_KEY or "").strip() == DEV_SECRET_KEY
    or len((SECRET_KEY or "").strip()) < 50
):  # pragma: no cover - subprocess-tested
    raise ImproperlyConfigured(
        "SECRET_KEY must be a fresh, non-default value of at least 50 "
        "characters when DEBUG is False."
    )
SECRET_KEY = SECRET_KEY or DEV_SECRET_KEY

if not DEBUG and not os.environ.get("DATABASE_URL"):
    # Never silently fall back to the known-credential local default in
    # production (see DATABASES below).
    raise ImproperlyConfigured("DATABASE_URL must be set when DEBUG is False.")

ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]

# CORS: the browser frontend (Vite dev server, later Vercel) calls this
# API cross-origin. Comma-separated list, e.g.
# CORS_ALLOWED_ORIGINS=http://localhost:5173,https://ticketbox.vercel.app
CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get(
        "CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "core",
    "accounts",
    "events",
    "bookings",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR.parent / "frontend" / "dist"] if VERCEL_DEPLOYMENT else [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

AUTH_USER_MODEL = "accounts.CustomUser"

DATABASES = {
    "default": dj_database_url.config(
        default="postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox",
        conn_max_age=600,
        conn_health_checks=True,
    )
}

# Production transport hardening (deploy checks W004/W008/W012/W016).
# The API is bearer-JWT, so these mainly protect the Django admin and
# any session surface; they are enabled only in non-DEBUG mode so local
# http development keeps working.
if not DEBUG:
    SECURE_SSL_REDIRECT = True
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDEVSUBDOMAIN = True
# pytest-django runs tests against this database, never the dev database.
# The test database name can be overridden per agent (TICKETBOX_TEST_DB)
# so parallel test runs do not share one test database. Default is the
# single shared name used by CI and by every documented command.
DATABASES["default"]["TEST"] = {"NAME": os.environ.get("TICKETBOX_TEST_DB", "ticketbox_test")}

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.CommonPasswordValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.NumericPasswordValidator",
    },
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
if VERCEL_DEPLOYMENT:
    # Vercel collects these files into its CDN build output. Keep the
    # React app's Vite assets alongside Django's own static assets.
    STATICFILES_DIRS = [BASE_DIR.parent / "frontend" / "dist"]
    STATIC_ROOT = BASE_DIR / "static_collected"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_PAGINATION_CLASS": "config.pagination.StandardResultsSetPagination",
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "EXCEPTION_HANDLER": "core.exceptions.ticketbox_exception_handler",
    "DEFAULT_THROTTLE_RATES": {
        "auth_login": "10/min",
        "auth_register": "100/min",
        "auth_refresh": "100/min",
    },
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=60),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "AUTH_HEADER_TYPES": ("Bearer", "bearer"),
    # Rotate on every refresh and blacklist the presented token, so a
    # leaked refresh token dies at first reuse and logout can revoke.
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
}
