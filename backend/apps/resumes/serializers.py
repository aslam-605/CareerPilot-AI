from rest_framework import serializers

from .models import (
    Resume,
    ResumeCertification,
    ResumeCustomSection,
    ResumeEducation,
    ResumeExperience,
    ResumeProject,
    ResumeSkill,
    ResumeTemplate,
    ResumeStatus,
    ResumeVersion,
    ResumeVersionSource,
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


class ResumeEducationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ResumeEducation
        exclude = ('resume',)
        read_only_fields = ('id',)

    def validate(self, attrs):
        return validate_period(attrs, self.instance, 'currently_studying')


class ResumeExperienceSerializer(serializers.ModelSerializer):
    class Meta:
        model = ResumeExperience
        exclude = ('resume',)
        read_only_fields = ('id',)

    def validate(self, attrs):
        return validate_period(attrs, self.instance, 'currently_working')


class ResumeProjectSerializer(serializers.ModelSerializer):
    technologies = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
    )

    class Meta:
        model = ResumeProject
        exclude = ('resume',)
        read_only_fields = ('id',)

    def validate(self, attrs):
        return validate_period(attrs, self.instance)


class ResumeSkillSerializer(serializers.ModelSerializer):
    class Meta:
        model = ResumeSkill
        exclude = ('resume',)
        read_only_fields = ('id',)


class ResumeCertificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ResumeCertification
        exclude = ('resume',)
        read_only_fields = ('id',)


class ResumeSectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ResumeCustomSection
        exclude = ('resume',)
        read_only_fields = ('id',)

    def validate_content(self, value):
        if not isinstance(value, (list, dict)):
            raise serializers.ValidationError('Section content must be a list or object.')
        return value


class ResumeListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Resume
        fields = (
            'id',
            'title',
            'target_job_title',
            'target_company',
            'template',
            'summary',
            'is_primary',
            'status',
            'full_name',
            'professional_title',
            'updated_at',
            'created_at',
        )
        read_only_fields = fields


class ResumeSerializer(serializers.ModelSerializer):
    education = ResumeEducationSerializer(
        source='education_records',
        many=True,
        read_only=True,
    )
    experience = ResumeExperienceSerializer(
        source='experience_records',
        many=True,
        read_only=True,
    )
    projects = ResumeProjectSerializer(
        source='project_records',
        many=True,
        read_only=True,
    )
    skills = ResumeSkillSerializer(source='skill_records', many=True, read_only=True)
    certifications = ResumeCertificationSerializer(
        source='certification_records',
        many=True,
        read_only=True,
    )
    custom_sections = ResumeSectionSerializer(many=True, read_only=True)

    class Meta:
        model = Resume
        exclude = ('user',)
        read_only_fields = (
            'id',
            'profile_imported_at',
            'created_at',
            'updated_at',
            'education',
            'experience',
            'projects',
            'skills',
            'certifications',
            'custom_sections',
        )

    def validate_template(self, value):
        if value not in ResumeTemplate.values:
            raise serializers.ValidationError('Select a supported resume template.')
        return value

    def validate_status(self, value):
        if value not in ResumeStatus.values:
            raise serializers.ValidationError('Select a valid resume status.')
        return value


class ResumeVersionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ResumeVersion
        fields = (
            'id',
            'version_number',
            'content_snapshot',
            'source',
            'change_description',
            'created_at',
        )
        read_only_fields = fields


class CreateResumeVersionSerializer(serializers.Serializer):
    source = serializers.ChoiceField(
        choices=(ResumeVersionSource.MANUAL_SAVE,),
        required=False,
        default=ResumeVersionSource.MANUAL_SAVE,
    )
    change_description = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default='Resume updated.',
    )


class ProfileImportSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=('fill_empty', 'replace'))
    confirm_replace = serializers.BooleanField(required=False, default=False)


class DuplicateResumeSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=160, required=False, allow_blank=False)
