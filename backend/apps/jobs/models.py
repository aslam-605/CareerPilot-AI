from django.conf import settings
from django.db import models


class EmploymentType(models.TextChoices):
    FULL_TIME = 'full_time', 'Full-time'
    PART_TIME = 'part_time', 'Part-time'
    CONTRACT = 'contract', 'Contract'
    INTERNSHIP = 'internship', 'Internship'
    FREELANCE = 'freelance', 'Freelance'
    TEMPORARY = 'temporary', 'Temporary'
    OTHER = 'other', 'Other'


class WorkArrangement(models.TextChoices):
    REMOTE = 'remote', 'Remote'
    HYBRID = 'hybrid', 'Hybrid'
    ONSITE = 'onsite', 'Onsite'
    UNKNOWN = 'unknown', 'Unknown'


class JobListing(models.Model):
    source = models.CharField(max_length=40)
    external_id = models.CharField(max_length=255)
    title = models.CharField(max_length=300)
    company = models.CharField(max_length=300, blank=True)
    location = models.CharField(max_length=300, blank=True)
    employment_type = models.CharField(
        max_length=20,
        choices=EmploymentType.choices,
        default=EmploymentType.OTHER,
    )
    work_arrangement = models.CharField(
        max_length=20,
        choices=WorkArrangement.choices,
        default=WorkArrangement.UNKNOWN,
    )
    experience_level = models.CharField(max_length=40, blank=True)
    experience_requirement = models.CharField(max_length=300, blank=True)
    salary = models.CharField(max_length=300, blank=True)
    description = models.TextField(blank=True)
    responsibilities = models.TextField(blank=True)
    required_qualifications = models.TextField(blank=True)
    preferred_qualifications = models.TextField(blank=True)
    required_skills = models.JSONField(default=list, blank=True)
    external_url = models.URLField(max_length=1000)
    source_url = models.URLField(max_length=1000, blank=True)
    publication_date = models.DateTimeField(null=True, blank=True)
    application_deadline = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    raw_source = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ('-publication_date', '-created_at')
        constraints = [
            models.UniqueConstraint(
                fields=('source', 'external_id'),
                name='unique_job_source_external_id',
            ),
        ]
        indexes = [
            models.Index(fields=('source', '-publication_date')),
            models.Index(fields=('employment_type', 'work_arrangement')),
        ]


class SavedJob(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='saved_jobs',
    )
    job = models.ForeignKey(
        JobListing,
        on_delete=models.CASCADE,
        related_name='saved_by',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='saved_job_references',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-created_at',)
        constraints = [
            models.UniqueConstraint(
                fields=('user', 'job'),
                name='unique_saved_job_per_user',
            ),
        ]


class JobMatchAnalysis(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='job_match_analyses',
    )
    job = models.ForeignKey(
        JobListing,
        on_delete=models.CASCADE,
        related_name='match_analyses',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='job_match_analyses',
    )
    result = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-created_at', '-pk')


class DismissedJobRecommendation(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='dismissed_job_recommendations',
    )
    job = models.ForeignKey(
        JobListing,
        on_delete=models.CASCADE,
        related_name='dismissed_recommendations',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=('user', 'job'),
                name='unique_dismissed_job_per_user',
            ),
        ]
