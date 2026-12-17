import os
from urllib.parse import urlparse

from django.core.exceptions import ImproperlyConfigured


_REQUIRED_ENVIRONMENT_VARIABLES = (
    'DJANGO_SECRET_KEY',
    'DJANGO_ALLOWED_HOSTS',
    'CORS_ALLOWED_ORIGINS',
    'CSRF_TRUSTED_ORIGINS',
    'MYSQL_DATABASE',
    'MYSQL_USER',
    'MYSQL_PASSWORD',
    'MYSQL_HOST',
    'MYSQL_PORT',
)
_missing_variables = [
    name for name in _REQUIRED_ENVIRONMENT_VARIABLES
    if not os.environ.get(name, '').strip()
]
if _missing_variables:
    raise ImproperlyConfigured(
        'Production settings require environment variables: '
        + ', '.join(_missing_variables)
    )

from .settings import *  # noqa: E402,F403


def _csv_environment(name):
    values = [
        value.strip()
        for value in os.environ[name].split(',')
        if value.strip()
    ]
    if not values:
        raise ImproperlyConfigured(f'{name} must contain at least one value.')
    return values


def _integer_environment(name, default, minimum):
    try:
        value = int(os.environ.get(name, str(default)))
    except ValueError as exc:
        raise ImproperlyConfigured(f'{name} must be an integer.') from exc
    if value < minimum:
        raise ImproperlyConfigured(f'{name} must be at least {minimum}.')
    return value


SECRET_KEY = os.environ['DJANGO_SECRET_KEY']
DEBUG = False
ALLOWED_HOSTS = _csv_environment('DJANGO_ALLOWED_HOSTS')
if '*' in ALLOWED_HOSTS or any('/' in host for host in ALLOWED_HOSTS):
    raise ImproperlyConfigured(
        'DJANGO_ALLOWED_HOSTS must contain hostnames only; wildcards are not allowed.'
    )

CORS_ALLOWED_ORIGINS = _csv_environment('CORS_ALLOWED_ORIGINS')
CSRF_TRUSTED_ORIGINS = _csv_environment('CSRF_TRUSTED_ORIGINS')
for setting_name, origins in (
    ('CORS_ALLOWED_ORIGINS', CORS_ALLOWED_ORIGINS),
    ('CSRF_TRUSTED_ORIGINS', CSRF_TRUSTED_ORIGINS),
):
    for origin in origins:
        try:
            parsed_origin = urlparse(origin)
            port = parsed_origin.port
        except ValueError as exc:
            raise ImproperlyConfigured(
                f'{setting_name} contains an invalid origin.'
            ) from exc
        if (
            parsed_origin.scheme != 'https'
            or not parsed_origin.hostname
            or parsed_origin.path
            or parsed_origin.query
            or parsed_origin.fragment
            or parsed_origin.username
            or parsed_origin.password
            or (port is not None and not 1 <= port <= 65535)
            or '*' in origin
        ):
            raise ImproperlyConfigured(
                f'{setting_name} must contain exact HTTPS origins without paths or wildcards.'
            )

SECURE_SSL_REDIRECT = True
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
SESSION_COOKIE_SECURE = True
SESSION_COOKIE_SAMESITE = 'Lax'
CSRF_COOKIE_SECURE = True
CSRF_COOKIE_SAMESITE = 'Lax'
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'
SECURE_HSTS_SECONDS = _integer_environment('SECURE_HSTS_SECONDS', 0, 0)
SECURE_HSTS_INCLUDE_SUBDOMAINS = False
SECURE_HSTS_PRELOAD = False

MYSQL_OPTIONS = {
    'charset': 'utf8mb4',
    'connect_timeout': _integer_environment('MYSQL_CONNECT_TIMEOUT', 10, 1),
}
MYSQL_SSL_CA = os.environ.get('MYSQL_SSL_CA', '').strip()
if MYSQL_SSL_CA:
    MYSQL_OPTIONS['ssl'] = {'ca': MYSQL_SSL_CA}
if os.environ['MYSQL_HOST'].strip().lower() in {'localhost', '127.0.0.1', '::1'}:
    raise ImproperlyConfigured(
        'MYSQL_HOST must identify the separate managed production database, not localhost.'
    )

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.mysql',
        'NAME': os.environ['MYSQL_DATABASE'],
        'USER': os.environ['MYSQL_USER'],
        'PASSWORD': os.environ['MYSQL_PASSWORD'],
        'HOST': os.environ['MYSQL_HOST'],
        'PORT': os.environ['MYSQL_PORT'],
        'CONN_MAX_AGE': _integer_environment('MYSQL_CONN_MAX_AGE', 60, 0),
        'CONN_HEALTH_CHECKS': True,
        'OPTIONS': MYSQL_OPTIONS,
    },
}

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STORAGES = {
    'default': {
        'BACKEND': 'django.core.files.storage.FileSystemStorage',
    },
    'staticfiles': {
        'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage',
    },
}
MIDDLEWARE.insert(1, 'whitenoise.middleware.WhiteNoiseMiddleware')

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'console': {
            'format': '{levelname} {name} {message}',
            'style': '{',
        },
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'console',
        },
    },
    'root': {
        'handlers': ['console'],
        'level': os.environ.get('DJANGO_LOG_LEVEL', 'INFO').upper(),
    },
    'loggers': {
        'django': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
        'django.request': {
            'handlers': ['console'],
            'level': 'ERROR',
            'propagate': False,
        },
    },
}

# Use deterministic sample responses without enabling local or cloud providers.
AI_DEMO_MODE = True
AI_PROVIDER = 'disabled'
AI_LOCAL_ONLY = True
AI_CLOUD_ENABLED = False
AI_LM_STUDIO_BASE_URL = ''
AI_OLLAMA_BASE_URL = ''
AI_CLOUD_BASE_URL = ''
AI_CLOUD_MODEL = ''
AI_CLOUD_API_KEY = ''
