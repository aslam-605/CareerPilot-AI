from django.urls import path

from .views import (
    ApplicationDetailView,
    ApplicationListView,
    ApplicationStatusView,
    CreateApplicationFromJobView,
    ExtensionConnectView,
    ExtensionDisconnectView,
    ExtensionDraftApplicationView,
    ExtensionProfileView,
    ExtensionConfirmSubmissionView,
)


urlpatterns = [
    path('', ApplicationListView.as_view(), name='application-list'),
    path('<int:pk>/', ApplicationDetailView.as_view(), name='application-detail'),
    path('<int:pk>/status/', ApplicationStatusView.as_view(), name='application-status'),
    path('from-job/', CreateApplicationFromJobView.as_view(), name='application-from-job'),
    path('extension/connect/', ExtensionConnectView.as_view(), name='extension-connect'),
    path('extension/disconnect/', ExtensionDisconnectView.as_view(), name='extension-disconnect'),
    path('extension/profile/', ExtensionProfileView.as_view(), name='extension-profile'),
    path('extension/draft/', ExtensionDraftApplicationView.as_view(), name='extension-draft'),
    path(
        'extension/<int:application_id>/confirm-submission/',
        ExtensionConfirmSubmissionView.as_view(),
        name='extension-confirm-submission',
    ),
]
