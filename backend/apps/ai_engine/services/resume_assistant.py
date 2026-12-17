from ..providers import get_chat_provider
from .resume_ai_service import create_resume_suggestion as _create_resume_suggestion


def create_resume_suggestion(user, resume, request_data, provider=None):
    return _create_resume_suggestion(
        user,
        resume,
        request_data,
        provider=provider or get_chat_provider(),
    )
