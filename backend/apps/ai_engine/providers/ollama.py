import json
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from .base import (
    AIProviderConfigurationError,
    AIProviderInvalidResponse,
    AIProviderRequestError,
    AIProviderUnavailable,
    AIModelUnavailable,
    ProviderHealth,
    ProviderResult,
    post_json,
)


class OllamaChatProvider:
    provider_name = 'ollama'

    def __init__(self, base_url, model, timeout, num_ctx=1024, num_predict=150):
        parsed_endpoint = urlparse(base_url)
        if (
            parsed_endpoint.scheme not in {'http', 'https'}
            or not parsed_endpoint.netloc
        ):
            raise AIProviderConfigurationError(
                'OLLAMA_BASE_URL must be an absolute HTTP or HTTPS URL.'
            )
        if not model:
            raise AIProviderConfigurationError('OLLAMA_MODEL is required.')
        self.base_url = base_url.rstrip('/')
        self.endpoint = (
            self.base_url
            if self.base_url.endswith('/api/chat')
            else f'{self.base_url}/api/chat'
        )
        self.model = model
        self.timeout = timeout
        self.num_ctx = num_ctx
        self.num_predict = num_predict

    def generate(self, messages):
        response = post_json(
            self.endpoint,
            {
                'model': self.model,
                'messages': messages,
                'stream': False,
                'format': 'json',
                'options': {
                    'num_ctx': self.num_ctx,
                    'num_predict': self.num_predict,
                },
            },
            {},
            self.timeout,
            identify_missing_model=True,
        )
        if response.get('error'):
            if 'not found' in str(response['error']).lower():
                raise AIModelUnavailable()
            raise AIProviderUnavailable()
        message = response.get('message')
        content = message.get('content') if isinstance(message, dict) else None
        if not isinstance(content, str):
            raise AIProviderInvalidResponse()
        prompt_eval_count = response.get('prompt_eval_count')
        eval_count = response.get('eval_count')
        return ProviderResult(
            text=content,
            model=self.model,
            provider=self.provider_name,
            input_tokens=(
                prompt_eval_count
                if isinstance(prompt_eval_count, int) and prompt_eval_count >= 0
                else None
            ),
            output_tokens=(
                eval_count if isinstance(eval_count, int) and eval_count >= 0 else None
            ),
        )

    def health_check(self):
        if self.base_url.endswith('/api/chat'):
            tags_endpoint = self.base_url.rsplit('/api/chat', 1)[0] + '/api/tags'
        else:
            tags_endpoint = f'{self.base_url}/api/tags'
        request = Request(tags_endpoint, method='GET')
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
            models = json.loads(body.decode('utf-8')).get('models')
        except (UnicodeDecodeError, json.JSONDecodeError, AttributeError):
            raise AIProviderInvalidResponse() from None
        if not isinstance(models, list):
            raise AIProviderInvalidResponse()
        model_available = any(
            isinstance(item, dict)
            and isinstance(item.get('name'), str)
            and item['name'] == self.model
            for item in models
        )
        return ProviderHealth(
            configured=True,
            reachable=True,
            model_available=model_available,
            provider=self.provider_name,
            model=self.model,
        )
