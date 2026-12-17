from django.urls import path

from .views import (
    AcceptProfileSuggestionView,
    MemorySyncStatusView,
    MemorySyncView,
    PendingProfileSuggestionsView,
    ProfileChangeHistoryView,
    ProfileContextView,
    RejectProfileSuggestionView,
)

urlpatterns = [
    path('', ProfileContextView.as_view(), name='ai-memory-context'),
    path('history/', ProfileChangeHistoryView.as_view(), name='ai-memory-history'),
    path(
        'suggestions/',
        PendingProfileSuggestionsView.as_view(),
        name='ai-memory-suggestions',
    ),
    path(
        'suggestions/<int:suggestion_id>/accept/',
        AcceptProfileSuggestionView.as_view(),
        name='ai-memory-suggestion-accept',
    ),
    path(
        'suggestions/<int:suggestion_id>/reject/',
        RejectProfileSuggestionView.as_view(),
        name='ai-memory-suggestion-reject',
    ),
    path('sync/', MemorySyncView.as_view(), name='ai-memory-sync'),
    path('status/', MemorySyncStatusView.as_view(), name='ai-memory-status'),
]
