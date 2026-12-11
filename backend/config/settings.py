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

DEBUG = os.environ.get("DEBUG", "True") == "True"

DEV_SECRET_KEY = "django-insecure-dev-only-change-me-in-production"
# The dev-default SECRET_KEY is usable only when DEBUG is True (local
# dev). In production (DEBUG=False) a fresh value must come from the
# environment — starting without one or with the public example key
# fails fast. The raise is exercised by backend/tests/test_settings_security.py
# via a subprocess, so it is invisible to in-process coverage measurement.
SECRET_KEY = os.environ.get("SECRET_KEY")
# .strip(): a whitespace-only SECRET_KEY (" ") is truthy and used to
# pass this check; it is no key at all.
if not DEBUG and (
    not (SECRET_KEY or "").strip() or (SECRET_KEY or "").strip() == DEV_SECRET_KEY
):  # pragma: no cover - subprocess-tested
    raise ImproperlyConfigured(
        "SECRET_KEY must be set to a fresh, non-default value when DEBUG is False."
    )
SECRET_KEY = SECRET_KEY or DEV_SECRET_KEY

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
        "DIRS": [],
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
    )
}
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

STATIC_URL = "static/"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_PAGINATION_CLASS": "config.pagination.StandardResultsSetPagination",
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "EXCEPTION_HANDLER": "core.exceptions.ticketbox_exception_handler",
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=60),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "AUTH_HEADER_TYPES": ("Bearer", "bearer"),
}
