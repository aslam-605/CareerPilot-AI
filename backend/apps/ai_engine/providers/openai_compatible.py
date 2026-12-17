from urllib.parse import urlparse

from .base import (
    AIProviderConfigurationError,
    AIProviderInvalidResponse,
    ProviderHealth,
    ProviderResult,
    post_json,
)


class OpenAICompatibleChatProvider:
    provider_name = 'cloud'

    def __init__(self, endpoint, model, api_key, timeout):
        parsed_endpoint = urlparse(endpoint)
        if parsed_endpoint.scheme != 'https' or not parsed_endpoint.netloc:
            raise AIProviderConfigurationError(
                'AI_OPENAI_CHAT_COMPLETIONS_URL must use HTTPS.'
            )
        if not model:
            raise AIProviderConfigurationError('AI_OPENAI_MODEL is required.')
        if not api_key.strip():
            raise AIProviderConfigurationError('AI_OPENAI_API_KEY is required.')
        self.endpoint = (
            endpoint
            if endpoint.endswith('/chat/completions')
            else f'{endpoint.rstrip("/")}/chat/completions'
        )
        self.model = model
        self.api_key = api_key.strip()
        self.timeout = timeout

    def generate(self, messages):
        response = post_json(
            self.endpoint,
            {
                'model': self.model,
                'messages': messages,
                'response_format': {'type': 'json_object'},
                'temperature': 0.2,
                'max_tokens': 4096,
            },
            {'Authorization': f'Bearer {self.api_key}'},
            self.timeout,
        )
        try:
            choice = response['choices'][0]
            content = choice['message']['content']
        except (KeyError, IndexError, TypeError):
            raise AIProviderInvalidResponse() from None
        if not isinstance(content, str):
            raise AIProviderInvalidResponse()
        usage = response.get('usage', {})
        if not isinstance(usage, dict):
            usage = {}
        input_tokens = usage.get('prompt_tokens', usage.get('input_tokens'))
        output_tokens = usage.get('completion_tokens', usage.get('output_tokens'))
        return ProviderResult(
            text=content,
            model=self.model,
            provider=self.provider_name,
            input_tokens=(
                input_tokens
                if isinstance(input_tokens, int) and input_tokens >= 0
                else None
            ),
            output_tokens=(
                output_tokens
                if isinstance(output_tokens, int) and output_tokens >= 0
                else None
            ),
        )

    def health_check(self):
        return ProviderHealth(
            configured=True,
            reachable=None,
            model_available=None,
            provider=self.provider_name,
            model=self.model,
        )
