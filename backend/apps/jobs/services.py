from django.db import transaction
from django.db.models import Q
from rest_framework.exceptions import ValidationError

from apps.resumes.models import Resume

from .models import (
    DismissedJobRecommendation,
    JobListing,
    JobMatchAnalysis,
    SavedJob,
)
from .matching import calculate_job_match
from .providers import ProviderError, fetch_arbeitnow, fetch_remotive


def validate_external_url(url):
    if not url:
        raise ValidationError({'external_url': 'The job source did not provide an application URL.'})
    if not str(url).startswith(('http://', 'https://')):
        raise ValidationError({'external_url': 'The external application URL is invalid.'})
    return url


@transaction.atomic
def sync_provider_jobs(provider_name, params=None):
    params = params or {}
    providers = {
        'remotive': fetch_remotive,
        'arbeitnow': fetch_arbeitnow,
    }
    fetcher = providers.get(provider_name)
    if fetcher is None:
        raise ValidationError({'provider': 'Unsupported job provider.'})
    try:
        listings = fetcher(params)
    except ProviderError:
        raise

    saved = []
    for listing in listings:
        validate_external_url(listing.get('external_url'))
        external_id = listing['external_id']
        defaults = {
            key: value
            for key, value in listing.items()
            if key not in {'source', 'external_id'}
        }
        job, _ = JobListing.objects.update_or_create(
            source=provider_name,
            external_id=external_id,
            defaults=defaults,
        )
        saved.append(job)
    return saved


def search_jobs(params):
    queryset = JobListing.objects.filter(is_active=True)
    q = params.get('q', '').strip()
    company = params.get('company', '').strip()
    location = params.get('location', '').strip()
    skills = params.get('skills', '').strip()
    employment_type = params.get('employment_type', '').strip()
    work_arrangement = params.get('work_arrangement', '').strip()
    experience_level = params.get('experience_level', '').strip()
    fresher = params.get('fresher') in ('1', 'true', 'True')

    if q:
        queryset = queryset.filter(
            Q(title__icontains=q)
            | Q(company__icontains=q)
            | Q(description__icontains=q)
        )
    if company:
        queryset = queryset.filter(company__icontains=company)
    if location:
        queryset = queryset.filter(location__icontains=location)
    if skills:
        for skill in [item.strip() for item in skills.split(',') if item.strip()][:10]:
            queryset = queryset.filter(
                Q(required_skills__icontains=skill)
                | Q(description__icontains=skill)
                | Q(title__icontains=skill)
            )
    if employment_type:
        queryset = queryset.filter(employment_type=employment_type)
    if work_arrangement:
        queryset = queryset.filter(work_arrangement=work_arrangement)
    if experience_level:
        queryset = queryset.filter(
            Q(experience_level__icontains=experience_level)
            | Q(experience_requirement__icontains=experience_level)
        )
    if fresher:
        queryset = queryset.filter(
            Q(experience_level__icontains='entry')
            | Q(experience_requirement__icontains='entry')
            | Q(experience_requirement__icontains='fresher')
            | Q(experience_level__icontains='junior')
            | Q(experience_requirement='')
        )
    sort = params.get('sort', '-publication_date')
    if sort not in ('-publication_date', 'publication_date', '-created_at', 'title', '-title'):
        sort = '-publication_date'
    return queryset.order_by(sort)


@transaction.atomic
def save_job(user, job, resume_id=None):
    resume = None
    if resume_id:
        resume = Resume.objects.filter(pk=resume_id, user=user).first()
        if resume is None:
            raise ValidationError({'resume_id': 'The selected resume was not found.'})
    saved, _ = SavedJob.objects.get_or_create(
        user=user,
        job=job,
        defaults={'resume': resume},
    )
    return saved


@transaction.atomic
def remove_saved_job(user, job):
    deleted, _ = SavedJob.objects.filter(user=user, job=job).delete()
    return deleted


@transaction.atomic
def analyze_job_match(user, job, resume_id=None):
    resume = None
    if resume_id:
        resume = Resume.objects.filter(pk=resume_id, user=user).first()
        if resume is None:
            raise ValidationError({'resume_id': 'The selected resume was not found.'})
    result = calculate_job_match(user, job, resume)
    return JobMatchAnalysis.objects.create(
        user=user,
        job=job,
        resume=resume,
        result=result,
    )


def recommendation_jobs(user, resume_id=None):
    dismissed = DismissedJobRecommendation.objects.filter(user=user).values('job_id')
    queryset = JobListing.objects.filter(is_active=True).exclude(pk__in=dismissed)
    resume = None
    if resume_id:
        resume = Resume.objects.filter(pk=resume_id, user=user).first()
    ranked = []
    for job in queryset[:200]:
        result = calculate_job_match(user, job, resume)
        ranked.append((result['overall_score'], job, result))
    ranked.sort(key=lambda item: item[0], reverse=True)
    return ranked[:20]
