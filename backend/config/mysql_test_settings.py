import os
import re
import sys
from copy import deepcopy

from django.core.exceptions import ImproperlyConfigured

from .settings import *  # noqa: F403


if 'test' not in sys.argv:
    raise ImproperlyConfigured(
        'Use config.mysql_test_settings only with the Django test command.'
    )

DATABASES = deepcopy(DATABASES)  # noqa: F405
default_database = DATABASES['default']
main_database_name = default_database['NAME']
main_database_user = default_database['USER']

test_database_name = os.environ.get(
    'MYSQL_TEST_DATABASE',
    'careerpilot_ai_test',
).strip()
test_database_user = os.environ.get('MYSQL_TEST_USER', '').strip()
test_database_password = os.environ.get('MYSQL_TEST_PASSWORD', '')

if not re.fullmatch(r'[A-Za-z0-9_]{1,64}', test_database_name):
    raise ImproperlyConfigured(
        'MYSQL_TEST_DATABASE must be a valid MySQL database identifier.'
    )
if test_database_name.casefold() == main_database_name.casefold():
    raise ImproperlyConfigured(
        'MYSQL_TEST_DATABASE must be separate from MYSQL_DATABASE.'
    )
if not test_database_user:
    raise ImproperlyConfigured('MYSQL_TEST_USER must be configured.')
if test_database_user.casefold() == main_database_user.casefold():
    raise ImproperlyConfigured(
        'MYSQL_TEST_USER must be different from MYSQL_USER.'
    )
if not test_database_password.strip():
    raise ImproperlyConfigured('MYSQL_TEST_PASSWORD must be configured.')

default_database['USER'] = test_database_user
default_database['PASSWORD'] = test_database_password
default_database['TEST'] = {
    **default_database.get('TEST', {}),
    'NAME': test_database_name,
    'CHARSET': 'utf8mb4',
    'COLLATION': 'utf8mb4_0900_ai_ci',
}
