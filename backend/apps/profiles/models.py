from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q


class EmploymentType(models.TextChoices):
    FULL_TIME = 'full_time', 'Full-time'
    PART_TIME = 'part_time', 'Part-time'
    CONTRACT = 'contract', 'Contract'
    INTERNSHIP = 'internship', 'Internship'
    FREELANCE = 'freelance', 'Freelance'
    TEMPORARY = 'temporary', 'Temporary'
    OTHER = 'other', 'Other'


class WorkMode(models.TextChoices):
    ONSITE = 'onsite', 'On-site'
    HYBRID = 'hybrid', 'Hybrid'
    REMOTE = 'remote', 'Remote'
    FLEXIBLE = 'flexible', 'Flexible'


class ProficiencyLevel(models.TextChoices):
    BEGINNER = 'beginner', 'Beginner'
    INTERMEDIATE = 'intermediate', 'Intermediate'
    ADVANCED = 'advanced', 'Advanced'
    EXPERT = 'expert', 'Expert'


class UserProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='profile',
    )
    full_name = models.CharField(max_length=180, blank=True)
    phone_number = models.CharField(max_length=32, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    headline = models.CharField(max_length=240, blank=True)
    professional_summary = models.TextField(blank=True)
    current_location = models.CharField(max_length=160, blank=True)
    preferred_locations = models.JSONField(default=list, blank=True)
    profile_photo = models.URLField(max_length=500, blank=True)
    linkedin_url = models.URLField(max_length=500, blank=True)
    github_url = models.URLField(max_length=500, blank=True)
    portfolio_url = models.URLField(max_length=500, blank=True)
    is_fresher = models.BooleanField(default=False)
    no_certifications_yet = models.BooleanField(default=False)
    onboarding_completed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.full_name or f'Profile for user {self.user_id}'


class Education(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='education_records',
    )
    institution = models.CharField(max_length=180)
    degree = models.CharField(max_length=120)
    field_of_study = models.CharField(max_length=120)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    currently_studying = models.BooleanField(default=False)
    grade = models.CharField(max_length=80, blank=True)
    description = models.TextField(blank=True)

    class Meta:
        ordering = ('-start_date', 'institution')
        constraints = [
            models.CheckConstraint(
                condition=Q(end_date__isnull=True) | Q(end_date__gte=F('start_date')),
                name='education_end_after_start',
            ),
            models.CheckConstraint(
                condition=Q(currently_studying=False) | Q(end_date__isnull=True),
                name='current_education_has_no_end',
            ),
            models.UniqueConstraint(
                fields=('user', 'institution', 'degree', 'field_of_study', 'start_date'),
                name='unique_user_education',
            ),
        ]
        indexes = [models.Index(fields=('user', 'start_date'))]

    def __str__(self):
        return f'{self.degree} at {self.institution}'


class Experience(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='experiences',
    )
    company_name = models.CharField(max_length=180)
    job_title = models.CharField(max_length=160)
    employment_type = models.CharField(max_length=20, choices=EmploymentType.choices)
    location = models.CharField(max_length=160, blank=True)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    currently_working = models.BooleanField(default=False)
    description = models.TextField()
    technologies_used = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ('-start_date', 'company_name')
        constraints = [
            models.CheckConstraint(
                condition=Q(end_date__isnull=True) | Q(end_date__gte=F('start_date')),
                name='experience_end_after_start',
            ),
            models.CheckConstraint(
                condition=Q(currently_working=False) | Q(end_date__isnull=True),
                name='current_experience_has_no_end',
            ),
            models.UniqueConstraint(
                fields=('user', 'company_name', 'job_title', 'start_date'),
                name='unique_user_experience',
            ),
        ]
        indexes = [models.Index(fields=('user', 'start_date'))]

    def __str__(self):
        return f'{self.job_title} at {self.company_name}'


class Skill(models.Model):
    class Category(models.TextChoices):
        PROGRAMMING_LANGUAGE = 'programming_language', 'Programming language'
        FRAMEWORK = 'framework', 'Framework'
        DATABASE = 'database', 'Database'
        CLOUD = 'cloud', 'Cloud'
        AI_ML = 'ai_ml', 'AI / ML'
        TOOL = 'tool', 'Tool'
        SOFT_SKILL = 'soft_skill', 'Soft skill'
        OTHER = 'other', 'Other'

    name = models.CharField(max_length=100)
    normalized_name = models.CharField(max_length=100, unique=True, editable=False)
    category = models.CharField(
        max_length=32,
        choices=Category.choices,
        default=Category.OTHER,
    )

    class Meta:
        ordering = ('name',)

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        self.normalized_name = self.name.casefold()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class UserSkill(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='user_skills',
    )
    skill = models.ForeignKey(
        Skill,
        on_delete=models.PROTECT,
        related_name='user_skills',
    )
    proficiency_level = models.CharField(
        max_length=20,
        choices=ProficiencyLevel.choices,
    )
    years_of_experience = models.DecimalField(
        max_digits=4,
        decimal_places=1,
        null=True,
        blank=True,
        validators=[MinValueValidator(0), MaxValueValidator(80)],
    )

    class Meta:
        ordering = ('skill__name',)
        constraints = [
            models.UniqueConstraint(
                fields=('user', 'skill'),
                name='unique_user_skill',
            ),
            models.CheckConstraint(
                condition=Q(years_of_experience__isnull=True)
                | Q(years_of_experience__gte=0),
                name='user_skill_years_nonnegative',
            ),
        ]
        indexes = [models.Index(fields=('user', 'proficiency_level'))]

    def __str__(self):
        return f'{self.skill.name} for user {self.user_id}'


class Project(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='projects',
    )
    title = models.CharField(max_length=200)
    description = models.TextField()
    technologies_used = models.JSONField(default=list, blank=True)
    project_url = models.URLField(max_length=500, blank=True)
    github_url = models.URLField(max_length=500, blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ('-start_date', 'title')
        constraints = [
            models.CheckConstraint(
                condition=Q(start_date__isnull=True)
                | Q(end_date__isnull=True)
                | Q(end_date__gte=F('start_date')),
                name='project_end_after_start',
            ),
            models.UniqueConstraint(
                fields=('user', 'title', 'start_date'),
                name='unique_user_project_start',
            ),
        ]
        indexes = [models.Index(fields=('user', 'start_date'))]

    def __str__(self):
        return self.title


class Certification(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='certifications',
    )
    name = models.CharField(max_length=200)
    issuing_organization = models.CharField(max_length=180)
    issue_date = models.DateField()
    expiry_date = models.DateField(null=True, blank=True)
    credential_url = models.URLField(max_length=500, blank=True)

    class Meta:
        ordering = ('-issue_date', 'name')
        constraints = [
            models.CheckConstraint(
                condition=Q(expiry_date__isnull=True)
                | Q(expiry_date__gte=F('issue_date')),
                name='cert_expiry_after_issue',
            ),
            models.UniqueConstraint(
                fields=('user', 'name', 'issuing_organization', 'issue_date'),
                name='unique_user_certification',
            ),
        ]
        indexes = [models.Index(fields=('user', 'issue_date'))]

    def __str__(self):
        return self.name


class CareerPreference(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='career_preference',
    )
    preferred_job_roles = models.JSONField(default=list, blank=True)
    preferred_locations = models.JSONField(default=list, blank=True)
    preferred_work_mode = models.CharField(
        max_length=20,
        choices=WorkMode.choices,
        blank=True,
    )
    preferred_employment_type = models.CharField(
        max_length=20,
        choices=EmploymentType.choices,
        blank=True,
    )
    expected_salary_min = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
    )
    expected_salary_max = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
    )

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(expected_salary_min__isnull=True)
                | Q(expected_salary_max__isnull=True)
                | Q(expected_salary_max__gte=F('expected_salary_min')),
                name='preference_salary_max_gte_min',
            ),
        ]

    def __str__(self):
        return f'Career preferences for user {self.user_id}'


class CareerGoal(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='career_goal',
    )
    short_term_goal = models.TextField(blank=True)
    long_term_goal = models.TextField(blank=True)
    target_role = models.CharField(max_length=160, blank=True)
    target_industry = models.CharField(max_length=160, blank=True)
    target_completion_date = models.DateField(null=True, blank=True)

    def __str__(self):
        return f'Career goals for user {self.user_id}'
