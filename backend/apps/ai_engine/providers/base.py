import json
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Protocol
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.conf import settings


class _GenerationGate:
    def __init__(self):
        self._condition = threading.Condition()
        self._active = 0

    @contextmanager
    def slot(self, limit, wait_seconds):
        if not isinstance(limit, int) or isinstance(limit, bool) or limit < 1:
            raise AIProviderConfigurationError(
                'AI_MAX_CONCURRENT_GENERATIONS must be a positive integer.'
            )
        if not isinstance(wait_seconds, (int, float)) or wait_seconds < 0:
            raise AIProviderConfigurationError(
                'AI_GENERATION_QUEUE_TIMEOUT_SECONDS must be non-negative.'
            )

        deadline = time.monotonic() + wait_seconds
        with self._condition:
            while self._active >= limit:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise AIProviderBusy()
                self._condition.wait(remaining)
            self._active += 1

        try:
            yield
        finally:
            with self._condition:
                self._active -= 1
                self._condition.notify_all()


_GENERATION_GATE = _GenerationGate()


@dataclass(frozen=True)
class ProviderResult:
    text: str
    model: str
    provider: str = ''
    input_tokens: int | None = None
    output_tokens: int | None = None


@dataclass(frozen=True)
class ProviderHealth:
    configured: bool
    reachable: bool | None
    model_available: bool | None
    provider: str
    model: str


class AIProviderError(Exception):
    code = 'provider_error'
    public_message = 'AI assistance could not be completed. Please try again.'
    http_status = 503

    def __init__(self, *args, provider_result=None):
        super().__init__(*args)
        self.provider_result = provider_result


class AIProviderConfigurationError(AIProviderError):
    code = 'provider_not_configured'
    public_message = (
        'AI assistance is not configured. Check the server-side provider settings.'
    )


class AIProviderUnavailable(AIProviderError):
    code = 'provider_unavailable'
    public_message = (
        'The configured AI provider could not be reached. Check its availability '
        'and try again.'
    )


class AIProviderBusy(AIProviderError):
    code = 'provider_busy'
    public_message = (
        'AI assistance is currently busy. Please try again shortly.'
    )
    http_status = 503


class AIModelUnavailable(AIProviderError):
    code = 'model_unavailable'
    public_message = (
        'The configured AI model is unavailable. Check the model name and provider setup.'
    )
    http_status = 503


class AIContextTooLarge(AIProviderError):
    code = 'context_too_large'
    public_message = (
        'The selected resume contains too much text for this AI request. Shorten it and try again.'
    )
    http_status = 413


class AIProviderRequestError(AIProviderError):
    code = 'provider_request_failed'
    public_message = (
        'The configured AI provider rejected the request. Check its server-side '
        'configuration.'
    )
    http_status = 502


class AIProviderInvalidResponse(AIProviderError):
    code = 'provider_invalid_response'
    public_message = (
        'The AI provider returned an unsupported response. Please try again.'
    )
    http_status = 502


class ChatProvider(Protocol):
    provider_name: str
    model: str

    def generate(self, messages: list[dict[str, str]]) -> ProviderResult:
        ...

    def health_check(self) -> ProviderHealth:
        ...


def post_json(
    endpoint,
    payload,
    headers,
    timeout,
    max_bytes=1_048_576,
    identify_missing_model=False,
):
    request = Request(
        endpoint,
        data=json.dumps(payload).encode('utf-8'),
        headers={**headers, 'Content-Type': 'application/json'},
        method='POST',
    )

    with _GENERATION_GATE.slot(
        getattr(settings, 'AI_MAX_CONCURRENT_GENERATIONS', 1),
        getattr(settings, 'AI_GENERATION_QUEUE_TIMEOUT_SECONDS', 120),
    ):
        try:
            with urlopen(request, timeout=timeout) as response:
                response_body = response.read(max_bytes + 1)
        except HTTPError as exc:
            if exc.code == 404 and identify_missing_model:
                try:
                    error_data = json.loads(exc.read(max_bytes + 1).decode('utf-8'))
                except (OSError, UnicodeDecodeError, json.JSONDecodeError):
                    error_data = {}
                error_message = error_data.get('error', '')
                if (
                    isinstance(error_message, str)
                    and 'model' in error_message.lower()
                    and 'not found' in error_message.lower()
                ):
                    raise AIModelUnavailable() from None
            if exc.code >= 500:
                raise AIProviderUnavailable() from None
            raise AIProviderRequestError() from None
        except (TimeoutError, URLError, OSError):
            raise AIProviderUnavailable() from None

    if len(response_body) > max_bytes:
        raise AIProviderInvalidResponse()

    try:
        response_data = json.loads(response_body.decode('utf-8'))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise AIProviderInvalidResponse() from None

    if not isinstance(response_data, dict):
        raise AIProviderInvalidResponse()
    return response_data
