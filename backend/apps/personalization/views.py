from django.conf import settings
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import ConfirmationStatus, ProfileChangeHistory
from .serializers import ProfileChangeHistorySerializer
from .services import (
    get_memory_sync_status,
    get_profile_context,
    resolve_profile_suggestion,
    sync_profile_context,
)


class MemoryAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def success(self, data, message):
        response_data = {'success': True, 'message': message, 'data': data}
        if settings.AI_DEMO_MODE:
            response_data['ai_mode'] = 'demo'
        return Response(
            response_data,
        )


class ProfileContextView(MemoryAPIView):
    def get(self, request):
        context_record = get_profile_context(request.user)
        return self.success(
            context_record.context,
            'AI profile context retrieved successfully.',
        )


class ProfileChangeHistoryView(MemoryAPIView):
    def get(self, request):
        history = ProfileChangeHistory.objects.filter(user=request.user)
        return self.success(
            ProfileChangeHistorySerializer(history, many=True).data,
            'Profile change history retrieved successfully.',
        )


class PendingProfileSuggestionsView(MemoryAPIView):
    def get(self, request):
        suggestions = ProfileChangeHistory.objects.filter(
            user=request.user,
            confirmation_status=ConfirmationStatus.PENDING,
        )
        return self.success(
            ProfileChangeHistorySerializer(suggestions, many=True).data,
            'Pending profile suggestions retrieved successfully.',
        )


class ProfileSuggestionActionView(MemoryAPIView):
    accepted = False

    def post(self, request, suggestion_id):
        suggestion = resolve_profile_suggestion(
            request.user,
            suggestion_id,
            accept=self.accepted,
            request=request,
        )
        message = (
            'Profile suggestion accepted successfully.'
            if self.accepted
            else 'Profile suggestion rejected successfully.'
        )
        return self.success(ProfileChangeHistorySerializer(suggestion).data, message)


class AcceptProfileSuggestionView(ProfileSuggestionActionView):
    accepted = True


class RejectProfileSuggestionView(ProfileSuggestionActionView):
    accepted = False


class MemorySyncView(MemoryAPIView):
    def post(self, request):
        sync_profile_context(request.user)
        return self.success(
            get_memory_sync_status(request.user),
            'AI profile context synchronized successfully.',
        )


class MemorySyncStatusView(MemoryAPIView):
    def get(self, request):
        return self.success(
            get_memory_sync_status(request.user),
            'AI profile synchronization status retrieved successfully.',
        )
