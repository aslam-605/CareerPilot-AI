from django.contrib.auth import authenticate
from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed, NotFound
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.jobs.models import JobListing, SavedJob
from apps.resumes.models import Resume

from .models import Application, ApplicationStatus, ExtensionSession
from .serializers import (
    ApplicationCreateFromJobSerializer,
    ApplicationSerializer,
    ApplicationStatusSerializer,
    ExtensionConnectSerializer,
)
from .services import (
    create_application,
    create_extension_session,
    extension_profile_payload,
    get_extension_session,
    update_application_status,
)


def envelope(data, message, status=200):
    return Response(
        {'success': True, 'message': message, 'data': data},
        status=status,
    )


class ApplicationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = Application.objects.filter(user=request.user)
        q = request.query_params.get('q', '').strip()
        status = request.query_params.get('status', '').strip()
        company = request.query_params.get('company', '').strip()
        sort = request.query_params.get('sort', '-application_date')
        if q:
            queryset = queryset.filter(company_name__icontains=q) | queryset.filter(job_title__icontains=q)
        if status:
            queryset = queryset.filter(status=status)
        if company:
            queryset = queryset.filter(company_name__icontains=company)
        if sort not in ('-application_date', 'application_date', '-updated_at', 'company_name'):
            sort = '-application_date'
        queryset = queryset.order_by(sort)
        page = max(int(request.query_params.get('page', 1) or 1), 1)
        page_size = min(max(int(request.query_params.get('page_size', 20) or 20), 1), 100)
        paginator = Paginator(queryset, page_size)
        current = paginator.get_page(page)
        data = {
            'count': paginator.count,
            'page': current.number,
            'page_size': page_size,
            'total_pages': paginator.num_pages,
            'results': ApplicationSerializer(current.object_list, many=True, context={'request': request}).data,
            'summary': {
                'total': queryset.count(),
                'applied': queryset.filter(status=ApplicationStatus.APPLIED).count(),
                'interviews': queryset.filter(status=ApplicationStatus.INTERVIEW).count(),
                'offers': queryset.filter(status=ApplicationStatus.OFFER).count(),
                'rejected': queryset.filter(status=ApplicationStatus.REJECTED).count(),
            },
        }
        return envelope(data, 'Applications retrieved successfully.')

    def post(self, request):
        serializer = ApplicationSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        application, created = create_application(
            request.user,
            serializer.validated_data,
        )
        return envelope(
            ApplicationSerializer(application, context={'request': request}).data,
            'Application created successfully.' if created else 'Existing application returned.',
            status=201 if created else 200,
        )


class ApplicationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get_application(self, request, pk):
        application = Application.objects.filter(pk=pk, user=request.user).first()
        if application is None:
            raise NotFound('The application was not found.')
        return application

    def get(self, request, pk):
        application = self.get_application(request, pk)
        return envelope(
            ApplicationSerializer(application, context={'request': request}).data,
            'Application retrieved successfully.',
        )

    def patch(self, request, pk):
        application = self.get_application(request, pk)
        serializer = ApplicationSerializer(
            application,
            data=request.data,
            partial=True,
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return envelope(
            ApplicationSerializer(application, context={'request': request}).data,
            'Application updated successfully.',
        )

    def delete(self, request, pk):
        application = self.get_application(request, pk)
        application.delete()
        return Response(status=204)


class ApplicationStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        application = Application.objects.filter(pk=pk, user=request.user).first()
        if application is None:
            raise NotFound('The application was not found.')
        serializer = ApplicationStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        application = update_application_status(
            application,
            serializer.validated_data['status'],
            confirm_submission=serializer.validated_data['confirm_submission'],
        )
        return envelope(
            ApplicationSerializer(application, context={'request': request}).data,
            'Application status updated successfully.',
        )


class CreateApplicationFromJobView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ApplicationCreateFromJobSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        job = JobListing.objects.filter(
            pk=serializer.validated_data['job_id'],
            is_active=True,
        ).first()
        if job is None:
            raise NotFound('The job was not found.')
        resume = None
        if serializer.validated_data.get('resume_id'):
            resume = Resume.objects.filter(
                pk=serializer.validated_data['resume_id'],
                user=request.user,
            ).first()
            if resume is None:
                raise NotFound('The resume was not found.')
        saved_job = SavedJob.objects.filter(user=request.user, job=job).first()
        application, created = create_application(request.user, {
            'saved_job': saved_job,
            'job': job,
            'resume': resume,
            'company_name': job.company,
            'job_title': job.title,
            'job_url': job.external_url,
            'location': job.location,
            'employment_type': job.employment_type,
            'work_arrangement': job.work_arrangement,
            'application_source': job.source,
            'external_job_reference': job.external_id,
            'status': ApplicationStatus.PREPARING,
        })
        return envelope(
            ApplicationSerializer(application, context={'request': request}).data,
            'Draft application created successfully.' if created else 'Existing application returned.',
            status=201 if created else 200,
        )


class ExtensionConnectView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ExtensionConnectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(
            request=request,
            email=serializer.validated_data['email'],
            password=serializer.validated_data['password'],
        )
        if user is None:
            raise AuthenticationFailed('Email or password is incorrect.')
        session, token = create_extension_session(user)
        return envelope({
            'session_token': token,
            'expires_at': session.expires_at,
        }, 'Extension connected successfully.', status=201)


class ExtensionSessionView(APIView):
    permission_classes = [AllowAny]

    def get_session(self, request):
        token = request.headers.get('X-CareerPilot-Extension-Token')
        session = get_extension_session(token)
        if session is None:
            raise AuthenticationFailed('The extension session is invalid or expired.')
        return session


class ExtensionProfileView(ExtensionSessionView):
    def get(self, request):
        session = self.get_session(request)
        return envelope(
            extension_profile_payload(session.user),
            'Approved autofill profile retrieved successfully.',
        )


class ExtensionDisconnectView(ExtensionSessionView):
    def post(self, request):
        session = self.get_session(request)
        session.revoked_at = timezone.now()
        session.save(update_fields=('revoked_at',))
        return envelope({}, 'Extension disconnected successfully.')


class ExtensionDraftApplicationView(ExtensionSessionView):
    def post(self, request):
        session = self.get_session(request)
        company_name = str(request.data.get('company_name', '')).strip()
        job_title = str(request.data.get('job_title', '')).strip()
        job_url = str(request.data.get('job_url', '')).strip()
        resume_id = request.data.get('resume_id')
        if not company_name or not job_title:
            return Response({
                'success': False,
                'message': 'Company name and job title are required.',
                'error': {'code': 'validation_error'},
            }, status=400)
        resume = None
        if resume_id:
            resume = Resume.objects.filter(pk=resume_id, user=session.user).first()
            if resume is None:
                raise NotFound('The resume was not found.')
        application, created = create_application(session.user, {
            'resume': resume,
            'company_name': company_name,
            'job_title': job_title,
            'job_url': job_url,
            'application_source': 'chrome_extension',
            'status': ApplicationStatus.PREPARING,
        })
        return envelope(
            ApplicationSerializer(application).data,
            'Extension application draft synchronized successfully.',
            status=201 if created else 200,
        )


class ExtensionConfirmSubmissionView(ExtensionSessionView):
    def post(self, request, application_id):
        session = self.get_session(request)
        application = Application.objects.filter(
            pk=application_id,
            user=session.user,
        ).first()
        if application is None:
            raise NotFound('The application was not found.')
        if request.data.get('confirmed') is not True:
            return Response({
                'success': False,
                'message': 'Explicit submission confirmation is required.',
                'error': {'code': 'confirmation_required'},
            }, status=400)
        application = update_application_status(
            application,
            ApplicationStatus.APPLIED,
            confirm_submission=True,
        )
        return envelope(
            ApplicationSerializer(application).data,
            'Manual submission confirmed successfully.',
        )
