"""Expose the Django project in backend/ to Vercel's root-level runtime."""

import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND))
__path__ = [str(BACKEND / "config")]
