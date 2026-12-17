import logging
import time

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.http import HttpResponse
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.ai_engine.providers import AIProviderError
from apps.ai_engine.serializers import ResumeAssistantRequestSerializer
from apps.ai_engine.services.resume_assistant import create_resume_suggestion
from apps.ai_engine.services.usage import record_ai_usage
from apps.profiles.models import (
    Certification,
    Education,
    Experience,
    Project,
    UserProfile,
    UserSkill,
)

from .models import (
    Resume,
    ResumeCertification,
    ResumeCustomSection,
    ResumeEducation,
    ResumeExperience,
    ResumeProject,
    ResumeSkill,
    ResumeVersion,
    ResumeVersionSource,
)
from .serializers import (
    CreateResumeVersionSerializer,
    DuplicateResumeSerializer,
    ProfileImportSerializer,
    ResumeCertificationSerializer,
    ResumeEducationSerializer,
    ResumeExperienceSerializer,
    ResumeListSerializer,
    ResumeProjectSerializer,
    ResumeSectionSerializer,
    ResumeSerializer,
    ResumeSkillSerializer,
    ResumeVersionSerializer,
)
from .services import (
    create_resume,
    create_resume_snapshot,
    duplicate_resume,
    import_profile_into_resume,
    restore_resume_version,
    set_primary_resume,
    update_resume,
)
from .export_services import (
    generate_resume_docx,
    generate_resume_pdf,
    resume_export_filename,
)
from .throttles import ResumeAssistantThrottle

logger = logging.getLogger(__name__)


class APIEnvelopeMixin:
    success_messages = {
        'list': 'Resumes retrieved successfully.',
        'retrieve': 'Resume retrieved successfully.',
        'create': 'Resume created successfully.',
        'update': 'Resume updated successfully.',
        'partial_update': 'Resume updated successfully.',
        'destroy': 'Resume deleted successfully.',
        'duplicate': 'Resume duplicated successfully.',
        'import_profile': 'Profile information imported successfully.',
    }

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        if not hasattr(response, 'data'):
            return response
        if (
            200 <= response.status_code < 300
            and response.status_code != 204
            and not (isinstance(response.data, dict) and 'success' in response.data)
        ):
            response.data = {
                'success': True,
                'message': self.get_success_message(),
                'data': response.data,
            }
        return response

    def get_success_message(self):
        return self.success_messages.get(
            getattr(self, 'action', ''),
            'Resume request completed successfully.',
        )


class ResumeViewSet(APIEnvelopeMixin, viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    queryset = Resume.objects.all()

    def get_queryset(self):
        return (
            Resume.objects.filter(user=self.request.user)
            .prefetch_related(
                'education_records',
                'experience_records',
                'project_records',
                'skill_records',
                'certification_records',
                'custom_sections',
            )
        )

    def get_serializer_class(self):
        if self.action == 'list':
            return ResumeListSerializer
        return ResumeSerializer

    def perform_create(self, serializer):
        resume = create_resume(self.request.user, serializer.validated_data)
        serializer.instance = resume

    def perform_update(self, serializer):
        update_resume(
            serializer.instance,
            serializer.validated_data,
            change_description='Resume details updated.',
        )

    @action(
        detail=True,
        methods=['post'],
        url_path='assistant/suggest',
        throttle_classes=[ResumeAssistantThrottle],
    )
    def assistant_suggest(self, request, pk=None):
        resume = self.get_object()
        serializer = ResumeAssistantRequestSerializer(
            data=request.data,
            context={'resume': resume},
        )
        serializer.is_valid(raise_exception=True)
        started_at = time.monotonic()
        try:
            suggestion, provider_result = create_resume_suggestion(
                request.user,
                resume,
                serializer.validated_data,
            )
        except AIProviderError as exc:
            if not settings.AI_DEMO_MODE:
                record_ai_usage(
                    user=request.user,
                    resume=resume,
                    feature='improve_summary',
                    started_at=started_at,
                    provider_result=exc.provider_result,
                    error=exc,
                )
            logger.warning('Resume assistant provider failure (%s).', exc.code)
            return Response(
                {
                    'success': False,
                    'message': exc.public_message,
                    'error': {'code': exc.code},
                },
                status=exc.http_status,
            )
        if settings.AI_DEMO_MODE:
            return Response({
                'success': True,
                'mode': 'demo',
                'response_type': 'sample',
                'message': (
                    'Sample resume assistant response; it was not based on '
                    'or saved to your resume.'
                ),
                'data': suggestion,
            })
        record_ai_usage(
            user=request.user,
            resume=resume,
            feature='improve_summary',
            started_at=started_at,
            provider_result=provider_result,
        )
        return Response(
            {
                'success': True,
                'message': 'Resume suggestion generated successfully.',
                'data': suggestion,
            }
        )

    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        original = self.get_object()
        serializer = DuplicateResumeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        duplicate = duplicate_resume(
            request.user,
            original,
            title=serializer.validated_data.get('title'),
        )
        return Response(
            ResumeSerializer(duplicate).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=['post'], url_path='import-profile')
    def import_profile(self, request, pk=None):
        resume = self.get_object()
        serializer = ProfileImportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        mode = serializer.validated_data['mode']
        resume = Resume.objects.select_for_update().get(
            pk=resume.pk,
            user=request.user,
        )
        imported = import_profile_into_resume(
            request.user,
            resume,
            mode,
            confirm_replace=serializer.validated_data['confirm_replace'],
            importer=_import_profile_data,
        )

        return Response(
            {
                'resume': ResumeSerializer(resume).data,
                'imported': imported,
                'mode': mode,
            }
        )

    @action(detail=True, methods=['post'], url_path='set-primary')
    def set_primary(self, request, pk=None):
        resume = self.get_object()
        resume = set_primary_resume(request.user, resume)
        return Response(ResumeSerializer(resume).data)

    @action(detail=True, methods=['get'], url_path='export/pdf')
    def export_pdf(self, request, pk=None):
        resume = self.get_object()
        content = generate_resume_pdf(resume)
        response = HttpResponse(content, content_type='application/pdf')
        response['Content-Disposition'] = (
            f'attachment; filename="{resume_export_filename(resume, "pdf")}"'
        )
        return response

    @action(detail=True, methods=['get'], url_path='export/docx')
    def export_docx(self, request, pk=None):
        resume = self.get_object()
        content = generate_resume_docx(resume)
        response = HttpResponse(
            content,
            content_type=(
                'application/vnd.openxmlformats-officedocument.'
                'wordprocessingml.document'
            ),
        )
        response['Content-Disposition'] = (
            f'attachment; filename="{resume_export_filename(resume, "docx")}"'
        )
        return response

    @action(detail=True, methods=['get', 'post'], url_path='versions')
    def versions(self, request, pk=None):
        resume = self.get_object()
        if request.method == 'GET':
            return Response(ResumeVersionSerializer(resume.versions.all(), many=True).data)

        serializer = CreateResumeVersionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        latest = resume.versions.order_by('-version_number').first()
        version = resume.create_version(
            source=serializer.validated_data['source'],
            change_description=serializer.validated_data['change_description'],
        )
        response_status = (
            status.HTTP_200_OK
            if latest is not None and latest.pk == version.pk
            else status.HTTP_201_CREATED
        )
        return Response(
            ResumeVersionSerializer(version).data,
            status=response_status,
        )


class ResumeChildViewSet(
    APIEnvelopeMixin,
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated]
    model = None
    serializer_class = None

    def get_parent_resume(self):
        parent = Resume.objects.filter(
            pk=self.kwargs['resume_id'],
            user=self.request.user,
        ).first()
        if parent is None:
            raise NotFound('The resume was not found.')
        return parent

    def get_queryset(self):
        parent = self.get_parent_resume()
        return self.model.objects.filter(resume=parent)

    def perform_create(self, serializer):
        parent = self.get_parent_resume()
        serializer.save(resume=parent)
        create_resume_snapshot(
            parent,
            change_description=f'Added {self.model._meta.verbose_name}.',
        )

    def perform_update(self, serializer):
        parent = self.get_parent_resume()
        before = parent.build_content_snapshot()
        serializer.save()
        after = parent.build_content_snapshot()
        if before != after:
            create_resume_snapshot(
                parent,
                change_description=f'Updated {self.model._meta.verbose_name}.',
            )

    def perform_destroy(self, instance):
        parent = instance.resume
        instance.delete()
        create_resume_snapshot(
            parent,
            change_description=f'Removed {self.model._meta.verbose_name}.',
        )


class ResumeEducationViewSet(ResumeChildViewSet):
    model = ResumeEducation
    serializer_class = ResumeEducationSerializer


class ResumeExperienceViewSet(ResumeChildViewSet):
    model = ResumeExperience
    serializer_class = ResumeExperienceSerializer


class ResumeProjectViewSet(ResumeChildViewSet):
    model = ResumeProject
    serializer_class = ResumeProjectSerializer


class ResumeSkillViewSet(ResumeChildViewSet):
    model = ResumeSkill
    serializer_class = ResumeSkillSerializer


class ResumeCertificationViewSet(ResumeChildViewSet):
    model = ResumeCertification
    serializer_class = ResumeCertificationSerializer


class ResumeCustomSectionViewSet(ResumeChildViewSet):
    model = ResumeCustomSection
    serializer_class = ResumeSectionSerializer


class ResumeVersionDetailView(APIEnvelopeMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, resume_id, version_id):
        version = (
            ResumeVersion.objects.filter(
                resume__pk=resume_id,
                resume__user=request.user,
                pk=version_id,
            )
            .first()
        )
        if version is None:
            raise NotFound('The resume version was not found.')
        return Response(ResumeVersionSerializer(version).data)


class ResumeVersionRestoreView(APIEnvelopeMixin, APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, resume_id, version_id):
        resume = Resume.objects.filter(
            pk=resume_id,
            user=request.user,
        ).first()
        if resume is None:
            raise NotFound('The resume was not found.')
        version = ResumeVersion.objects.filter(
            resume=resume,
            pk=version_id,
        ).first()
        if version is None:
            raise NotFound('The resume version was not found.')

        restored_version = restore_resume_version(resume, version)
        return Response(
            {
                'resume': ResumeSerializer(resume).data,
                'restored_version': ResumeVersionSerializer(version).data,
                'new_version': (
                    ResumeVersionSerializer(restored_version).data
                    if restored_version is not None
                    else None
                ),
            },
            status=status.HTTP_200_OK,
        )


def _copy_resume_children(source, target):
    model_relations = (
        (ResumeEducation, 'education_records'),
        (ResumeExperience, 'experience_records'),
        (ResumeProject, 'project_records'),
        (ResumeSkill, 'skill_records'),
        (ResumeCertification, 'certification_records'),
        (ResumeCustomSection, 'custom_sections'),
    )
    for model, relation_name in model_relations:
        copies = []
        for item in getattr(source, relation_name).all():
            values = {
                field.attname: getattr(item, field.attname)
                for field in model._meta.concrete_fields
                if field.name not in {'id', 'resume'}
            }
            copies.append(model(resume=target, **values))
        model.objects.bulk_create(copies)


def _resume_has_content(resume):
    profile_fields = (
        'full_name',
        'professional_title',
        'email',
        'phone',
        'location',
        'linkedin_url',
        'github_url',
        'portfolio_url',
        'professional_summary',
    )
    return any(getattr(resume, field).strip() for field in profile_fields) or any(
        relation.exists()
        for relation in (
            resume.education_records,
            resume.experience_records,
            resume.project_records,
            resume.skill_records,
            resume.certification_records,
            resume.custom_sections,
        )
    )


def _clear_resume_content(resume):
    for relation in (
        resume.education_records,
        resume.experience_records,
        resume.project_records,
        resume.skill_records,
        resume.certification_records,
        resume.custom_sections,
    ):
        relation.all().delete()
    resume.full_name = ''
    resume.professional_title = ''
    resume.email = ''
    resume.phone = ''
    resume.location = ''
    resume.linkedin_url = ''
    resume.github_url = ''
    resume.portfolio_url = ''
    resume.professional_summary = ''
    resume.save(
        update_fields=(
            'full_name',
            'professional_title',
            'email',
            'phone',
            'location',
            'linkedin_url',
            'github_url',
            'portfolio_url',
            'professional_summary',
            'updated_at',
        )
    )


def _import_profile_data(user, resume, mode):
    profile = UserProfile.objects.filter(user=user).first()
    parent_values = {}
    if profile:
        parent_values = {
            'full_name': profile.full_name,
            'professional_title': profile.headline,
            'email': user.email,
            'phone': profile.phone_number,
            'location': profile.current_location,
            'linkedin_url': profile.linkedin_url,
            'github_url': profile.github_url,
            'portfolio_url': profile.portfolio_url,
            'professional_summary': profile.professional_summary,
        }
    else:
        parent_values = {'email': user.email}

    updated_fields = []
    for field, value in parent_values.items():
        if mode == 'replace' or not getattr(resume, field):
            if value and getattr(resume, field) != value:
                setattr(resume, field, value)
                updated_fields.append(field)
    if updated_fields:
        resume.save(update_fields=tuple(updated_fields + ['updated_at']))

    imported_counts = {
        'education': 0,
        'experience': 0,
        'projects': 0,
        'skills': 0,
        'certifications': 0,
    }
    for record in Education.objects.filter(user=user):
        values = {
            'institution': record.institution,
            'degree': record.degree,
            'specialization': record.field_of_study,
            'start_date': record.start_date,
            'end_date': record.end_date,
            'currently_studying': record.currently_studying,
            'grade': record.grade,
            'description': record.description,
        }
        if not _has_matching_record(resume.education_records, values):
            ResumeEducation.objects.create(resume=resume, **values)
            imported_counts['education'] += 1

    for record in Experience.objects.filter(user=user):
        values = {
            'company': record.company_name,
            'job_title': record.job_title,
            'employment_type': record.employment_type,
            'location': record.location,
            'start_date': record.start_date,
            'end_date': record.end_date,
            'currently_working': record.currently_working,
            'responsibilities': record.description,
            'achievements': '',
        }
        if not _has_matching_record(resume.experience_records, values):
            ResumeExperience.objects.create(resume=resume, **values)
            imported_counts['experience'] += 1

    for record in Project.objects.filter(user=user):
        values = {
            'project_name': record.title,
            'description': record.description,
            'technologies': record.technologies_used,
            'github_url': record.github_url,
            'live_url': record.project_url,
            'start_date': record.start_date,
            'end_date': record.end_date,
        }
        if not _has_matching_record(resume.project_records, values):
            ResumeProject.objects.create(resume=resume, **values)
            imported_counts['projects'] += 1

    for record in UserSkill.objects.filter(user=user).select_related('skill'):
        values = {
            'skill_name': record.skill.name,
            'category': record.skill.category,
            'proficiency_level': record.proficiency_level,
        }
        if not _has_matching_record(resume.skill_records, values):
            ResumeSkill.objects.create(resume=resume, **values)
            imported_counts['skills'] += 1

    for record in Certification.objects.filter(user=user):
        values = {
            'certification_name': record.name,
            'issuing_organization': record.issuing_organization,
            'issue_date': record.issue_date,
            'credential_url': record.credential_url,
        }
        if not _has_matching_record(resume.certification_records, values):
            ResumeCertification.objects.create(resume=resume, **values)
            imported_counts['certifications'] += 1
    return imported_counts


def _has_matching_record(queryset, values):
    return queryset.filter(**values).exists()
