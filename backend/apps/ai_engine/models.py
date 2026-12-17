from django.conf import settings
from django.db import models


class AIUsageRecord(models.Model):
    class Status(models.TextChoices):
        SUCCEEDED = 'succeeded', 'Succeeded'
        FAILED = 'failed', 'Failed'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='ai_usage_records',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='ai_usage_records',
    )
    feature = models.CharField(max_length=40)
    provider = models.CharField(max_length=40)
    model = models.CharField(max_length=120, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices)
    input_tokens = models.PositiveIntegerField(null=True, blank=True)
    output_tokens = models.PositiveIntegerField(null=True, blank=True)
    duration_ms = models.PositiveIntegerField()
    error_code = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-created_at', '-pk')
        indexes = [
            models.Index(fields=('user', '-created_at')),
            models.Index(fields=('feature', 'status', '-created_at')),
        ]


class JobDescriptionAnalysis(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='job_description_analyses',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='job_description_analyses',
    )
    title = models.CharField(max_length=240, blank=True)
    company = models.CharField(max_length=240, blank=True)
    job_description = models.TextField()
    extracted = models.JSONField(default=dict)
    match_result = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ('-created_at', '-pk')
        indexes = [
            models.Index(fields=('user', '-created_at')),
            models.Index(fields=('resume', '-created_at')),
        ]


class TailoringSuggestionStatus(models.TextChoices):
    PENDING = 'pending', 'Pending'
    ACCEPTED = 'accepted', 'Accepted'
    REJECTED = 'rejected', 'Rejected'


class TailoringSuggestion(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='tailoring_suggestions',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.CASCADE,
        related_name='tailoring_suggestions',
    )
    analysis = models.ForeignKey(
        JobDescriptionAnalysis,
        on_delete=models.CASCADE,
        related_name='tailoring_suggestions',
    )
    section = models.CharField(max_length=32)
    field_name = models.CharField(max_length=32)
    related_record_id = models.PositiveBigIntegerField(null=True, blank=True)
    original_value = models.JSONField()
    proposed_value = models.JSONField()
    rationale = models.TextField(blank=True)
    related_keywords = models.JSONField(default=list, blank=True)
    status = models.CharField(
        max_length=12,
        choices=TailoringSuggestionStatus.choices,
        default=TailoringSuggestionStatus.PENDING,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ('-created_at', '-pk')
        indexes = [
            models.Index(fields=('user', 'status', '-created_at')),
            models.Index(fields=('resume', 'status', '-created_at')),
        ]


class CareerCoachingSession(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='career_coaching_sessions',
    )
    question = models.TextField()
    answer = models.TextField(blank=True)
    context_snapshot = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-created_at', '-pk')


class InterviewQuestionSet(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='interview_question_sets',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='interview_question_sets',
    )
    target_role = models.CharField(max_length=240)
    company = models.CharField(max_length=240, blank=True)
    interview_type = models.CharField(max_length=40)
    difficulty = models.CharField(max_length=20)
    questions = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-created_at', '-pk')


class InterviewSession(models.Model):
    class Status(models.TextChoices):
        IN_PROGRESS = 'in_progress', 'In progress'
        COMPLETED = 'completed', 'Completed'
        ENDED = 'ended', 'Ended'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='interview_sessions',
    )
    question_set = models.ForeignKey(
        InterviewQuestionSet,
        on_delete=models.CASCADE,
        related_name='sessions',
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.IN_PROGRESS,
    )
    current_question_index = models.PositiveIntegerField(default=0)
    overall_score = models.PositiveIntegerField(null=True, blank=True)
    strengths = models.JSONField(default=list, blank=True)
    weaknesses = models.JSONField(default=list, blank=True)
    recommended_topics = models.JSONField(default=list, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ('-started_at', '-pk')


class InterviewResponse(models.Model):
    session = models.ForeignKey(
        InterviewSession,
        on_delete=models.CASCADE,
        related_name='responses',
    )
    question_index = models.PositiveIntegerField()
    question = models.TextField()
    answer = models.TextField()
    evaluation = models.JSONField(default=dict)
    score = models.PositiveIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('question_index', 'pk')
        constraints = [
            models.UniqueConstraint(
                fields=('session', 'question_index'),
                name='unique_interview_response_index',
            ),
        ]


class LearningRoadmap(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='learning_roadmaps',
    )
    target_role = models.CharField(max_length=240)
    title = models.CharField(max_length=240)
    items = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ('-updated_at', '-pk')
