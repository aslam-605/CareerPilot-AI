import time

from django.conf import settings

from ..models import AIUsageRecord


def configured_provider_and_model():
    if settings.AI_PROVIDER == 'lmstudio':
        return 'lmstudio', settings.AI_LM_STUDIO_MODEL
    if settings.AI_PROVIDER == 'ollama':
        return 'ollama', settings.AI_OLLAMA_MODEL
    if settings.AI_PROVIDER in {'cloud', 'openai_compatible'}:
        return 'cloud', settings.AI_CLOUD_MODEL
    return 'unconfigured', ''


def record_ai_usage(
    *,
    user,
    resume,
    feature,
    started_at,
    provider_result=None,
    error=None,
):
    if provider_result is None and error:
        provider_result = error.provider_result
    default_provider, default_model = configured_provider_and_model()
    AIUsageRecord.objects.create(
        user=user,
        resume=resume,
        feature=feature,
        provider=(
            provider_result.provider
            if provider_result and provider_result.provider
            else default_provider
        ),
        model=provider_result.model if provider_result else default_model,
        status=AIUsageRecord.Status.FAILED if error else AIUsageRecord.Status.SUCCEEDED,
        input_tokens=provider_result.input_tokens if provider_result else None,
        output_tokens=provider_result.output_tokens if provider_result else None,
        duration_ms=max(0, int((time.monotonic() - started_at) * 1000)),
        error_code=error.code if error else '',
    )
