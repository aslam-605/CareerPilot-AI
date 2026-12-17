from django.urls import path

from .views import (
    DismissRecommendationView,
    JobDetailView,
    JobMatchView,
    JobRecommendationsView,
    JobSearchView,
    SavedJobDetailView,
    SavedJobListView,
)


urlpatterns = [
    path('', JobSearchView.as_view(), name='job-search'),
    path('recommendations/', JobRecommendationsView.as_view(), name='job-recommendations'),
    path('<int:pk>/', JobDetailView.as_view(), name='job-detail'),
    path('<int:pk>/match/', JobMatchView.as_view(), name='job-match'),
    path('<int:pk>/save/', SavedJobListView.as_view(), name='job-save'),
    path('<int:pk>/unsave/', SavedJobDetailView.as_view(), name='job-unsave'),
    path('<int:pk>/dismiss/', DismissRecommendationView.as_view(), name='job-dismiss'),
    path('saved/', SavedJobListView.as_view(), name='job-saved-list'),
]
