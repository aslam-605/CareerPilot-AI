import json
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from .base import (
    AIProviderConfigurationError,
    AIProviderInvalidResponse,
    AIProviderRequestError,
    AIProviderUnavailable,
    ProviderHealth,
    ProviderResult,
    post_json,
)


class LMStudioChatProvider:
    provider_name = 'lmstudio'

    def __init__(self, base_url, model, timeout, max_tokens=4096):
        parsed_endpoint = urlparse(base_url)
        if parsed_endpoint.scheme not in {'http', 'https'} or not parsed_endpoint.netloc:
            raise AIProviderConfigurationError(
                'LM_STUDIO_BASE_URL must be an absolute HTTP or HTTPS URL.'
            )
        if parsed_endpoint.hostname not in {'localhost', '127.0.0.1', '::1'}:
            raise AIProviderConfigurationError(
                'Local-only mode requires an LM Studio URL on localhost.'
            )
        if not model:
            raise AIProviderConfigurationError('LM_STUDIO_MODEL is required.')
        self.base_url = base_url.rstrip('/')
        self.model = model
        self.timeout = timeout
        self.max_tokens = max_tokens
        self.models_endpoint = (
            self.base_url
            if self.base_url.endswith('/models')
            else f'{self.base_url}/models'
        )
        self.endpoint = (
            self.base_url
            if self.base_url.endswith('/chat/completions')
            else f'{self.base_url}/chat/completions'
        )

    def generate(self, messages):
        response = post_json(
            self.endpoint,
            {
                'model': self.model,
                'messages': messages,
                'response_format': {
                    'type': 'json_schema',
                    'json_schema': {
                        'name': 'response',
                        'strict': False,
                        'schema': {
                            'type': 'object',
                            'additionalProperties': True,
                        },
                    },
                },
                'temperature': 0.2,
                'max_tokens': self.max_tokens,
            },
            {},
            self.timeout,
        )
        try:
            content = response['choices'][0]['message']['content']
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
            input_tokens=(input_tokens if isinstance(input_tokens, int) else None),
            output_tokens=(output_tokens if isinstance(output_tokens, int) else None),
        )

    def health_check(self):
        request = Request(self.models_endpoint, method='GET')
        try:
            with urlopen(request, timeout=min(self.timeout, 5)) as response:
                body = response.read(1_048_577)
        except HTTPError as exc:
            if exc.code >= 500:
                raise AIProviderUnavailable() from None
            raise AIProviderRequestError() from None
        except (TimeoutError, URLError, OSError):
            raise AIProviderUnavailable() from None
        if len(body) > 1_048_576:
            raise AIProviderInvalidResponse()
        try:
            payload = json.loads(body.decode('utf-8'))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise AIProviderInvalidResponse() from None
        models = payload.get('data') if isinstance(payload, dict) else None
        if not isinstance(models, list):
            raise AIProviderInvalidResponse()
        model_available = any(
            isinstance(item, dict)
            and isinstance(item.get('id'), str)
            and (
                item['id'] == self.model
                or item['id'].lower().startswith(self.model.lower())
            )
            for item in models
        )
        return ProviderHealth(
            configured=True,
            reachable=True,
            model_available=model_available,
            provider=self.provider_name,
            model=self.model,
        )
