from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers

from .models import (
    CareerGoal,
    CareerPreference,
    Certification,
    Education,
    EmploymentType,
    Experience,
    Project,
    Skill,
    UserProfile,
    UserSkill,
)


def validate_period(attrs, instance, current_field=None):
    start_date = attrs.get('start_date', getattr(instance, 'start_date', None))
    end_date = attrs.get('end_date', getattr(instance, 'end_date', None))

    if start_date and end_date and end_date < start_date:
        raise serializers.ValidationError(
            {'end_date': 'The end date must be on or after the start date.'}
        )

    if current_field:
        current = attrs.get(current_field, getattr(instance, current_field, False))
        if current and end_date:
            raise serializers.ValidationError(
                {'end_date': 'Clear the end date while this record is current.'}
            )

    return attrs


class UserProfileSerializer(serializers.ModelSerializer):
    preferred_locations = serializers.ListField(
        child=serializers.CharField(max_length=160),
        required=False,
    )

    class Meta:
        model = UserProfile
        fields = (
            'id',
            'user',
            'full_name',
            'phone_number',
            'date_of_birth',
            'headline',
            'professional_summary',
            'current_location',
            'preferred_locations',
            'profile_photo',
            'linkedin_url',
            'github_url',
            'portfolio_url',
            'is_fresher',
            'no_certifications_yet',
            'onboarding_completed',
            'created_at',
            'updated_at',
        )
        read_only_fields = (
            'id',
            'user',
            'onboarding_completed',
            'created_at',
            'updated_at',
        )

    def validate_date_of_birth(self, value):
        if value and value > timezone.localdate():
            raise serializers.ValidationError('Date of birth cannot be in the future.')
        return value

    def validate(self, attrs):
        user = self.instance.user if self.instance else self.context['request'].user
        is_fresher = attrs.get(
            'is_fresher',
            self.instance.is_fresher if self.instance else False,
        )
        no_certifications_yet = attrs.get(
            'no_certifications_yet',
            self.instance.no_certifications_yet if self.instance else False,
        )

        if is_fresher and user.experiences.exists():
            raise serializers.ValidationError(
                {'is_fresher': 'Remove the fresher selection while experience records exist.'}
            )
        if no_certifications_yet and user.certifications.exists():
            raise serializers.ValidationError(
                {
                    'no_certifications_yet':
                    'Remove this selection while certification records exist.'
                }
            )
        return attrs


class EducationSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Education
        fields = (
            'id',
            'user',
            'institution',
            'degree',
            'field_of_study',
            'start_date',
            'end_date',
            'currently_studying',
            'grade',
            'description',
        )
        read_only_fields = ('id', 'user')

    def validate(self, attrs):
        return validate_period(attrs, self.instance, 'currently_studying')


class ExperienceSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(read_only=True)
    technologies_used = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
    )

    class Meta:
        model = Experience
        fields = (
            'id',
            'user',
            'company_name',
            'job_title',
            'employment_type',
            'location',
            'start_date',
            'end_date',
            'currently_working',
            'description',
            'technologies_used',
        )
        read_only_fields = ('id', 'user')

    def validate(self, attrs):
        return validate_period(attrs, self.instance, 'currently_working')


class UserSkillSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(read_only=True)
    name = serializers.CharField(max_length=100, required=False)
    category = serializers.ChoiceField(
        choices=Skill.Category.choices,
        required=False,
    )

    class Meta:
        model = UserSkill
        fields = (
            'id',
            'user',
            'name',
            'category',
            'proficiency_level',
            'years_of_experience',
        )
        read_only_fields = ('id', 'user')

    def validate(self, attrs):
        name = attrs.get('name', self.instance.skill.name if self.instance else '')
        category = attrs.get(
            'category',
            self.instance.skill.category if self.instance else None,
        )
        normalized_name = name.strip().casefold()

        if not normalized_name:
            raise serializers.ValidationError({'name': 'A skill name is required.'})

        skill = Skill.objects.filter(normalized_name=normalized_name).first()
        if skill and category and skill.category != category:
            raise serializers.ValidationError(
                {'category': 'This skill already exists in a different category.'}
            )
        if skill is None and not category:
            raise serializers.ValidationError(
                {'category': 'A category is required for a new skill.'}
            )

        if skill:
            user_skills = self.context['request'].user.user_skills.filter(skill=skill)
            if self.instance:
                user_skills = user_skills.exclude(pk=self.instance.pk)
            if user_skills.exists():
                raise serializers.ValidationError(
                    {'name': 'You have already added this skill.'}
                )

        attrs['_skill_name'] = name.strip()
        attrs['_skill_category'] = category or skill.category
        return attrs

    def create(self, validated_data):
        skill_name = validated_data.pop('_skill_name')
        category = validated_data.pop('_skill_category')
        user = validated_data.pop('user')
        validated_data.pop('name', None)
        validated_data.pop('category', None)

        try:
            with transaction.atomic():
                skill, _ = Skill.objects.get_or_create(
                    normalized_name=skill_name.casefold(),
                    defaults={'name': skill_name, 'category': category},
                )
                if skill.category != category:
                    raise serializers.ValidationError(
                        {'category': 'This skill already exists in a different category.'}
                    )
                return UserSkill.objects.create(
                    user=user,
                    skill=skill,
                    **validated_data,
                )
        except IntegrityError as exc:
            skill = Skill.objects.filter(normalized_name=skill_name.casefold()).first()
            if skill and skill.category == category and UserSkill.objects.filter(
                user=user,
                skill=skill,
            ).exists():
                raise serializers.ValidationError(
                    {'name': 'You have already added this skill.'}
                ) from exc
            raise

    def update(self, instance, validated_data):
        skill_name = validated_data.pop('_skill_name', instance.skill.name)
        category = validated_data.pop('_skill_category', instance.skill.category)
        validated_data.pop('name', None)
        validated_data.pop('category', None)

        try:
            with transaction.atomic():
                skill, _ = Skill.objects.get_or_create(
                    normalized_name=skill_name.casefold(),
                    defaults={'name': skill_name, 'category': category},
                )
                if skill.category != category:
                    raise serializers.ValidationError(
                        {'category': 'This skill already exists in a different category.'}
                    )
                if instance.user.user_skills.filter(skill=skill).exclude(
                    pk=instance.pk
                ).exists():
                    raise serializers.ValidationError(
                        {'name': 'You have already added this skill.'}
                    )

                instance.skill = skill
                for field, value in validated_data.items():
                    setattr(instance, field, value)
                instance.save()
                return instance
        except IntegrityError as exc:
            skill = Skill.objects.filter(normalized_name=skill_name.casefold()).first()
            if skill and instance.user.user_skills.filter(skill=skill).exclude(
                pk=instance.pk
            ).exists():
                raise serializers.ValidationError(
                    {'name': 'You have already added this skill.'}
                ) from exc
            raise


class ProjectSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(read_only=True)
    technologies_used = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
    )

    class Meta:
        model = Project
        fields = (
            'id',
            'user',
            'title',
            'description',
            'technologies_used',
            'project_url',
            'github_url',
            'start_date',
            'end_date',
        )
        read_only_fields = ('id', 'user')

    def validate(self, attrs):
        return validate_period(attrs, self.instance)


class CertificationSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Certification
        fields = (
            'id',
            'user',
            'name',
            'issuing_organization',
            'issue_date',
            'expiry_date',
            'credential_url',
        )
        read_only_fields = ('id', 'user')

    def validate(self, attrs):
        issue_date = attrs.get(
            'issue_date',
            self.instance.issue_date if self.instance else None,
        )
        expiry_date = attrs.get(
            'expiry_date',
            self.instance.expiry_date if self.instance else None,
        )
        if issue_date and expiry_date and expiry_date < issue_date:
            raise serializers.ValidationError(
                {'expiry_date': 'Expiry date must be on or after the issue date.'}
            )
        return attrs


class CareerPreferenceSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(read_only=True)
    preferred_job_roles = serializers.ListField(
        child=serializers.CharField(max_length=160),
        required=False,
    )
    preferred_locations = serializers.ListField(
        child=serializers.CharField(max_length=160),
        required=False,
    )

    class Meta:
        model = CareerPreference
        fields = (
            'id',
            'user',
            'preferred_job_roles',
            'preferred_locations',
            'preferred_work_mode',
            'preferred_employment_type',
            'expected_salary_min',
            'expected_salary_max',
        )
        read_only_fields = ('id', 'user')

    def validate(self, attrs):
        minimum = attrs.get(
            'expected_salary_min',
            self.instance.expected_salary_min if self.instance else None,
        )
        maximum = attrs.get(
            'expected_salary_max',
            self.instance.expected_salary_max if self.instance else None,
        )
        if minimum is not None and maximum is not None and maximum < minimum:
            raise serializers.ValidationError(
                {'expected_salary_max': 'Maximum salary must be at least the minimum.'}
            )
        return attrs


class CareerGoalSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = CareerGoal
        fields = (
            'id',
            'user',
            'short_term_goal',
            'long_term_goal',
            'target_role',
            'target_industry',
            'target_completion_date',
        )
        read_only_fields = ('id', 'user')
