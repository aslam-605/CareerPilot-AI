import hashlib
import secrets
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.jobs.models import JobListing, SavedJob
from apps.personalization.services import get_profile_context
from apps.profiles.models import UserProfile, UserSkill
from apps.resumes.models import Resume

from .models import (
    Application,
    ApplicationActivity,
    ApplicationStatus,
    ExtensionSession,
)


def create_application(user, data):
    job = data.get('job')
    if job is not None:
        existing = Application.objects.filter(
            user=user,
            job=job,
        ).exclude(status=ApplicationStatus.WITHDRAWN).first()
        if existing is not None:
            return existing, False

    application = Application.objects.create(user=user, **data)
    ApplicationActivity.objects.create(
        application=application,
        event_type='created',
    )
    return application, True


@transaction.atomic
def update_application_status(application, status, confirm_submission=False, user=None):
    if status == ApplicationStatus.APPLIED:
        if not confirm_submission:
            raise ValidationError({
                'confirm_submission': (
                    'Explicit confirmation is required before marking an application as applied.'
                )
            })
        application.submission_confirmed = True
        application.submission_confirmed_at = timezone.now()
    application.status = status
    application.save(update_fields=(
        'status',
        'submission_confirmed',
        'submission_confirmed_at',
        'updated_at',
    ))
    ApplicationActivity.objects.create(
        application=application,
        event_type='status_changed',
        details={'status': status},
    )
    return application


def create_extension_session(user):
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode('utf-8')).hexdigest()
    session = ExtensionSession.objects.create(
        user=user,
        token_hash=token_hash,
        expires_at=timezone.now() + timedelta(hours=8),
    )
    return session, token


def get_extension_session(token):
    if not token:
        return None
    token_hash = hashlib.sha256(token.encode('utf-8')).hexdigest()
    now = timezone.now()
    session = ExtensionSession.objects.select_related('user').filter(
        token_hash=token_hash,
        revoked_at__isnull=True,
        expires_at__gt=now,
    ).first()
    if session is not None:
        session.last_used_at = now
        session.save(update_fields=('last_used_at',))
    return session


def extension_profile_payload(user):
    profile = UserProfile.objects.filter(user=user).first()
    context = get_profile_context(user).context
    skills = [
        record.skill.name
        for record in UserSkill.objects.filter(user=user).select_related('skill')
    ]
    resumes = Resume.objects.filter(user=user).values(
        'id',
        'title',
        'professional_title',
    )
    return {
        'profile': {
            'full_name': profile.full_name if profile else '',
            'phone': profile.phone_number if profile else '',
            'current_location': profile.current_location if profile else '',
            'headline': profile.headline if profile else '',
            'professional_summary': profile.professional_summary if profile else '',
            'linkedin_url': profile.linkedin_url if profile else '',
            'github_url': profile.github_url if profile else '',
            'portfolio_url': profile.portfolio_url if profile else '',
            'email': user.email,
            'skills': skills,
        },
        'approved_context_version': context.get('metadata', {}).get('context_version'),
        'resumes': list(resumes),
    }
