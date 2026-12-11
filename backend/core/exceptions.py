"""Shared error envelope (plan §5.4) and domain errors.

Every error in the API uses one envelope::

    {"error": {"code": "SNAKE_CODE", "message": "human-readable",
               "details": {...}}}   # details only when field-level

One custom DRF exception handler converts every ``APIException``,
``ValidationError``, ``Http404``, ``PermissionDenied`` and domain
exception (``DomainError``) into this envelope. Views that answer
directly (accounts) build the same envelope with ``error_response``.
"""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404, JsonResponse
from rest_framework.exceptions import (
    APIException,
    AuthenticationFailed,
    NotAuthenticated,
    ParseError,
    PermissionDenied,
    UnsupportedMediaType,
    ValidationError,
)
from rest_framework.response import Response

INVALID_TOKEN_MESSAGE = "Token is invalid or expired."
FORBIDDEN_MESSAGE = "You do not have permission to perform this action."
NOT_FOUND_MESSAGE = "The requested resource was not found."
INTERNAL_ERROR_MESSAGE = "An unexpected error occurred."
VALIDATION_FAILED_MESSAGE = "Validation failed."


class DomainError(APIException):
    """A business-rule failure with a pinned §5.4 error code.

    Services raise this; the exception handler renders the envelope.
    ``details`` holds per-field messages (as for ``VALIDATION_ERROR``)
    when the rule is field-specific.
    """

    def __init__(self, code, message, *, status=400, details=None):
        self.code = code
        self.message_text = message
        self.details = details
        super().__init__(detail=message)
        self.status_code = status


def error_response(code, message, details=None, status=400):
    """Build a §5.4 envelope response for views that answer directly."""
    body = {"error": {"code": code, "message": message}}
    if details is not None:
        body["error"]["details"] = details
    return Response(body, status=status)


def _details_from_validation_error(exc):
    """Serialisable per-field details from a DRF/Django ValidationError."""
    if isinstance(exc, DjangoValidationError) and not isinstance(exc, ValidationError):
        if hasattr(exc, "error_dict"):
            return exc.message_dict
        return {"non_field_errors": exc.messages}
    return exc.detail


def ticketbox_exception_handler(exc, context):
    """Convert every exception into the §5.4 error envelope."""
    if isinstance(exc, DomainError):
        return error_response(exc.code, exc.message_text, exc.details, exc.status_code)
    if isinstance(exc, (ValidationError, DjangoValidationError)):
        return error_response(
            "VALIDATION_ERROR",
            VALIDATION_FAILED_MESSAGE,
            _details_from_validation_error(exc),
            400,
        )
    if isinstance(exc, (ParseError, UnsupportedMediaType)):
        return error_response(
            "VALIDATION_ERROR", VALIDATION_FAILED_MESSAGE, status=exc.status_code
        )
    if isinstance(exc, (NotAuthenticated, AuthenticationFailed)):
        return error_response("INVALID_TOKEN", INVALID_TOKEN_MESSAGE, status=401)
    if isinstance(exc, PermissionDenied):
        return error_response("FORBIDDEN", FORBIDDEN_MESSAGE, status=403)
    if isinstance(exc, APIException):
        if exc.status_code >= 500:
            return error_response("INTERNAL_ERROR", INTERNAL_ERROR_MESSAGE, status=500)
        code = str(getattr(exc, "default_code", "error")).upper()
        return error_response(code, str(exc.detail), status=exc.status_code)
    if isinstance(exc, Http404):
        return error_response("NOT_FOUND", NOT_FOUND_MESSAGE, status=404)
    if isinstance(exc, Exception):
        # Anything unexpected: generic 500 envelope. Nothing from the
        # exception itself (no traceback, no message) ever leaks.
        return error_response("INTERNAL_ERROR", INTERNAL_ERROR_MESSAGE, status=500)
    return None


def server_error(request, exception=None):
    """Django handler500: unexpected errors outside DRF use the envelope
    too (only fires with DEBUG=False)."""
    return JsonResponse(
        {"error": {"code": "INTERNAL_ERROR", "message": INTERNAL_ERROR_MESSAGE}},
        status=500,
    )


def page_not_found(request, exception=None):
    """Django handler404: unknown routes use the envelope too (§5.4
    ``NOT_FOUND``). A plain JsonResponse: DRF Responses need a view's
    renderer setup and cannot be returned from a URLconf handler."""
    return JsonResponse(
        {"error": {"code": "NOT_FOUND", "message": NOT_FOUND_MESSAGE}},
        status=404,
    )
