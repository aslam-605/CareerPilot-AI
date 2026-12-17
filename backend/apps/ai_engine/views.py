import logging
import time

from django.conf import settings
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView
from rest_framework.exceptions import AuthenticationFailed, NotFound
from django.db import transaction
from django.core.cache import cache
from django.utils import timezone

from apps.resumes.models import Resume

from .providers import (
    AIProviderConfigurationError,
    AIProviderError,
    get_chat_provider,
)
from .providers.demo import DEMO_TIMESTAMP
from .serializers import (
    ResumeAIBaseRequestSerializer,
    ResumeBulletRewriteRequestSerializer,
    ResumeProjectDescriptionRequestSerializer,
    ResumeSummaryImprovementRequestSerializer,
    ResumeTextRequestSerializer,
    JobDescriptionAnalysisSerializer,
    JobDescriptionAnalysisOutputSerializer,
    TailoringSuggestionOutputSerializer,
    CareerGuidanceSerializer,
    CareerCoachingSessionSerializer,
    GenerateInterviewQuestionsSerializer,
    InterviewQuestionSetSerializer,
    InterviewSessionSerializer,
    SubmitInterviewAnswerSerializer,
    LearningRoadmapSerializer,
    LearningRoadmapRequestSerializer,
    LearningProgressSerializer,
    ApplicationQuestionSerializer,
)
from .services.resume_ai_service import run_resume_ai_feature
from .services.usage import record_ai_usage
from .models import (
    CareerCoachingSession,
    InterviewQuestionSet,
    InterviewSession,
    JobDescriptionAnalysis,
    LearningRoadmap,
    TailoringSuggestion,
    TailoringSuggestionStatus,
)
from .services.resume_matching import (
    analyze_job_description,
    create_tailoring_suggestions,
    resolve_tailoring_suggestion,
)
from .services.career_coaching import (
    application_question_answer,
    complete_interview,
    create_guidance,
    generate_question_set,
    generate_roadmap,
    start_mock_interview,
    submit_interview_answer,
    update_roadmap_progress,
)


logger = logging.getLogger(__name__)


def demo_success(data, message):
    return Response({
        'success': True,
        'mode': 'demo',
        'response_type': 'sample',
        'message': message,
        'data': data,
    })


def demo_action_blocked():
    return Response(
        {
            'success': False,
            'message': (
                'Sample demo output cannot be accepted, saved or recorded as '
                'real user data.'
            ),
            'error': {'code': 'demo_sample_read_only'},
        },
        status=409,
    )


class AIRequestThrottle(UserRateThrottle):
    scope = 'resume_assistant'


class ResumeAIFeatureView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AIRequestThrottle]
    feature = ''
    serializer_class = ResumeAIBaseRequestSerializer

    def get_resume(self, request, resume_id):
        return get_object_or_404(
            Resume.objects.filter(user=request.user).prefetch_related(
                'education_records',
                'experience_records',
                'project_records',
                'skill_records',
                'certification_records',
            ),
            pk=resume_id,
        )

    def validate_resume_targets(self, resume, data):
        if self.feature == 'rewrite_bullets':
            field_map = {
                'experience': {'responsibilities', 'achievements'},
                'project': {'description'},
            }
            if data['field_name'] not in field_map[data['section']]:
                raise serializers.ValidationError(
                    {'field_name': 'This field does not belong to the selected section.'}
                )
            related_records = {
                'experience': resume.experience_records,
                'project': resume.project_records,
            }
            if not related_records[data['section']].filter(
                pk=data['record_id']
            ).exists():
                raise serializers.ValidationError(
                    {'record_id': 'The resume record was not found.'}
                )
        elif self.feature == 'generate_project_description':
            if not resume.project_records.filter(pk=data['record_id']).exists():
                raise serializers.ValidationError(
                    {'record_id': 'The resume project was not found.'}
                )

    def post(self, request):
        request_serializer = self.serializer_class(data=request.data)
        request_serializer.is_valid(raise_exception=True)
        request_data = request_serializer.validated_data
        resume = self.get_resume(request, request_data['resume_id'])
        self.validate_resume_targets(resume, request_data)
        started_at = time.monotonic()

        try:
            output, provider_result = run_resume_ai_feature(
                request.user,
                resume,
                self.feature,
                request_data,
            )
        except AIProviderError as exc:
            if not settings.AI_DEMO_MODE:
                record_ai_usage(
                    user=request.user,
                    resume=resume,
                    feature=self.feature,
                    started_at=started_at,
                    provider_result=exc.provider_result,
                    error=exc,
                )
            logger.warning(
                'Resume AI feature failed (feature=%s, code=%s).',
                self.feature,
                exc.code,
            )
            return Response(
                {
                    'success': False,
                    'message': exc.public_message,
                    'error': {'code': exc.code},
                },
                status=exc.http_status,
            )
        if settings.AI_DEMO_MODE:
            return demo_success(
                output,
                'Sample response only; it is not based on your saved information.',
            )
        record_ai_usage(
            user=request.user,
            resume=resume,
            feature=self.feature,
            started_at=started_at,
            provider_result=provider_result,
        )
        return Response(
            {
                'success': True,
                'message': 'Resume suggestion generated successfully.',
                'data': output,
            }
        )


class GenerateSummaryView(ResumeAIFeatureView):
    feature = 'generate_summary'


class ImproveSummaryView(ResumeAIFeatureView):
    feature = 'improve_summary'
    serializer_class = ResumeSummaryImprovementRequestSerializer


class RewriteBulletsView(ResumeAIFeatureView):
    feature = 'rewrite_bullets'
    serializer_class = ResumeBulletRewriteRequestSerializer


class ImproveGrammarView(ResumeAIFeatureView):
    feature = 'improve_grammar'
    serializer_class = ResumeTextRequestSerializer


class GenerateProjectDescriptionView(ResumeAIFeatureView):
    feature = 'generate_project_description'
    serializer_class = ResumeProjectDescriptionRequestSerializer


class SuggestSkillsView(ResumeAIFeatureView):
    feature = 'suggest_skills'


class ReviewResumeView(ResumeAIFeatureView):
    feature = 'review_resume'


class JobDescriptionAnalysisView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        analyses = JobDescriptionAnalysis.objects.filter(user=request.user)
        return Response({
            'success': True,
            'message': 'Job description analyses retrieved successfully.',
            'data': JobDescriptionAnalysisOutputSerializer(analyses, many=True).data,
        })

    def post(self, request):
        serializer = JobDescriptionAnalysisSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        resume = None
        resume_id = serializer.validated_data.get('resume_id')
        if resume_id is not None:
            resume = Resume.objects.filter(
                pk=resume_id,
                user=request.user,
            ).first()
            if resume is None:
                raise NotFound('The resume was not found.')
        if settings.AI_DEMO_MODE:
            if len(serializer.validated_data['job_description'].strip()) < 30:
                raise serializers.ValidationError(
                    {'job_description': 'Enter at least 30 characters of job description text.'}
                )
            return demo_success(
                get_chat_provider().sample_for('ats.analysis'),
                'Sample ATS analysis only; the entered job description and resume were not analyzed or saved.',
            )
        analysis = analyze_job_description(
            request.user,
            resume,
            serializer.validated_data.get('title', ''),
            serializer.validated_data.get('company', ''),
            serializer.validated_data['job_description'],
        )
        return Response({
            'success': True,
            'message': 'Job description analyzed successfully.',
            'data': JobDescriptionAnalysisOutputSerializer(analysis).data,
        }, status=201)


class TailoringSuggestionListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, resume_id):
        resume = Resume.objects.filter(pk=resume_id, user=request.user).first()
        if resume is None:
            raise NotFound('The resume was not found.')
        suggestions = TailoringSuggestion.objects.filter(
            user=request.user,
            resume=resume,
        )
        return Response({
            'success': True,
            'message': 'Tailoring suggestions retrieved successfully.',
            'data': TailoringSuggestionOutputSerializer(suggestions, many=True).data,
        })

    def post(self, request, resume_id):
        resume = Resume.objects.filter(pk=resume_id, user=request.user).first()
        if resume is None:
            raise NotFound('The resume was not found.')
        analysis_id = request.data.get('analysis_id')
        if settings.AI_DEMO_MODE:
            if str(analysis_id) != '0':
                raise NotFound('The sample job analysis was not found.')
            return demo_success(
                get_chat_provider().sample_for('resume.tailoring_suggestions'),
                'Sample tailoring suggestions only; they cannot be accepted or saved.',
            )
        analysis = JobDescriptionAnalysis.objects.filter(
            pk=analysis_id,
            user=request.user,
            resume=resume,
        ).first()
        if analysis is None:
            raise NotFound('The job description analysis was not found.')
        suggestions = create_tailoring_suggestions(request.user, resume, analysis)
        return Response({
            'success': True,
            'message': 'Tailoring suggestions generated successfully.',
            'data': TailoringSuggestionOutputSerializer(suggestions, many=True).data,
        }, status=201)


class TailoringSuggestionActionView(APIView):
    permission_classes = [IsAuthenticated]
    accept = False

    def post(self, request, suggestion_id):
        if settings.AI_DEMO_MODE:
            return demo_action_blocked()
        suggestion = TailoringSuggestion.objects.filter(
            pk=suggestion_id,
            user=request.user,
        ).first()
        if suggestion is None:
            raise NotFound('The tailoring suggestion was not found.')
        suggestion = resolve_tailoring_suggestion(
            request.user,
            suggestion,
            accept=self.accept,
        )
        return Response({
            'success': True,
            'message': (
                'Tailoring suggestion accepted successfully.'
                if self.accept
                else 'Tailoring suggestion rejected successfully.'
            ),
            'data': TailoringSuggestionOutputSerializer(suggestion).data,
        })


class AcceptTailoringSuggestionView(TailoringSuggestionActionView):
    accept = True


class RejectTailoringSuggestionView(TailoringSuggestionActionView):
    accept = False


class AcceptAllTailoringSuggestionsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, resume_id):
        if settings.AI_DEMO_MODE:
            return demo_action_blocked()
        resume = Resume.objects.filter(pk=resume_id, user=request.user).first()
        if resume is None:
            raise NotFound('The resume was not found.')
        analysis_id = request.data.get('analysis_id')
        with transaction.atomic():
            suggestions = list(TailoringSuggestion.objects.select_for_update().filter(
                resume=resume,
                analysis_id=analysis_id,
                user=request.user,
                status=TailoringSuggestionStatus.PENDING,
            ))
            for suggestion in suggestions:
                resolve_tailoring_suggestion(request.user, suggestion, accept=True)
        return Response({
            'success': True,
            'message': 'Approved tailoring suggestions applied successfully.',
            'data': TailoringSuggestionOutputSerializer(
                TailoringSuggestion.objects.filter(
                    resume=resume,
                    analysis_id=analysis_id,
                    user=request.user,
                ),
                many=True,
            ).data,
        })


class CareerCoachOverviewView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from apps.personalization.services import get_profile_context
        from apps.applications.models import Application
        context = get_profile_context(request.user).context
        sessions = CareerCoachingSession.objects.filter(user=request.user)[:5]
        interviews = InterviewSession.objects.filter(user=request.user).select_related('question_set')[:10]
        applications = Application.objects.filter(user=request.user)
        sections = context.get('sections', {})
        profile_values = sum(
            len(value) if isinstance(value, list) else len(value) if isinstance(value, dict) else 0
            for value in sections.values()
        )
        return Response({
            'success': True,
            'message': 'Career coach overview retrieved successfully.',
            'data': {
                'approved_context_version': context.get('metadata', {}).get('context_version'),
                'profile_values': profile_values,
                'skills': sections.get('skills', []),
                'career_goals': sections.get('career_goals', {}),
                'career_preferences': sections.get('career_preferences', {}),
                'upcoming_interviews': [
                    {
                        'id': application.pk,
                        'company_name': application.company_name,
                        'job_title': application.job_title,
                        'follow_up_date': application.follow_up_date,
                        'status': application.status,
                    }
                    for application in applications.filter(status='interview')[:10]
                ],
                'recent_sessions': CareerCoachingSessionSerializer(sessions, many=True).data,
                'recent_interviews': InterviewSessionSerializer(interviews, many=True).data,
            },
        })


class CareerGuidanceView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CareerGuidanceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        resume = None
        if serializer.validated_data.get('resume_id'):
            resume = Resume.objects.filter(
                pk=serializer.validated_data['resume_id'],
                user=request.user,
            ).first()
            if resume is None:
                raise NotFound('The resume was not found.')
        if settings.AI_DEMO_MODE:
            data = get_chat_provider().sample_for('career_guidance')
            return demo_success(
                {
                    'id': 0,
                    'question': 'Sample prompt: What can I practice next?',
                    'answer': data['answer'],
                    'context_snapshot': {},
                    'created_at': DEMO_TIMESTAMP,
                },
                'Sample career guidance only; it was not personalized or saved.',
            )
        session = create_guidance(
            request.user,
            serializer.validated_data['question'],
            resume,
        )
        return Response({
            'success': True,
            'message': 'Career guidance generated successfully.',
            'data': CareerCoachingSessionSerializer(session).data,
        }, status=201)


class CareerGuidanceHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        sessions = CareerCoachingSession.objects.filter(user=request.user)
        return Response({
            'success': True,
            'message': 'Career guidance history retrieved successfully.',
            'data': CareerCoachingSessionSerializer(sessions, many=True).data,
        })


class InterviewQuestionSetView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = GenerateInterviewQuestionsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        resume = None
        if serializer.validated_data.get('resume_id'):
            resume = Resume.objects.filter(
                pk=serializer.validated_data['resume_id'],
                user=request.user,
            ).first()
            if resume is None:
                raise NotFound('The resume was not found.')
        if settings.AI_DEMO_MODE:
            data = get_chat_provider().sample_for('interview.question_set')
            data['interview_type'] = serializer.validated_data['interview_type']
            data['difficulty'] = serializer.validated_data['difficulty']
            return demo_success(
                data,
                'Sample interview questions only; no question set or interview history was saved.',
            )
        question_set = generate_question_set(
            request.user,
            resume,
            serializer.validated_data['target_role'],
            serializer.validated_data.get('company', ''),
            serializer.validated_data['interview_type'],
            serializer.validated_data['difficulty'],
            serializer.validated_data.get('job_description', ''),
        )
        return Response({
            'success': True,
            'message': 'Interview questions generated successfully.',
            'data': InterviewQuestionSetSerializer(question_set).data,
        }, status=201)

    def get(self, request):
        sets = InterviewQuestionSet.objects.filter(user=request.user)
        return Response({
            'success': True,
            'message': 'Interview question sets retrieved successfully.',
            'data': InterviewQuestionSetSerializer(sets, many=True).data,
        })


class StartMockInterviewView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, question_set_id):
        if settings.AI_DEMO_MODE:
            if question_set_id != 0:
                raise NotFound('The sample interview question set was not found.')
            return demo_success(
                get_chat_provider().sample_for('interview.session'),
                'Sample interview session only; no interview progress was recorded.',
            )
        question_set = InterviewQuestionSet.objects.filter(
            pk=question_set_id,
            user=request.user,
        ).first()
        if question_set is None:
            raise NotFound('The interview question set was not found.')
        session = start_mock_interview(request.user, question_set)
        return Response({
            'success': True,
            'message': 'Mock interview started successfully.',
            'data': InterviewSessionSerializer(session).data,
        }, status=201)


class SubmitInterviewAnswerView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, session_id):
        if settings.AI_DEMO_MODE:
            if session_id != 0:
                raise NotFound('The sample interview session was not found.')
            serializer = SubmitInterviewAnswerSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            return demo_success(
                {
                    'response': get_chat_provider().sample_for('interview.answer'),
                    'session': get_chat_provider().sample_for('interview.session'),
                },
                'Sample evaluation only; your answer was not evaluated or saved.',
            )
        session = InterviewSession.objects.filter(
            pk=session_id,
            user=request.user,
        ).first()
        if session is None:
            raise NotFound('The interview session was not found.')
        serializer = SubmitInterviewAnswerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        response = submit_interview_answer(
            request.user,
            session,
            serializer.validated_data['answer'],
        )
        session.refresh_from_db()
        return Response({
            'success': True,
            'message': 'Interview answer evaluated successfully.',
            'data': {
                'response': {
                    'id': response.pk,
                    'question_index': response.question_index,
                    'question': response.question,
                    'answer': response.answer,
                    'evaluation': response.evaluation,
                    'score': response.score,
                    'created_at': response.created_at,
                },
                'session': InterviewSessionSerializer(session).data,
            },
        })


class CompleteInterviewView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, session_id):
        if settings.AI_DEMO_MODE:
            if session_id != 0:
                raise NotFound('The sample interview session was not found.')
            return demo_success(
                get_chat_provider().sample_for('interview.completed'),
                'Sample interview report only; no score or history was saved.',
            )
        session = InterviewSession.objects.filter(
            pk=session_id,
            user=request.user,
        ).first()
        if session is None:
            raise NotFound('The interview session was not found.')
        session = complete_interview(request.user, session)
        return Response({
            'success': True,
            'message': 'Interview completed successfully.',
            'data': InterviewSessionSerializer(session).data,
        })


class InterviewHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        sessions = InterviewSession.objects.filter(user=request.user).select_related('question_set')
        return Response({
            'success': True,
            'message': 'Interview history retrieved successfully.',
            'data': InterviewSessionSerializer(sessions, many=True).data,
        })


class LearningRoadmapView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        roadmaps = LearningRoadmap.objects.filter(user=request.user)
        return Response({
            'success': True,
            'message': 'Learning roadmaps retrieved successfully.',
            'data': LearningRoadmapSerializer(roadmaps, many=True).data,
        })

    def post(self, request):
        serializer = LearningRoadmapRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if settings.AI_DEMO_MODE:
            return demo_success(
                get_chat_provider().sample_for('learning.roadmap'),
                'Sample learning roadmap only; progress is not saved.',
            )
        roadmap = generate_roadmap(request.user, serializer.validated_data['target_role'])
        return Response({
            'success': True,
            'message': 'Learning roadmap generated successfully.',
            'data': LearningRoadmapSerializer(roadmap).data,
        }, status=201)


class LearningProgressView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, roadmap_id):
        if settings.AI_DEMO_MODE and roadmap_id == 0:
            return demo_action_blocked()
        roadmap = LearningRoadmap.objects.filter(
            pk=roadmap_id,
            user=request.user,
        ).first()
        if roadmap is None:
            raise NotFound('The learning roadmap was not found.')
        serializer = LearningProgressSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        roadmap = update_roadmap_progress(
            request.user,
            roadmap,
            serializer.validated_data['item_index'],
            serializer.validated_data['status'],
        )
        return Response({
            'success': True,
            'message': 'Learning progress updated successfully.',
            'data': LearningRoadmapSerializer(roadmap).data,
        })


class ApplicationQuestionView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        user = request.user if request.user.is_authenticated else None
        if user is None:
            from apps.applications.services import get_extension_session
            session = get_extension_session(
                request.headers.get('X-CareerPilot-Extension-Token')
            )
            if session is None:
                raise AuthenticationFailed('The extension session is invalid or expired.')
            user = session.user
        serializer = ApplicationQuestionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if settings.AI_DEMO_MODE:
            return demo_success(
                get_chat_provider().sample_for('application_question_assistance'),
                'Sample application answer only; it is not based on your profile or resume.',
            )
        resume = None
        if serializer.validated_data.get('resume_id'):
            resume = Resume.objects.filter(
                pk=serializer.validated_data['resume_id'],
                user=request.user,
            ).first()
            if resume is None:
                raise NotFound('The resume was not found.')
        result = application_question_answer(
            user,
            resume,
            serializer.validated_data['question'],
            serializer.validated_data.get('job_description', ''),
        )
        return Response({
            'success': True,
            'message': 'Application answer suggestion generated successfully.',
            'data': result,
        })


class AIHealthView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if settings.AI_DEMO_MODE:
            return demo_success(
                {
                    'configured': True,
                    'status': 'demo',
                    'provider': 'demo',
                    'model': 'static sample responses',
                    'reachable': False,
                    'model_available': True,
                    'local_only': True,
                    'last_successful_connection': None,
                },
                'Deterministic demo mode is active; no AI provider is contacted.',
            )
        try:
            provider = get_chat_provider()
        except AIProviderConfigurationError:
            return Response(
                {
                    'success': True,
                    'message': 'AI provider is not configured.',
                    'data': {
                        'configured': False,
                        'status': 'not_configured',
                        'provider': settings.AI_PROVIDER,
                        'model': '',
                        'reachable': False,
                        'model_available': False,
                        'local_only': settings.AI_LOCAL_ONLY,
                        'last_successful_connection': cache.get('ai:last_successful_connection'),
                    },
                }
            )

        try:
            health = provider.health_check()
        except AIProviderError as exc:
            logger.warning('AI health check failed (code=%s).', exc.code)
            return Response(
                {
                    'success': True,
                    'message': exc.public_message,
                    'data': {
                        'configured': True,
                        'status': 'unavailable',
                        'provider': provider.provider_name,
                        'model': provider.model,
                        'reachable': False,
                        'model_available': False,
                        'local_only': settings.AI_LOCAL_ONLY,
                        'last_successful_connection': cache.get('ai:last_successful_connection'),
                    },
                }
            )

        health_data = {
            'configured': health.configured,
            'status': (
                'available'
                if health.reachable and health.model_available is not False
                else 'configured_not_probed'
                if health.reachable is None
                else 'model_unavailable'
                if health.model_available is False
                else 'unavailable'
            ),
            'provider': health.provider,
            'model': health.model,
            'reachable': health.reachable,
            'model_available': health.model_available,
            'local_only': settings.AI_LOCAL_ONLY,
            'last_successful_connection': cache.get('ai:last_successful_connection'),
        }
        if health.reachable and health.model_available is not False:
            last_successful = timezone.now().isoformat()
            cache.set('ai:last_successful_connection', last_successful, timeout=None)
            health_data['last_successful_connection'] = last_successful
        return Response(
            {
                'success': True,
                'message': 'AI provider status retrieved successfully.',
                'data': health_data,
            }
        )
