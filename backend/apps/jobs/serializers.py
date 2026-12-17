from rest_framework import serializers

from .models import (
    JobListing,
    JobMatchAnalysis,
    SavedJob,
)


class JobListingSerializer(serializers.ModelSerializer):
    class Meta:
        model = JobListing
        fields = '__all__'
        read_only_fields = tuple(field.name for field in JobListing._meta.fields)


class SavedJobSerializer(serializers.ModelSerializer):
    job = JobListingSerializer(read_only=True)

    class Meta:
        model = SavedJob
        fields = ('id', 'job', 'resume', 'created_at')
        read_only_fields = ('id', 'job', 'created_at')


class JobMatchAnalysisSerializer(serializers.ModelSerializer):
    job = JobListingSerializer(read_only=True)

    class Meta:
        model = JobMatchAnalysis
        fields = ('id', 'job', 'resume', 'result', 'created_at')
        read_only_fields = ('id', 'job', 'resume', 'result', 'created_at')


class JobMatchRequestSerializer(serializers.Serializer):
    resume_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
