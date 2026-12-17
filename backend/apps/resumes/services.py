from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.profiles.models import (
    Certification,
    Education,
    Experience,
    Project,
    UserProfile,
    UserSkill,
)

from .models import (
    Resume,
    ResumeCertification,
    ResumeCustomSection,
    ResumeEducation,
    ResumeExperience,
    ResumeProject,
    ResumeSkill,
    ResumeVersionSource,
)


@transaction.atomic
def create_resume(user, validated_data):
    is_primary = validated_data.pop('is_primary', False)
    resume = Resume.objects.create(user=user, **validated_data)
    if is_primary:
        set_primary_resume(user, resume)
    return resume


@transaction.atomic
def update_resume(resume, validated_data, change_description='Resume updated.'):
    before = resume.build_content_snapshot()
    for field, value in validated_data.items():
        setattr(resume, field, value)

    if 'is_primary' in validated_data:
        is_primary = validated_data['is_primary']
        if is_primary:
            Resume.objects.filter(user=resume.user, is_primary=True).exclude(
                pk=resume.pk
            ).update(is_primary=False)

    resume.save()
    after = resume.build_content_snapshot()
    if before != after:
        resume.create_version(
            source=ResumeVersionSource.MANUAL_SAVE,
            change_description=change_description,
        )
    return resume


@transaction.atomic
def set_primary_resume(user, resume):
    resume = Resume.objects.select_for_update().get(pk=resume.pk, user=user)
    Resume.objects.select_for_update().filter(
        user=user,
        is_primary=True,
    ).exclude(pk=resume.pk).update(is_primary=False)
    if not resume.is_primary:
        resume.is_primary = True
        resume.save(update_fields=('is_primary', 'updated_at'))
    return resume


@transaction.atomic
def duplicate_resume(user, original, title=None):
    duplicate = Resume.objects.create(
        user=user,
        title=title or f'{original.title} (copy)'[:160],
        target_job_title=original.target_job_title,
        target_company=original.target_company,
        template=original.template,
        summary=original.summary,
        is_primary=False,
        status=original.status,
        full_name=original.full_name,
        professional_title=original.professional_title,
        email=original.email,
        phone=original.phone,
        location=original.location,
        linkedin_url=original.linkedin_url,
        github_url=original.github_url,
        portfolio_url=original.portfolio_url,
        professional_summary=original.professional_summary,
        profile_imported_at=original.profile_imported_at,
    )
    copy_relations = (
        (ResumeEducation, 'education_records'),
        (ResumeExperience, 'experience_records'),
        (ResumeProject, 'project_records'),
        (ResumeSkill, 'skill_records'),
        (ResumeCertification, 'certification_records'),
        (ResumeCustomSection, 'custom_sections'),
    )
    for model, relation_name in copy_relations:
        copies = []
        for item in getattr(original, relation_name).all():
            values = {
                field.attname: getattr(item, field.attname)
                for field in model._meta.concrete_fields
                if field.name not in {'id', 'resume'}
            }
            copies.append(model(resume=duplicate, **values))
        model.objects.bulk_create(copies)
    create_resume_snapshot(
        duplicate,
        change_description='Created duplicate resume.',
        source=ResumeVersionSource.MANUAL_SAVE,
    )
    return duplicate


@transaction.atomic
def create_resume_snapshot(
    resume,
    change_description='Resume updated.',
    source=ResumeVersionSource.MANUAL_SAVE,
):
    return resume.create_version(
        source=source,
        change_description=change_description,
    )


@transaction.atomic
def restore_resume_version(resume, version):
    if version.resume_id != resume.pk:
        raise ValidationError({'version': 'The resume version was not found.'})

    snapshot = version.content_snapshot
    resume_snapshot = snapshot.get('resume', {})

    editable_fields = (
        'title',
        'target_job_title',
        'target_company',
        'template',
        'summary',
        'status',
        'full_name',
        'professional_title',
        'email',
        'phone',
        'location',
        'linkedin_url',
        'github_url',
        'portfolio_url',
        'professional_summary',
    )
    for field in editable_fields:
        if field in resume_snapshot:
            setattr(resume, field, resume_snapshot[field] or '')
    resume.save()
    if resume_snapshot.get('is_primary') is True:
        set_primary_resume(resume.user, resume)
    elif resume.is_primary:
        resume.is_primary = False
        resume.save(update_fields=('is_primary', 'updated_at'))

    for relation in (
        resume.education_records,
        resume.experience_records,
        resume.project_records,
        resume.skill_records,
        resume.certification_records,
        resume.custom_sections,
    ):
        relation.all().delete()

    record_fields = (
        (ResumeEducation, 'education', (
            'institution', 'degree', 'specialization', 'start_date', 'end_date',
            'currently_studying', 'grade', 'description', 'display_order',
        )),
        (ResumeExperience, 'experience', (
            'company', 'job_title', 'employment_type', 'location', 'start_date',
            'end_date', 'currently_working', 'responsibilities', 'achievements',
            'display_order',
        )),
        (ResumeProject, 'projects', (
            'project_name', 'description', 'technologies', 'github_url', 'live_url',
            'start_date', 'end_date', 'display_order',
        )),
        (ResumeSkill, 'skills', (
            'skill_name', 'category', 'proficiency_level', 'display_order',
        )),
        (ResumeCertification, 'certifications', (
            'certification_name', 'issuing_organization', 'issue_date',
            'credential_url', 'display_order',
        )),
        (ResumeCustomSection, 'custom_sections', (
            'section_type', 'title', 'content', 'is_visible', 'display_order',
        )),
    )
    for model, key, fields in record_fields:
        model.objects.bulk_create([
            model(
                resume=resume,
                **{
                    field: item.get(field)
                    for field in fields
                    if field in item
                },
            )
            for item in snapshot.get(key, [])
        ])

    return create_resume_snapshot(
        resume,
        change_description=f'Restored version {version.version_number}.',
        source=ResumeVersionSource.RESTORE,
    )


def validate_section_content(content):
    if not isinstance(content, (list, dict)):
        raise ValidationError(
            {'content': 'Section content must be a JSON list or object.'}
        )
    return content


def _resume_has_content(resume):
    profile_fields = (
        'full_name',
        'professional_title',
        'email',
        'phone',
        'location',
        'linkedin_url',
        'github_url',
        'portfolio_url',
        'professional_summary',
        'summary',
    )
    return any(getattr(resume, field).strip() for field in profile_fields) or any(
        relation.exists()
        for relation in (
            resume.education_records,
            resume.experience_records,
            resume.project_records,
            resume.skill_records,
            resume.certification_records,
            resume.custom_sections,
        )
    )


def _clear_resume_content(resume):
    for relation in (
        resume.education_records,
        resume.experience_records,
        resume.project_records,
        resume.skill_records,
        resume.certification_records,
        resume.custom_sections,
    ):
        relation.all().delete()
    for field in (
        'full_name',
        'professional_title',
        'email',
        'phone',
        'location',
        'linkedin_url',
        'github_url',
        'portfolio_url',
        'professional_summary',
        'summary',
    ):
        setattr(resume, field, '')
    resume.save()


def _has_matching_record(queryset, values):
    return queryset.filter(**values).exists()


@transaction.atomic
def import_profile_into_resume(
    user,
    resume,
    mode,
    confirm_replace=False,
    importer=None,
):
    has_content = _resume_has_content(resume)
    if mode == 'replace' and has_content and not confirm_replace:
        raise ValidationError(
            {
                'confirm_replace':
                'Set confirm_replace to true to replace existing resume content.'
            }
        )

    before = resume.build_content_snapshot()
    if mode == 'replace':
        _clear_resume_content(resume)

    imported = (
        importer(user, resume, mode)
        if importer is not None
        else _import_profile_data(user, resume, mode)
    )
    resume.profile_imported_at = timezone.now()
    resume.save(update_fields=('profile_imported_at', 'updated_at'))

    after = resume.build_content_snapshot()
    if before != after:
        resume.create_version(
            source=ResumeVersionSource.PROFILE_IMPORT,
            change_description='Imported approved profile information.',
        )
    return imported


def _import_profile_data(user, resume, mode):
    profile = UserProfile.objects.filter(user=user).first()
    parent_values = {}
    if profile:
        parent_values = {
            'full_name': profile.full_name,
            'professional_title': profile.headline,
            'email': user.email,
            'phone': profile.phone_number,
            'location': profile.current_location,
            'linkedin_url': profile.linkedin_url,
            'github_url': profile.github_url,
            'portfolio_url': profile.portfolio_url,
            'professional_summary': profile.professional_summary,
        }
    else:
        parent_values = {'email': user.email}

    updated_fields = []
    for field, value in parent_values.items():
        if mode == 'replace' or not getattr(resume, field):
            if value and getattr(resume, field) != value:
                setattr(resume, field, value)
                updated_fields.append(field)
    if updated_fields:
        resume.save(update_fields=tuple(updated_fields + ['updated_at']))

    imported_counts = {
        'education': 0,
        'experience': 0,
        'projects': 0,
        'skills': 0,
        'certifications': 0,
    }
    for record in Education.objects.filter(user=user):
        values = {
            'institution': record.institution,
            'degree': record.degree,
            'specialization': record.field_of_study,
            'start_date': record.start_date,
            'end_date': record.end_date,
            'currently_studying': record.currently_studying,
            'grade': record.grade,
            'description': record.description,
        }
        if not _has_matching_record(resume.education_records, values):
            ResumeEducation.objects.create(resume=resume, **values)
            imported_counts['education'] += 1

    for record in Experience.objects.filter(user=user):
        values = {
            'company': record.company_name,
            'job_title': record.job_title,
            'employment_type': record.employment_type,
            'location': record.location,
            'start_date': record.start_date,
            'end_date': record.end_date,
            'currently_working': record.currently_working,
            'responsibilities': record.description,
            'achievements': '',
        }
        if not _has_matching_record(resume.experience_records, values):
            ResumeExperience.objects.create(resume=resume, **values)
            imported_counts['experience'] += 1

    for record in Project.objects.filter(user=user):
        values = {
            'project_name': record.title,
            'description': record.description,
            'technologies': record.technologies_used,
            'github_url': record.github_url,
            'live_url': record.project_url,
            'start_date': record.start_date,
            'end_date': record.end_date,
        }
        if not _has_matching_record(resume.project_records, values):
            ResumeProject.objects.create(resume=resume, **values)
            imported_counts['projects'] += 1

    for record in UserSkill.objects.filter(user=user).select_related('skill'):
        values = {
            'skill_name': record.skill.name,
            'category': record.skill.category,
            'proficiency_level': record.proficiency_level,
        }
        if not _has_matching_record(resume.skill_records, values):
            ResumeSkill.objects.create(resume=resume, **values)
            imported_counts['skills'] += 1

    for record in Certification.objects.filter(user=user):
        values = {
            'certification_name': record.name,
            'issuing_organization': record.issuing_organization,
            'issue_date': record.issue_date,
            'credential_url': record.credential_url,
        }
        if not _has_matching_record(resume.certification_records, values):
            ResumeCertification.objects.create(resume=resume, **values)
            imported_counts['certifications'] += 1
    return imported_counts
