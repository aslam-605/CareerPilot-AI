from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.resumes.models import Resume

from .models import (
    DismissedJobRecommendation,
    JobMatchAnalysis,
    JobListing,
    SavedJob,
)
from .providers import ProviderError
from .serializers import (
    JobListingSerializer,
    JobMatchAnalysisSerializer,
    JobMatchRequestSerializer,
    SavedJobSerializer,
)
from .services import (
    analyze_job_match,
    recommendation_jobs,
    remove_saved_job,
    save_job,
    search_jobs,
    sync_provider_jobs,
)


def envelope(data, message):
    return Response({'success': True, 'message': message, 'data': data})


class JobSearchView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        provider_errors = []
        for provider_name in ('remotive', 'arbeitnow'):
            try:
                sync_provider_jobs(provider_name, request.query_params.dict())
            except ProviderError as exc:
                provider_errors.append(str(exc))

        queryset = search_jobs(request.query_params.dict())
        page_number = max(int(request.query_params.get('page', 1) or 1), 1)
        page_size = min(max(int(request.query_params.get('page_size', 20) or 20), 1), 100)
        paginator = Paginator(queryset, page_size)
        page = paginator.get_page(page_number)
        data = {
            'count': paginator.count,
            'page': page.number,
            'page_size': page_size,
            'total_pages': paginator.num_pages,
            'results': JobListingSerializer(page.object_list, many=True).data,
            'provider_errors': provider_errors,
        }
        return envelope(data, 'Job listings retrieved successfully.')


class JobDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        job = get_object_or_404(JobListing, pk=pk, is_active=True)
        return envelope(
            JobListingSerializer(job).data,
            'Job listing retrieved successfully.',
        )


class JobRecommendationsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        resume_id = request.query_params.get('resume_id')
        ranked = recommendation_jobs(request.user, resume_id)
        data = [
            {
                'job': JobListingSerializer(job).data,
                'score': result['overall_score'],
                'match': result,
            }
            for score, job, result in ranked
        ]
        return envelope(data, 'Job recommendations retrieved successfully.')


class JobMatchView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        job = get_object_or_404(JobListing, pk=pk)
        serializer = JobMatchRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        analysis = analyze_job_match(
            request.user,
            job,
            serializer.validated_data.get('resume_id'),
        )
        return envelope(
            JobMatchAnalysisSerializer(analysis).data,
            'Job compatibility analyzed successfully.',
        )


class SavedJobListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        saved = SavedJob.objects.filter(user=request.user).select_related('job')
        q = request.query_params.get('q', '').strip()
        if q:
            saved = saved.filter(
                job__title__icontains=q,
            )
        return envelope(
            SavedJobSerializer(saved, many=True).data,
            'Saved jobs retrieved successfully.',
        )

    def post(self, request, pk):
        job = get_object_or_404(JobListing, pk=pk)
        resume_id = request.data.get('resume_id')
        saved = save_job(request.user, job, resume_id)
        return envelope(
            SavedJobSerializer(saved).data,
            'Job saved successfully.',
        )


class SavedJobDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        job = get_object_or_404(JobListing, pk=pk)
        remove_saved_job(request.user, job)
        return Response(status=204)


class DismissRecommendationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        job = get_object_or_404(JobListing, pk=pk)
        DismissedJobRecommendation.objects.get_or_create(
            user=request.user,
            job=job,
        )
        return envelope(
            {'job_id': job.pk, 'dismissed': True},
            'Job recommendation dismissed successfully.',
        )
