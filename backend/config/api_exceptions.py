from apps.ai_engine.providers.base import AIProviderError
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    if isinstance(exc, AIProviderError):
        return Response(
            {
                'success': False,
                'message': exc.public_message,
                'error': {'code': exc.code},
            },
            status=exc.http_status,
        )

    response = exception_handler(exc, context)
    if response is None:
        return None

    if isinstance(exc, ValidationError):
        response.data = {
            'success': False,
            'message': 'Request validation failed.',
            'error': {
                'code': 'validation_error',
                'details': response.data,
            },
        }
        return response

    detail = response.data.get('detail') if isinstance(response.data, dict) else None
    response.data = {
        'success': False,
        'message': str(detail) if detail is not None else 'The request could not be processed.',
        'error': {
            'code': str(getattr(detail, 'code', 'request_error')),
        },
    }
    return response
