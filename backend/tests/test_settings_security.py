"""Production SECRET_KEY hardening (Phase 7, Task 0 deferred item).

When ``DEBUG`` is ``False`` the dev-default ``SECRET_KEY`` must not be
usable: starting Django without a ``SECRET_KEY`` environment variable
(or with an empty one) must fail fast. These tests exercise the real
startup path — a subprocess running ``manage.py check`` with a
controlled environment — rather than re-reading the settings module
in-process.
"""

import os
import subprocess
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _run_check(env_overrides: dict[str, str | None]) -> subprocess.CompletedProcess[str]:
    env = dict(os.environ)
    # Production settings also require DATABASE_URL; `manage.py check`
    # never connects, so a syntactically valid dummy URL is enough.
    env.setdefault(
        "DATABASE_URL", "postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox"
    )
    for key, value in env_overrides.items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    return subprocess.run(
        [sys.executable, str(BACKEND_DIR / "manage.py"), "check"],
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        cwd=BACKEND_DIR,
    )


def test_production_without_secret_key_fails_fast():
    result = _run_check({"DEBUG": "False", "SECRET_KEY": None})
    assert result.returncode != 0
    assert "SECRET_KEY" in result.stderr


def test_production_with_empty_secret_key_fails_fast():
    result = _run_check({"DEBUG": "False", "SECRET_KEY": ""})
    assert result.returncode != 0
    assert "SECRET_KEY" in result.stderr


def test_production_with_public_development_secret_key_fails_fast():
    result = _run_check(
        {
            "DEBUG": "False",
            "SECRET_KEY": "django-insecure-dev-only-change-me-in-production",
        }
    )
    assert result.returncode != 0
    assert "SECRET_KEY" in result.stderr


def test_production_with_secret_key_starts():
    result = _run_check(
        {
            "DEBUG": "False",
            "SECRET_KEY": "test-only-long-random-secret-key-for-production-0123456789",
        }
    )
    assert result.returncode == 0, result.stderr


def test_production_with_short_secret_key_fails_fast():
    result = _run_check({"DEBUG": "False", "SECRET_KEY": "test-only-long-random-secret-key"})
    assert result.returncode != 0
    assert "SECRET_KEY" in result.stderr


def test_debug_without_secret_key_still_starts():
    result = _run_check({"DEBUG": "True", "SECRET_KEY": None})
    assert result.returncode == 0, result.stderr


def test_production_with_whitespace_only_secret_key_fails_fast():
    result = _run_check({"DEBUG": "False", "SECRET_KEY": " "})
    assert result.returncode != 0
    assert "SECRET_KEY" in result.stderr
