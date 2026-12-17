from django.utils import timezone
from rest_framework import serializers

from apps.jobs.models import JobListing, SavedJob
from apps.resumes.models import Resume

from .models import Application, ApplicationStatus


class ApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Application
        fields = '__all__'
        read_only_fields = (
            'id',
            'user',
            'submission_confirmed',
            'submission_confirmed_at',
            'created_at',
            'updated_at',
        )

    def validate_status(self, value):
        if value not in ApplicationStatus.values:
            raise serializers.ValidationError('Invalid application status.')
        return value

    def validate(self, attrs):
        request = self.context['request']
        resume = attrs.get('resume', getattr(self.instance, 'resume', None))
        saved_job = attrs.get('saved_job', getattr(self.instance, 'saved_job', None))
        job = attrs.get('job', getattr(self.instance, 'job', None))
        if resume is not None and resume.user_id != request.user.pk:
            raise serializers.ValidationError({'resume': 'The resume was not found.'})
        if saved_job is not None and saved_job.user_id != request.user.pk:
            raise serializers.ValidationError({'saved_job': 'The saved job was not found.'})
        if job is not None and job.pk is None:
            raise serializers.ValidationError({'job': 'The job was not found.'})
        return attrs


class ApplicationStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ApplicationStatus.choices)
    confirm_submission = serializers.BooleanField(required=False, default=False)


class ApplicationCreateFromJobSerializer(serializers.Serializer):
    job_id = serializers.IntegerField(min_value=1)
    resume_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)


class ExtensionConnectSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(trim_whitespace=False)
