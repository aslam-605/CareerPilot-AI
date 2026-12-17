from django.conf import settings
from django.db import models


class ProfileSection(models.TextChoices):
    PERSONAL_INFORMATION = 'personal_information', 'Personal information'
    PROFESSIONAL_SUMMARY = 'professional_summary', 'Professional summary'
    EDUCATION = 'education', 'Education'
    EXPERIENCE = 'experience', 'Experience'
    SKILLS = 'skills', 'Skills'
    PROJECTS = 'projects', 'Projects'
    CERTIFICATIONS = 'certifications', 'Certifications'
    CAREER_PREFERENCES = 'career_preferences', 'Career preferences'
    CAREER_GOALS = 'career_goals', 'Career goals'


class ChangeSource(models.TextChoices):
    MANUAL_EDIT = 'manual_edit', 'Manual edit'
    RESUME_IMPORT = 'resume_import', 'Resume import'
    AI_SUGGESTION = 'ai_suggestion', 'AI suggestion'
    SYSTEM_UPDATE = 'system_update', 'System update'


class ConfirmationStatus(models.TextChoices):
    PENDING = 'pending', 'Pending'
    CONFIRMED = 'confirmed', 'Confirmed'
    REJECTED = 'rejected', 'Rejected'


class ProfileChangeHistory(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='profile_change_history',
    )
    section = models.CharField(max_length=32, choices=ProfileSection.choices)
    related_record_id = models.PositiveBigIntegerField(null=True, blank=True)
    field_name = models.CharField(max_length=80)
    previous_value = models.JSONField(null=True, blank=True)
    new_value = models.JSONField(null=True, blank=True)
    source = models.CharField(max_length=20, choices=ChangeSource.choices)
    confirmation_status = models.CharField(
        max_length=12,
        choices=ConfirmationStatus.choices,
        default=ConfirmationStatus.CONFIRMED,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ('-created_at', '-pk')
        indexes = [
            models.Index(fields=('user', '-created_at')),
            models.Index(fields=('user', 'confirmation_status', 'section')),
        ]


class AIProfileContext(models.Model):
    class SyncStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        SYNCED = 'synced', 'Synced'
        FAILED = 'failed', 'Failed'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='ai_profile_context',
    )
    context = models.JSONField(default=dict, blank=True)
    context_hash = models.CharField(max_length=64, blank=True)
    context_version = models.PositiveIntegerField(default=0)
    needs_refresh = models.BooleanField(default=True)
    sync_status = models.CharField(
        max_length=12,
        choices=SyncStatus.choices,
        default=SyncStatus.PENDING,
    )
    last_synced_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class EmbeddingIndexMetadata(models.Model):
    class IndexingStatus(models.TextChoices):
        NOT_INDEXED = 'not_indexed', 'Not indexed'
        INDEXED = 'indexed', 'Indexed'
        PENDING = 'pending', 'Pending'
        FAILED = 'failed', 'Failed'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='embedding_index_metadata',
    )
    context_version = models.PositiveIntegerField(default=0)
    embedding_model_id = models.CharField(max_length=120, blank=True)
    last_indexed_at = models.DateTimeField(null=True, blank=True)
    indexing_status = models.CharField(
        max_length=12,
        choices=IndexingStatus.choices,
        default=IndexingStatus.NOT_INDEXED,
    )
    error_code = models.CharField(max_length=64, blank=True)
    updated_at = models.DateTimeField(auto_now=True)
