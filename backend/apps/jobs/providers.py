import html
import json
import re
from datetime import datetime
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.utils import timezone


class ProviderError(Exception):
    pass


def _get_json(url, timeout=12):
    request = Request(url, headers={
        'Accept': 'application/json',
        'User-Agent': 'CareerPilot-AI/1.0',
    })
    try:
        with urlopen(request, timeout=timeout) as response:
            payload = response.read(2_000_000)
            return json.loads(payload.decode('utf-8'))
    except Exception as exc:
        raise ProviderError('The external job provider could not be reached.') from exc


def parse_datetime(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        if timezone.is_naive(parsed):
            parsed = timezone.make_aware(parsed)
        return parsed
    except (TypeError, ValueError):
        return None


def clean_text(value):
    if value is None:
        return ''
    text = html.unescape(str(value))
    text = re.sub(r'<[^>]+>', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def normalize_employment(value):
    value = str(value or '').lower()
    if 'part' in value:
        return 'part_time'
    if 'intern' in value:
        return 'internship'
    if 'contract' in value:
        return 'contract'
    if 'freelance' in value:
        return 'freelance'
    if 'temp' in value:
        return 'temporary'
    if 'full' in value:
        return 'full_time'
    return 'other'


def normalize_arrangement(location, text='', remote=False):
    combined = f'{location} {text}'.lower()
    if remote or 'remote' in combined:
        return 'remote'
    if 'hybrid' in combined:
        return 'hybrid'
    if combined.strip():
        return 'onsite'
    return 'unknown'


def fetch_remotive(params):
    query = {}
    if params.get('q'):
        query['search'] = params['q']
    url = 'https://remotive.com/api/remote-jobs'
    if query:
        url = f'{url}?{urlencode(query)}'
    payload = _get_json(url)
    jobs = payload.get('jobs', []) if isinstance(payload, dict) else []
    normalized = []
    for item in jobs:
        external_id = str(item.get('id') or item.get('url') or '')
        if not external_id:
            continue
        description = clean_text(item.get('description'))
        location = item.get('candidate_required_location') or ''
        normalized.append({
            'source': 'remotive',
            'external_id': external_id,
            'title': str(item.get('title') or '').strip(),
            'company': str(item.get('company_name') or '').strip(),
            'location': str(location).strip(),
            'employment_type': normalize_employment(item.get('job_type')),
            'work_arrangement': normalize_arrangement(location, description, remote=True),
            'experience_level': '',
            'experience_requirement': '',
            'salary': str(item.get('salary') or '').strip(),
            'description': description,
            'responsibilities': '',
            'required_qualifications': '',
            'preferred_qualifications': '',
            'required_skills': item.get('tags') if isinstance(item.get('tags'), list) else [],
            'external_url': str(item.get('url') or '').strip(),
            'source_url': 'https://remotive.com',
            'publication_date': parse_datetime(item.get('publication_date')),
            'application_deadline': None,
            'raw_source': item,
        })
    return normalized


def fetch_arbeitnow(params):
    query = {}
    if params.get('q'):
        query['search'] = params['q']
    if params.get('page'):
        query['page'] = params['page']
    url = 'https://www.arbeitnow.com/api/job-board-api'
    if query:
        url = f'{url}?{urlencode(query)}'
    payload = _get_json(url)
    jobs = payload.get('data', []) if isinstance(payload, dict) else []
    normalized = []
    for item in jobs:
        external_id = str(item.get('slug') or item.get('url') or '')
        if not external_id:
            continue
        description = clean_text(item.get('description'))
        location = item.get('location') or ''
        normalized.append({
            'source': 'arbeitnow',
            'external_id': external_id,
            'title': str(item.get('title') or '').strip(),
            'company': str(item.get('company_name') or '').strip(),
            'location': str(location).strip(),
            'employment_type': normalize_employment(
                item.get('job_types')[0] if isinstance(item.get('job_types'), list) and item.get('job_types') else ''
            ),
            'work_arrangement': normalize_arrangement(
                location,
                description,
                remote=bool(item.get('remote')),
            ),
            'experience_level': '',
            'experience_requirement': '',
            'salary': '',
            'description': description,
            'responsibilities': '',
            'required_qualifications': '',
            'preferred_qualifications': '',
            'required_skills': item.get('tags') if isinstance(item.get('tags'), list) else [],
            'external_url': str(item.get('url') or '').strip(),
            'source_url': 'https://www.arbeitnow.com',
            'publication_date': parse_datetime(item.get('created_at')),
            'application_deadline': None,
            'raw_source': item,
        })
    return normalized
