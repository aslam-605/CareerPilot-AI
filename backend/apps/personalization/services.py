import hashlib
import json
from datetime import date, datetime
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.profiles.models import (
    CareerGoal,
    CareerPreference,
    Certification,
    Education,
    Experience,
    Project,
    UserProfile,
    UserSkill,
)
from apps.profiles.serializers import (
    CareerGoalSerializer,
    CareerPreferenceSerializer,
    CertificationSerializer,
    EducationSerializer,
    ExperienceSerializer,
    ProjectSerializer,
    UserProfileSerializer,
    UserSkillSerializer,
)
from apps.profiles.services import sync_onboarding_status

from .models import (
    AIProfileContext,
    ChangeSource,
    ConfirmationStatus,
    EmbeddingIndexMetadata,
    ProfileChangeHistory,
    ProfileSection,
)


SECTION_CONFIG = {
    ProfileSection.PERSONAL_INFORMATION: (UserProfile, UserProfileSerializer, True),
    ProfileSection.PROFESSIONAL_SUMMARY: (UserProfile, UserProfileSerializer, True),
    ProfileSection.EDUCATION: (Education, EducationSerializer, False),
    ProfileSection.EXPERIENCE: (Experience, ExperienceSerializer, False),
    ProfileSection.SKILLS: (UserSkill, UserSkillSerializer, False),
    ProfileSection.PROJECTS: (Project, ProjectSerializer, False),
    ProfileSection.CERTIFICATIONS: (Certification, CertificationSerializer, False),
    ProfileSection.CAREER_PREFERENCES: (
        CareerPreference,
        CareerPreferenceSerializer,
        True,
    ),
    ProfileSection.CAREER_GOALS: (CareerGoal, CareerGoalSerializer, True),
}

PROFILE_SECTION_FIELDS = {
    ProfileSection.PERSONAL_INFORMATION: {
        'full_name',
        'phone_number',
        'date_of_birth',
        'current_location',
        'preferred_locations',
        'profile_photo',
        'linkedin_url',
        'github_url',
        'portfolio_url',
        'is_fresher',
        'no_certifications_yet',
    },
    ProfileSection.PROFESSIONAL_SUMMARY: {'headline', 'professional_summary'},
}

CONTEXT_RELEVANT_FIELDS = {
    ProfileSection.PERSONAL_INFORMATION: {
        'full_name',
        'current_location',
        'preferred_locations',
        'is_fresher',
        'no_certifications_yet',
    },
    ProfileSection.PROFESSIONAL_SUMMARY: {'headline', 'professional_summary'},
}

MODEL_SECTIONS = {
    Education: ProfileSection.EDUCATION,
    Experience: ProfileSection.EXPERIENCE,
    UserSkill: ProfileSection.SKILLS,
    Project: ProfileSection.PROJECTS,
    Certification: ProfileSection.CERTIFICATIONS,
    CareerPreference: ProfileSection.CAREER_PREFERENCES,
    CareerGoal: ProfileSection.CAREER_GOALS,
}

IGNORED_HISTORY_FIELDS = {
    'id',
    'user',
    'created_at',
    'updated_at',
    'onboarding_completed',
}


def _json_value(value):
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, 'f')
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    raise ValidationError('The profile value cannot be stored in change history.')


def _is_empty(value):
    return value is None or value == '' or value == [] or value == {}


def _non_empty_fields(fields):
    return {
        key: _json_value(value)
        for key, value in fields.items()
        if not _is_empty(value)
    }


def _section_and_field(model, field_name):
    if model is UserProfile:
        for section, fields in PROFILE_SECTION_FIELDS.items():
            if field_name in fields:
                return section
        return None
    return MODEL_SECTIONS.get(model)


def _is_context_relevant(section, field_name):
    specific_fields = CONTEXT_RELEVANT_FIELDS.get(section)
    if specific_fields is not None:
        return field_name in specific_fields
    return section in {
        ProfileSection.EDUCATION,
        ProfileSection.EXPERIENCE,
        ProfileSection.SKILLS,
        ProfileSection.PROJECTS,
        ProfileSection.CERTIFICATIONS,
        ProfileSection.CAREER_PREFERENCES,
        ProfileSection.CAREER_GOALS,
    }


def record_model_changes(
    user,
    instance,
    previous_values,
    new_values,
    source=ChangeSource.MANUAL_EDIT,
):
    model = type(instance)
    if model is UserProfile:
        changed_sections = {}
        for field_name in set(previous_values) | set(new_values):
            section = _section_and_field(model, field_name)
            if section:
                changed_sections[field_name] = section
    else:
        section = MODEL_SECTIONS.get(model)
        if section is None:
            return False
        changed_sections = {
            field_name: section
            for field_name in set(previous_values) | set(new_values)
        }

    history_records = []
    context_changed = False
    for field_name, section in changed_sections.items():
        if field_name in IGNORED_HISTORY_FIELDS:
            continue
        previous_value = previous_values.get(field_name)
        new_value = new_values.get(field_name)
        if previous_value == new_value:
            continue
        history_records.append(
            ProfileChangeHistory(
                user=user,
                section=section,
                related_record_id=instance.pk,
                field_name=field_name,
                previous_value=_json_value(previous_value),
                new_value=_json_value(new_value),
                source=source,
                confirmation_status=ConfirmationStatus.CONFIRMED,
                confirmed_at=timezone.now(),
            )
        )
        context_changed = context_changed or _is_context_relevant(section, field_name)

    if history_records:
        ProfileChangeHistory.objects.bulk_create(history_records)
    return context_changed


def record_profile_suggestion(
    user,
    section,
    field_name,
    previous_value,
    suggested_value,
    source=ChangeSource.RESUME_IMPORT,
    related_record_id=None,
):
    if source not in {ChangeSource.RESUME_IMPORT, ChangeSource.AI_SUGGESTION}:
        raise ValidationError({'source': 'Suggestions must come from an import or AI.'})

    config = SECTION_CONFIG.get(section)
    if config is None:
        raise ValidationError({'section': 'This profile section is not supported.'})

    model, serializer_class, is_singleton = config
    allowed_fields = PROFILE_SECTION_FIELDS.get(section)
    if allowed_fields is None:
        allowed_fields = set(serializer_class().fields) - {'id', 'user'}
    if field_name not in allowed_fields:
        raise ValidationError({'field_name': 'This profile field is not supported.'})

    if related_record_id is not None:
        if is_singleton:
            exists = model.objects.filter(user=user, pk=related_record_id).exists()
        else:
            exists = model.objects.filter(user=user, pk=related_record_id).exists()
        if not exists:
            raise NotFound('The profile record was not found.')

    return ProfileChangeHistory.objects.create(
        user=user,
        section=section,
        related_record_id=related_record_id,
        field_name=field_name,
        previous_value=_json_value(previous_value),
        new_value=_json_value(suggested_value),
        source=source,
        confirmation_status=ConfirmationStatus.PENDING,
    )


def _suggestion_target(user, suggestion, model, is_singleton):
    if is_singleton:
        if suggestion.related_record_id is None:
            instance, _ = model.objects.get_or_create(user=user)
            return instance
        instance = model.objects.filter(
            user=user,
            pk=suggestion.related_record_id,
        ).first()
    else:
        instance = model.objects.filter(
            user=user,
            pk=suggestion.related_record_id,
        ).first()

    if instance is None:
        raise NotFound('The profile record was not found.')
    return instance


@transaction.atomic
def resolve_profile_suggestion(user, suggestion_id, accept, request=None):
    suggestion = (
        ProfileChangeHistory.objects.select_for_update()
        .filter(
            user=user,
            pk=suggestion_id,
            confirmation_status=ConfirmationStatus.PENDING,
        )
        .first()
    )
    if suggestion is None:
        raise NotFound('The pending profile suggestion was not found.')

    if not accept:
        suggestion.confirmation_status = ConfirmationStatus.REJECTED
        suggestion.save(update_fields=('confirmation_status',))
        return suggestion

    model, serializer_class, is_singleton = SECTION_CONFIG[suggestion.section]
    instance = _suggestion_target(user, suggestion, model, is_singleton)
    serializer = serializer_class(
        instance,
        data={suggestion.field_name: suggestion.new_value},
        partial=True,
        context={'request': request},
    )
    current_value = serializer.to_representation(instance).get(suggestion.field_name)
    if _json_value(current_value) != suggestion.previous_value:
        raise ValidationError(
            {'suggestion': 'The approved profile value changed. Review a new suggestion.'}
        )

    serializer.is_valid(raise_exception=True)
    instance = serializer.save()
    updated_value = serializer.to_representation(instance).get(suggestion.field_name)
    suggestion.new_value = _json_value(updated_value)
    suggestion.related_record_id = instance.pk
    suggestion.confirmation_status = ConfirmationStatus.CONFIRMED
    suggestion.confirmed_at = timezone.now()
    suggestion.save(
        update_fields=(
            'new_value',
            'related_record_id',
            'confirmation_status',
            'confirmed_at',
        )
    )
    sync_onboarding_status(user)
    if _is_context_relevant(suggestion.section, suggestion.field_name):
        refresh_profile_context(user, force=True)
    return suggestion


def _context_sections(user):
    profile = UserProfile.objects.filter(user=user).first()
    preference = CareerPreference.objects.filter(user=user).first()
    goal = CareerGoal.objects.filter(user=user).first()

    personal = {}
    professional = {}
    preferred_locations = []
    if profile:
        personal = _non_empty_fields(
            {
                'full_name': profile.full_name,
                'current_location': profile.current_location,
                'is_fresher': True if profile.is_fresher else None,
                'no_certifications_yet': (
                    True if profile.no_certifications_yet else None
                ),
            }
        )
        professional = _non_empty_fields(
            {
                'headline': profile.headline,
                'professional_summary': profile.professional_summary,
            }
        )
        preferred_locations = profile.preferred_locations

    education = [
        _non_empty_fields(
            {
                'id': record.pk,
                'institution': record.institution,
                'degree': record.degree,
                'field_of_study': record.field_of_study,
                'start_date': record.start_date,
                'end_date': record.end_date,
                'currently_studying': record.currently_studying,
                'grade': record.grade,
                'description': record.description,
            }
        )
        for record in Education.objects.filter(user=user)
    ]
    experiences = [
        _non_empty_fields(
            {
                'id': record.pk,
                'company_name': record.company_name,
                'job_title': record.job_title,
                'employment_type': record.employment_type,
                'location': record.location,
                'start_date': record.start_date,
                'end_date': record.end_date,
                'currently_working': record.currently_working,
                'description': record.description,
                'technologies_used': record.technologies_used,
            }
        )
        for record in Experience.objects.filter(user=user)
    ]
    skills = [
        _non_empty_fields(
            {
                'id': record.pk,
                'name': record.skill.name,
                'category': record.skill.category,
                'proficiency_level': record.proficiency_level,
                'years_of_experience': record.years_of_experience,
            }
        )
        for record in UserSkill.objects.filter(user=user).select_related('skill')
    ]
    projects = [
        _non_empty_fields(
            {
                'id': record.pk,
                'title': record.title,
                'description': record.description,
                'technologies_used': record.technologies_used,
                'project_url': record.project_url,
                'github_url': record.github_url,
                'start_date': record.start_date,
                'end_date': record.end_date,
            }
        )
        for record in Project.objects.filter(user=user)
    ]
    certifications = [
        _non_empty_fields(
            {
                'id': record.pk,
                'name': record.name,
                'issuing_organization': record.issuing_organization,
                'issue_date': record.issue_date,
                'expiry_date': record.expiry_date,
                'credential_url': record.credential_url,
            }
        )
        for record in Certification.objects.filter(user=user)
    ]
    preferences = {}
    if preference:
        preferences = _non_empty_fields(
            {
                'preferred_job_roles': preference.preferred_job_roles,
                'preferred_locations': preference.preferred_locations,
                'preferred_work_mode': preference.preferred_work_mode,
                'preferred_employment_type': preference.preferred_employment_type,
                'expected_salary_min': preference.expected_salary_min,
                'expected_salary_max': preference.expected_salary_max,
            }
        )
    if preferred_locations:
        preferences['profile_preferred_locations'] = _json_value(preferred_locations)

    goals = {}
    if goal:
        goals = _non_empty_fields(
            {
                'short_term_goal': goal.short_term_goal,
                'long_term_goal': goal.long_term_goal,
                'target_role': goal.target_role,
                'target_industry': goal.target_industry,
                'target_completion_date': goal.target_completion_date,
            }
        )

    return {
        'personal_information': personal,
        'professional_summary': professional,
        'education': education,
        'skills': skills,
        'projects': projects,
        'experience': experiences,
        'certifications': certifications,
        'career_preferences': preferences,
        'career_goals': goals,
    }


def _fingerprint(sections):
    canonical = json.dumps(
        {'schema_version': 1, 'sections': sections},
        sort_keys=True,
        separators=(',', ':'),
    )
    return hashlib.sha256(canonical.encode('utf-8')).hexdigest()


@transaction.atomic
def refresh_profile_context(user, force=False):
    sections = _context_sections(user)
    context_hash = _fingerprint(sections)
    now = timezone.now()

    AIProfileContext.objects.get_or_create(user=user)
    context_record = AIProfileContext.objects.select_for_update().get(user=user)
    changed = context_record.context_hash != context_hash
    needs_sync = (
        force
        or changed
        or context_record.needs_refresh
        or context_record.sync_status != AIProfileContext.SyncStatus.SYNCED
    )
    if not needs_sync:
        return context_record

    new_version = context_record.context_version + (1 if changed else 0)
    context_record.context = {
        'schema_version': 1,
        'metadata': {
            'approval_status': 'approved',
            'source': 'authoritative_profile_records',
            'context_version': new_version,
            'last_updated_at': now.isoformat(),
        },
        'sections': sections,
    }
    context_record.context_hash = context_hash
    context_record.context_version = new_version
    context_record.needs_refresh = False
    context_record.sync_status = AIProfileContext.SyncStatus.SYNCED
    context_record.last_synced_at = now
    context_record.save()

    embedding_metadata, _ = EmbeddingIndexMetadata.objects.get_or_create(user=user)
    if embedding_metadata.context_version != new_version:
        embedding_metadata.context_version = new_version
        embedding_metadata.embedding_model_id = ''
        embedding_metadata.last_indexed_at = None
        embedding_metadata.indexing_status = (
            EmbeddingIndexMetadata.IndexingStatus.NOT_INDEXED
        )
        embedding_metadata.error_code = ''
        embedding_metadata.save()
    return context_record


@transaction.atomic
def sync_profile_context(user):
    context_record, _ = AIProfileContext.objects.get_or_create(user=user)
    context_record = AIProfileContext.objects.select_for_update().get(user=user)
    context_record.needs_refresh = True
    context_record.sync_status = AIProfileContext.SyncStatus.PENDING
    context_record.save(update_fields=('needs_refresh', 'sync_status', 'updated_at'))
    return refresh_profile_context(user, force=True)


def get_profile_context(user):
    return refresh_profile_context(user)


def get_memory_sync_status(user):
    context_record = refresh_profile_context(user)
    embedding_metadata, _ = EmbeddingIndexMetadata.objects.get_or_create(user=user)
    return {
        'context_version': context_record.context_version,
        'needs_refresh': context_record.needs_refresh,
        'sync_status': context_record.sync_status,
        'last_synced_at': context_record.last_synced_at,
        'embedding': {
            'context_version': embedding_metadata.context_version,
            'embedding_model_id': embedding_metadata.embedding_model_id or None,
            'last_indexed_at': embedding_metadata.last_indexed_at,
            'indexing_status': embedding_metadata.indexing_status,
            'error_code': embedding_metadata.error_code or None,
        },
    }
