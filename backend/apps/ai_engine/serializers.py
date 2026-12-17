from rest_framework import serializers

from .models import (
    CareerCoachingSession,
    InterviewQuestionSet,
    InterviewResponse,
    InterviewSession,
    JobDescriptionAnalysis,
    LearningRoadmap,
    TailoringSuggestion,
)


class ResumeAssistantRequestSerializer(serializers.Serializer):
    section = serializers.ChoiceField(
        choices=('professional_summary', 'experience', 'project'),
    )
    field_name = serializers.CharField(max_length=32)
    record_id = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )
    source_text = serializers.CharField(
        max_length=5000,
        allow_blank=True,
        trim_whitespace=False,
    )

    def validate(self, attrs):
        resume = self.context['resume']
        section = attrs['section']
        field_name = attrs['field_name']
        record_id = attrs.get('record_id')

        if section == 'professional_summary':
            if field_name != 'professional_summary' or record_id is not None:
                raise serializers.ValidationError(
                    'The professional summary target is invalid.'
                )
            return attrs

        allowed_fields = {
            'experience': {'responsibilities', 'achievements'},
            'project': {'description'},
        }
        if field_name not in allowed_fields[section] or record_id is None:
            raise serializers.ValidationError(
                'The requested resume field is not supported.'
            )

        related_records = {
            'experience': resume.experience_records,
            'project': resume.project_records,
        }
        if not related_records[section].filter(pk=record_id).exists():
            raise serializers.ValidationError(
                {'record_id': 'The resume record was not found.'}
            )
        return attrs


class ResumeAssistantOutputSerializer(serializers.Serializer):
    suggested_text = serializers.CharField(
        max_length=5000,
        allow_blank=False,
        trim_whitespace=False,
    )
    rationale = serializers.CharField(
        max_length=500,
        allow_blank=False,
        trim_whitespace=False,
    )

    def to_internal_value(self, data):
        expected_fields = {'suggested_text', 'rationale'}
        if not isinstance(data, dict) or set(data) != expected_fields:
            raise serializers.ValidationError(
                {
                    'response': (
                        'The AI response must contain only suggested_text and rationale.'
                    )
                }
            )
        return super().to_internal_value(data)


class ResumeAIBaseRequestSerializer(serializers.Serializer):
    resume_id = serializers.IntegerField(min_value=1)

    def to_internal_value(self, data):
        if not isinstance(data, dict):
            raise serializers.ValidationError({'request': 'Expected a JSON object.'})
        if set(data) - set(self.fields):
            raise serializers.ValidationError({'request': 'Unsupported request fields.'})
        return super().to_internal_value(data)


class ResumeSummaryImprovementRequestSerializer(ResumeAIBaseRequestSerializer):
    source_text = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=3000,
        trim_whitespace=False,
    )


class ResumeTextRequestSerializer(ResumeAIBaseRequestSerializer):
    source_text = serializers.CharField(
        max_length=5000,
        allow_blank=False,
        trim_whitespace=False,
    )


class ResumeBulletRewriteRequestSerializer(ResumeTextRequestSerializer):
    section = serializers.ChoiceField(choices=('experience', 'project'))
    field_name = serializers.ChoiceField(
        choices=('responsibilities', 'achievements', 'description'),
    )
    record_id = serializers.IntegerField(min_value=1)


class ResumeProjectDescriptionRequestSerializer(ResumeAIBaseRequestSerializer):
    record_id = serializers.IntegerField(min_value=1)
    functionality = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=3000,
        trim_whitespace=False,
    )


class ResumeOutputQuestionsSerializer(serializers.ListField):
    child = serializers.CharField(max_length=300, trim_whitespace=True)
    max_length = 10


class StrictResumeOutputSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if not isinstance(data, dict):
            raise serializers.ValidationError({'response': 'Expected a JSON object.'})
        unexpected = set(data) - set(self.fields)
        if unexpected:
            raise serializers.ValidationError(
                {'response': 'The AI response contained unsupported fields.'}
            )
        return super().to_internal_value(data)


class ResumeSummaryOutputSerializer(StrictResumeOutputSerializer):
    summary = serializers.CharField(max_length=3000, allow_blank=False)
    short_summary = serializers.CharField(max_length=1000, allow_blank=False)
    detailed_summary = serializers.CharField(max_length=3000, allow_blank=False)
    needs_more_information = ResumeOutputQuestionsSerializer(required=False, default=list)


class ResumeTextOutputSerializer(StrictResumeOutputSerializer):
    suggested_text = serializers.CharField(max_length=5000, allow_blank=False)
    rationale = serializers.CharField(max_length=500)
    needs_more_information = ResumeOutputQuestionsSerializer(required=False, default=list)


class ResumeBulletOutputSerializer(StrictResumeOutputSerializer):
    alternatives = serializers.ListField(
        child=serializers.CharField(max_length=500, allow_blank=False),
        min_length=1,
        max_length=3,
    )
    needs_more_information = ResumeOutputQuestionsSerializer(required=False, default=list)


class ResumeSkillSuggestionSerializer(StrictResumeOutputSerializer):
    skill_name = serializers.CharField(max_length=100)
    category = serializers.CharField(max_length=80)
    reason = serializers.CharField(max_length=500)
    supporting_context = serializers.CharField(max_length=500)


class ResumeSkillsOutputSerializer(StrictResumeOutputSerializer):
    existing_skills = serializers.ListField(
        child=serializers.CharField(max_length=100),
        max_length=100,
    )
    suggestions = serializers.ListField(
        child=ResumeSkillSuggestionSerializer(),
        max_length=10,
    )


class ResumeReviewFindingSerializer(StrictResumeOutputSerializer):
    section = serializers.CharField(max_length=80)
    field_name = serializers.CharField(max_length=32, allow_blank=True)
    record_id = serializers.IntegerField(allow_null=True, min_value=1)
    priority = serializers.ChoiceField(choices=('high', 'medium', 'low'))
    issue = serializers.CharField(max_length=500)
    original_text = serializers.CharField(max_length=1000, allow_blank=True)
    suggestion = serializers.CharField(max_length=1000, allow_blank=True)
    rationale = serializers.CharField(max_length=500)
    needs_more_information = ResumeOutputQuestionsSerializer(required=False, default=list)


class ResumeReviewOutputSerializer(StrictResumeOutputSerializer):
    findings = serializers.ListField(
        child=ResumeReviewFindingSerializer(),
        max_length=20,
    )
    needs_more_information = ResumeOutputQuestionsSerializer(required=False, default=list)


class JobDescriptionAnalysisSerializer(serializers.Serializer):
    resume_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    title = serializers.CharField(required=False, allow_blank=True, max_length=240)
    company = serializers.CharField(required=False, allow_blank=True, max_length=240)
    job_description = serializers.CharField(
        min_length=30,
        max_length=50000,
        trim_whitespace=True,
        allow_blank=False,
    )


class JobDescriptionAnalysisOutputSerializer(serializers.ModelSerializer):
    class Meta:
        model = JobDescriptionAnalysis
        fields = (
            'id',
            'resume',
            'title',
            'company',
            'job_description',
            'extracted',
            'match_result',
            'created_at',
            'updated_at',
        )
        read_only_fields = fields


class TailoringSuggestionOutputSerializer(serializers.ModelSerializer):
    class Meta:
        model = TailoringSuggestion
        fields = (
            'id',
            'analysis',
            'section',
            'field_name',
            'related_record_id',
            'original_value',
            'proposed_value',
            'rationale',
            'related_keywords',
            'status',
            'created_at',
            'resolved_at',
        )
        read_only_fields = fields


class CareerGuidanceSerializer(serializers.Serializer):
    question = serializers.CharField(min_length=3, max_length=5000)
    resume_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)


class CareerCoachingSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = CareerCoachingSession
        fields = ('id', 'question', 'answer', 'context_snapshot', 'created_at')
        read_only_fields = fields


class InterviewQuestionSetSerializer(serializers.ModelSerializer):
    class Meta:
        model = InterviewQuestionSet
        fields = ('id', 'resume', 'target_role', 'company', 'interview_type',
                  'difficulty', 'questions', 'created_at')
        read_only_fields = fields


class GenerateInterviewQuestionsSerializer(serializers.Serializer):
    target_role = serializers.CharField(min_length=2, max_length=240)
    company = serializers.CharField(required=False, allow_blank=True, max_length=240)
    interview_type = serializers.ChoiceField(
        choices=('technical', 'hr', 'behavioral', 'project', 'role_specific', 'fresher')
    )
    difficulty = serializers.ChoiceField(choices=('beginner', 'intermediate', 'advanced'))
    resume_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    job_description = serializers.CharField(required=False, allow_blank=True, max_length=50000)


class InterviewResponseSerializer(serializers.ModelSerializer):
    class Meta:
        model = InterviewResponse
        fields = ('id', 'question_index', 'question', 'answer', 'evaluation', 'score', 'created_at')
        read_only_fields = fields


class InterviewSessionSerializer(serializers.ModelSerializer):
    responses = InterviewResponseSerializer(many=True, read_only=True)

    class Meta:
        model = InterviewSession
        fields = ('id', 'question_set', 'status', 'current_question_index',
                  'overall_score', 'strengths', 'weaknesses', 'recommended_topics',
                  'started_at', 'completed_at', 'responses')
        read_only_fields = fields


class SubmitInterviewAnswerSerializer(serializers.Serializer):
    answer = serializers.CharField(min_length=1, max_length=10000)


class LearningRoadmapSerializer(serializers.ModelSerializer):
    class Meta:
        model = LearningRoadmap
        fields = ('id', 'target_role', 'title', 'items', 'created_at', 'updated_at')
        read_only_fields = fields


class LearningRoadmapRequestSerializer(serializers.Serializer):
    target_role = serializers.CharField(min_length=2, max_length=240)


class LearningProgressSerializer(serializers.Serializer):
    item_index = serializers.IntegerField(min_value=0)
    status = serializers.ChoiceField(choices=('not_started', 'started', 'completed'))


class ApplicationQuestionSerializer(serializers.Serializer):
    question = serializers.CharField(min_length=3, max_length=3000)
    resume_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    job_description = serializers.CharField(required=False, allow_blank=True, max_length=50000)
