from django.conf import settings
from urllib.parse import urlparse

from .base import (
    AIProviderBusy,
    AIProviderConfigurationError,
    AIProviderError,
    AIProviderInvalidResponse,
    AIModelUnavailable,
    AIProviderRequestError,
    AIProviderUnavailable,
)
from .ollama import OllamaChatProvider
from .lmstudio import LMStudioChatProvider
from .openai_compatible import OpenAICompatibleChatProvider
from .demo import DemoChatProvider


def get_chat_provider():
    if settings.AI_DEMO_MODE:
        return DemoChatProvider()

    provider = settings.AI_PROVIDER

    if settings.AI_LOCAL_ONLY and provider in {'cloud', 'openai_compatible', 'gemini'}:
        raise AIProviderConfigurationError(
            'Cloud AI is disabled while local-only mode is enabled.'
        )

    if provider == 'lmstudio':
        timeout = settings.AI_LM_STUDIO_TIMEOUT_SECONDS
        if not 1 <= timeout <= 120:
            raise AIProviderConfigurationError(
                'LM_STUDIO_TIMEOUT must be between 1 and 120 seconds.'
            )
        max_tokens = settings.AI_LM_STUDIO_MAX_TOKENS
        if not 1 <= max_tokens <= 4096:
            raise AIProviderConfigurationError(
                'LM_STUDIO_MAX_TOKENS must be between 1 and 4096.'
            )
        return LMStudioChatProvider(
            base_url=settings.AI_LM_STUDIO_BASE_URL,
            model=settings.AI_LM_STUDIO_MODEL,
            timeout=timeout,
            max_tokens=max_tokens,
        )

    if provider == 'ollama':
        if settings.AI_LOCAL_ONLY:
            parsed = urlparse(settings.AI_OLLAMA_BASE_URL)
            if parsed.hostname not in {'localhost', '127.0.0.1', '::1'}:
                raise AIProviderConfigurationError(
                    'Local-only mode requires an Ollama endpoint on localhost.'
                )
        timeout = settings.AI_OLLAMA_TIMEOUT_SECONDS
        if not 1 <= timeout <= 120:
            raise AIProviderConfigurationError(
                'OLLAMA_TIMEOUT must be between 1 and 120 seconds.'
            )
        return OllamaChatProvider(
            base_url=settings.AI_OLLAMA_BASE_URL,
            model=settings.AI_OLLAMA_MODEL,
            timeout=timeout,
            num_ctx=settings.AI_OLLAMA_NUM_CTX,
            num_predict=settings.AI_OLLAMA_NUM_PREDICT,
        )

    if provider in {'cloud', 'openai_compatible'}:
        if not settings.AI_CLOUD_ENABLED:
            raise AIProviderConfigurationError(
                'Cloud AI is disabled. Enable AI_CLOUD_ENABLED explicitly.'
            )
        timeout = settings.AI_CLOUD_TIMEOUT_SECONDS
        if not 1 <= timeout <= 120:
            raise AIProviderConfigurationError(
                'AI_CLOUD_TIMEOUT_SECONDS must be between 1 and 120 seconds.'
            )
        return OpenAICompatibleChatProvider(
            endpoint=settings.AI_CLOUD_BASE_URL,
            model=settings.AI_CLOUD_MODEL,
            api_key=settings.AI_CLOUD_API_KEY,
            timeout=timeout,
        )

    raise AIProviderConfigurationError(
        'AI_PROVIDER must be lmstudio, ollama or openai_compatible.'
    )


__all__ = [
    'AIProviderBusy',
    'AIProviderConfigurationError',
    'AIProviderError',
    'AIProviderInvalidResponse',
    'AIModelUnavailable',
    'AIProviderRequestError',
    'AIProviderUnavailable',
    'get_chat_provider',
    'LMStudioChatProvider',
]
