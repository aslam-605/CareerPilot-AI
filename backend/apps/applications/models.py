from django.conf import settings
from django.db import models


class ApplicationStatus(models.TextChoices):
    SAVED = 'saved', 'Saved'
    PREPARING = 'preparing', 'Preparing'
    READY_TO_APPLY = 'ready_to_apply', 'Ready to apply'
    APPLIED = 'applied', 'Applied'
    ASSESSMENT = 'assessment', 'Assessment'
    INTERVIEW = 'interview', 'Interview'
    OFFER = 'offer', 'Offer'
    REJECTED = 'rejected', 'Rejected'
    WITHDRAWN = 'withdrawn', 'Withdrawn'


class Application(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='job_applications',
    )
    saved_job = models.ForeignKey(
        'jobs.SavedJob',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='applications',
    )
    job = models.ForeignKey(
        'jobs.JobListing',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='applications',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='applications',
    )
    company_name = models.CharField(max_length=300)
    job_title = models.CharField(max_length=300)
    job_url = models.URLField(max_length=1000, blank=True)
    location = models.CharField(max_length=300, blank=True)
    employment_type = models.CharField(max_length=20, blank=True)
    work_arrangement = models.CharField(max_length=20, blank=True)
    application_source = models.CharField(max_length=80, blank=True)
    external_job_reference = models.CharField(max_length=255, blank=True)
    application_date = models.DateField(null=True, blank=True)
    status = models.CharField(
        max_length=20,
        choices=ApplicationStatus.choices,
        default=ApplicationStatus.SAVED,
    )
    submission_confirmed = models.BooleanField(default=False)
    submission_confirmed_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)
    follow_up_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ('-application_date', '-updated_at', '-pk')
        indexes = [
            models.Index(fields=('user', 'status', '-application_date')),
            models.Index(fields=('user', '-updated_at')),
        ]


class ApplicationActivity(models.Model):
    application = models.ForeignKey(
        Application,
        on_delete=models.CASCADE,
        related_name='activities',
    )
    event_type = models.CharField(max_length=40)
    details = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-created_at', '-pk')


class ExtensionSession(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='extension_sessions',
    )
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
