from datetime import date, datetime
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import DEFAULT_DB_ALIAS, models, transaction
from django.db.models import F, Max, Q

from apps.profiles.models import EmploymentType, ProficiencyLevel, Skill


class ResumeTemplate(models.TextChoices):
    PROFESSIONAL = 'professional', 'Professional'
    MODERN = 'modern', 'Modern'
    MINIMAL = 'minimal', 'Minimal'
    ATS = 'ats', 'ATS Friendly'
    EXECUTIVE = 'executive', 'Professional Executive'


class ResumeVersionSource(models.TextChoices):
    MANUAL_SAVE = 'manual_save', 'Manual save'
    PROFILE_IMPORT = 'profile_import', 'Profile import'
    AI_ASSISTANT = 'ai_assistant', 'AI assistant'
    RESTORE = 'restore', 'Restore'


class ResumeStatus(models.TextChoices):
    DRAFT = 'draft', 'Draft'
    COMPLETED = 'completed', 'Completed'


def _snapshot_value(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, 'f')
    if isinstance(value, dict):
        return {str(key): _snapshot_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_snapshot_value(item) for item in value]
    return value


def _snapshot_records(queryset, fields):
    return [
        {
            field_name: _snapshot_value(getattr(record, field_name))
            for field_name in fields
        }
        for record in queryset
    ]


class Resume(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='resumes',
    )
    title = models.CharField(max_length=160, default='Untitled resume')
    target_job_title = models.CharField(max_length=240, blank=True)
    target_company = models.CharField(max_length=240, blank=True)
    template = models.CharField(
        max_length=20,
        choices=ResumeTemplate.choices,
        default=ResumeTemplate.PROFESSIONAL,
    )
    summary = models.TextField(blank=True)
    is_primary = models.BooleanField(default=False)
    status = models.CharField(
        max_length=20,
        choices=ResumeStatus.choices,
        default=ResumeStatus.DRAFT,
    )

    # These are editable resume snapshots, not live links to profile fields.
    full_name = models.CharField(max_length=180, blank=True)
    professional_title = models.CharField(max_length=240, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=32, blank=True)
    location = models.CharField(max_length=160, blank=True)
    linkedin_url = models.URLField(max_length=500, blank=True)
    github_url = models.URLField(max_length=500, blank=True)
    portfolio_url = models.URLField(max_length=500, blank=True)
    professional_summary = models.TextField(blank=True)
    profile_imported_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ('-updated_at', '-pk')
        indexes = [
            models.Index(fields=('user', '-updated_at')),
            models.Index(fields=('user', 'template')),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(template__in=ResumeTemplate.values),
                name='resume_template_valid',
            ),
            models.CheckConstraint(
                condition=Q(status__in=ResumeStatus.values),
                name='resume_status_valid',
            ),
        ]

    def __str__(self):
        return self.title

    def build_content_snapshot(self):
        if self.pk is None:
            raise ValidationError('Save a resume before creating a version.')

        return {
            'schema_version': 1,
            'resume': {
                'title': self.title,
                'target_job_title': self.target_job_title,
                'target_company': self.target_company,
                'template': self.template,
                'summary': self.summary,
                'is_primary': self.is_primary,
                'status': self.status,
                'full_name': self.full_name,
                'professional_title': self.professional_title,
                'email': self.email,
                'phone': self.phone,
                'location': self.location,
                'linkedin_url': self.linkedin_url,
                'github_url': self.github_url,
                'portfolio_url': self.portfolio_url,
                'professional_summary': self.professional_summary,
                'profile_imported_at': _snapshot_value(self.profile_imported_at),
            },
            'education': _snapshot_records(
                self.education_records.all(),
                (
                    'institution',
                    'degree',
                    'specialization',
                    'start_date',
                    'end_date',
                    'currently_studying',
                    'grade',
                    'description',
                    'display_order',
                ),
            ),
            'experience': _snapshot_records(
                self.experience_records.all(),
                (
                    'company',
                    'job_title',
                    'employment_type',
                    'location',
                    'start_date',
                    'end_date',
                    'currently_working',
                    'responsibilities',
                    'achievements',
                    'display_order',
                ),
            ),
            'projects': _snapshot_records(
                self.project_records.all(),
                (
                    'project_name',
                    'description',
                    'technologies',
                    'github_url',
                    'live_url',
                    'start_date',
                    'end_date',
                    'display_order',
                ),
            ),
            'skills': _snapshot_records(
                self.skill_records.all(),
                (
                    'skill_name',
                    'category',
                    'proficiency_level',
                    'display_order',
                ),
            ),
            'certifications': _snapshot_records(
                self.certification_records.all(),
                (
                    'certification_name',
                    'issuing_organization',
                    'issue_date',
                    'credential_url',
                    'display_order',
                ),
            ),
            'custom_sections': _snapshot_records(
                self.custom_sections.all(),
                ('section_type', 'title', 'content', 'is_visible', 'display_order'),
            ),
        }

    @transaction.atomic
    def create_version(
        self,
        source=ResumeVersionSource.MANUAL_SAVE,
        change_description='Resume updated.',
    ):
        if self.pk is None:
            raise ValidationError('Save a resume before creating a version.')

        resume = Resume.objects.select_for_update().get(pk=self.pk)
        snapshot = resume.build_content_snapshot()
        latest = resume.versions.order_by('-version_number').first()
        if latest is not None and latest.content_snapshot == snapshot:
            return latest
        return ResumeVersion.objects.create(
            resume=resume,
            content_snapshot=snapshot,
            source=source,
            change_description=change_description,
        )


class ResumeEducation(models.Model):
    resume = models.ForeignKey(
        Resume,
        on_delete=models.CASCADE,
        related_name='education_records',
    )
    institution = models.CharField(max_length=180, blank=True)
    degree = models.CharField(max_length=120, blank=True)
    specialization = models.CharField(max_length=120, blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    currently_studying = models.BooleanField(default=False)
    grade = models.CharField(max_length=80, blank=True)
    description = models.TextField(blank=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ('display_order', 'pk')
        indexes = [models.Index(fields=('resume', 'display_order'))]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(start_date__isnull=True)
                    | Q(end_date__isnull=True)
                    | Q(end_date__gte=F('start_date'))
                ),
                name='resume_edu_dates_valid',
            ),
            models.CheckConstraint(
                condition=Q(currently_studying=False) | Q(end_date__isnull=True),
                name='resume_edu_current_no_end',
            ),
            models.CheckConstraint(
                condition=Q(display_order__gte=0),
                name='resume_edu_order_nonneg',
            ),
        ]


class ResumeExperience(models.Model):
    resume = models.ForeignKey(
        Resume,
        on_delete=models.CASCADE,
        related_name='experience_records',
    )
    company = models.CharField(max_length=180, blank=True)
    job_title = models.CharField(max_length=160, blank=True)
    employment_type = models.CharField(
        max_length=20,
        choices=EmploymentType.choices,
        blank=True,
    )
    location = models.CharField(max_length=160, blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    currently_working = models.BooleanField(default=False)
    responsibilities = models.TextField(blank=True)
    achievements = models.TextField(blank=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ('display_order', 'pk')
        indexes = [models.Index(fields=('resume', 'display_order'))]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(start_date__isnull=True)
                    | Q(end_date__isnull=True)
                    | Q(end_date__gte=F('start_date'))
                ),
                name='resume_exp_dates_valid',
            ),
            models.CheckConstraint(
                condition=Q(currently_working=False) | Q(end_date__isnull=True),
                name='resume_exp_current_no_end',
            ),
            models.CheckConstraint(
                condition=Q(display_order__gte=0),
                name='resume_exp_order_nonneg',
            ),
        ]


class ResumeProject(models.Model):
    resume = models.ForeignKey(
        Resume,
        on_delete=models.CASCADE,
        related_name='project_records',
    )
    project_name = models.CharField(max_length=200, blank=True)
    description = models.TextField(blank=True)
    technologies = models.JSONField(default=list, blank=True)
    github_url = models.URLField(max_length=500, blank=True)
    live_url = models.URLField(max_length=500, blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ('display_order', 'pk')
        indexes = [models.Index(fields=('resume', 'display_order'))]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(start_date__isnull=True)
                    | Q(end_date__isnull=True)
                    | Q(end_date__gte=F('start_date'))
                ),
                name='resume_project_dates_valid',
            ),
            models.CheckConstraint(
                condition=Q(display_order__gte=0),
                name='resume_project_order_nonneg',
            ),
        ]


class ResumeSkill(models.Model):
    resume = models.ForeignKey(
        Resume,
        on_delete=models.CASCADE,
        related_name='skill_records',
    )
    skill_name = models.CharField(max_length=100, blank=True)
    category = models.CharField(
        max_length=32,
        choices=Skill.Category.choices,
        blank=True,
    )
    proficiency_level = models.CharField(
        max_length=20,
        choices=ProficiencyLevel.choices,
        blank=True,
    )
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ('display_order', 'pk')
        indexes = [models.Index(fields=('resume', 'display_order'))]
        constraints = [
            models.CheckConstraint(
                condition=Q(display_order__gte=0),
                name='resume_skill_order_nonneg',
            ),
        ]


class ResumeCertification(models.Model):
    resume = models.ForeignKey(
        Resume,
        on_delete=models.CASCADE,
        related_name='certification_records',
    )
    certification_name = models.CharField(max_length=200, blank=True)
    issuing_organization = models.CharField(max_length=180, blank=True)
    issue_date = models.DateField(null=True, blank=True)
    credential_url = models.URLField(max_length=500, blank=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ('display_order', 'pk')
        indexes = [models.Index(fields=('resume', 'display_order'))]
        constraints = [
            models.CheckConstraint(
                condition=Q(display_order__gte=0),
                name='resume_cert_order_nonneg',
            ),
        ]


class ResumeCustomSection(models.Model):
    resume = models.ForeignKey(
        Resume,
        on_delete=models.CASCADE,
        related_name='custom_sections',
    )
    section_type = models.SlugField(max_length=80)
    title = models.CharField(max_length=120)
    content = models.JSONField(default=list, blank=True)
    is_visible = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ('display_order', 'pk')
        indexes = [
            models.Index(fields=('resume', 'display_order')),
            models.Index(fields=('resume', 'is_visible', 'display_order')),
        ]
        constraints = [
            models.CheckConstraint(
                condition=~Q(section_type=''),
                name='resume_section_type_nonempty',
            ),
            models.CheckConstraint(
                condition=~Q(title=''),
                name='resume_section_title_nonempty',
            ),
            models.CheckConstraint(
                condition=Q(display_order__gte=0),
                name='resume_section_order_nonneg',
            ),
        ]


class ImmutableResumeVersionQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise ValidationError('Resume version snapshots are immutable.')

    def delete(self):
        raise ValidationError('Resume versions can only be deleted with their resume.')

    def bulk_create(self, *args, **kwargs):
        raise ValidationError('Create resume versions through the model save method.')

    def bulk_update(self, *args, **kwargs):
        raise ValidationError('Resume version snapshots are immutable.')


class ResumeVersion(models.Model):
    resume = models.ForeignKey(
        Resume,
        on_delete=models.CASCADE,
        related_name='versions',
    )
    version_number = models.PositiveIntegerField(editable=False)
    content_snapshot = models.JSONField()
    source = models.CharField(
        max_length=20,
        choices=ResumeVersionSource.choices,
        default=ResumeVersionSource.MANUAL_SAVE,
    )
    change_description = models.CharField(
        max_length=255,
        blank=True,
        default='Resume updated.',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    objects = ImmutableResumeVersionQuerySet.as_manager()

    class Meta:
        ordering = ('-version_number',)
        constraints = [
            models.UniqueConstraint(
                fields=('resume', 'version_number'),
                name='unique_resume_version_number',
            ),
            models.CheckConstraint(
                condition=Q(version_number__gte=1),
                name='resume_version_number_positive',
            ),
        ]
        indexes = [models.Index(fields=('resume', '-created_at'))]

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise ValidationError('Resume version snapshots are immutable.')
        if self.resume_id is None:
            raise ValidationError('A resume is required for a version snapshot.')

        using = kwargs.get('using') or self._state.db or DEFAULT_DB_ALIAS
        with transaction.atomic(using=using):
            Resume.objects.using(using).select_for_update().get(pk=self.resume_id)
            latest_number = (
                type(self).objects.using(using)
                .filter(resume_id=self.resume_id)
                .aggregate(maximum=Max('version_number'))['maximum']
                or 0
            )
            next_number = latest_number + 1
            if self.version_number not in (None, next_number):
                raise ValidationError(
                    {'version_number': 'The next sequential version is required.'}
                )
            self.version_number = next_number
            super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError('Resume versions can only be deleted with their resume.')
