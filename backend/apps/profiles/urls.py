from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import (
    CareerGoalView,
    CareerPreferenceView,
    CertificationViewSet,
    EducationViewSet,
    ExperienceViewSet,
    OnboardingProgressView,
    ProjectViewSet,
    UserProfileView,
    UserSkillViewSet,
)

router = SimpleRouter()
router.register('education', EducationViewSet, basename='profile-education')
router.register('experience', ExperienceViewSet, basename='profile-experience')
router.register('skills', UserSkillViewSet, basename='profile-skill')
router.register('projects', ProjectViewSet, basename='profile-project')
router.register(
    'certifications',
    CertificationViewSet,
    basename='profile-certification',
)

urlpatterns = [
    path('', UserProfileView.as_view(), name='profile-detail'),
    path('preferences/', CareerPreferenceView.as_view(), name='profile-preferences'),
    path('goals/', CareerGoalView.as_view(), name='profile-goals'),
    path(
        'onboarding-progress/',
        OnboardingProgressView.as_view(),
        name='profile-onboarding-progress',
    ),
    path('', include(router.urls)),
]
