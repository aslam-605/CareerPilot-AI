from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import (
    ResumeCertificationViewSet,
    ResumeCustomSectionViewSet,
    ResumeEducationViewSet,
    ResumeExperienceViewSet,
    ResumeProjectViewSet,
    ResumeSkillViewSet,
    ResumeVersionDetailView,
    ResumeVersionRestoreView,
    ResumeViewSet,
)


resume_router = SimpleRouter()
resume_router.register('', ResumeViewSet, basename='resume')


def child_patterns(viewset, basename):
    router = SimpleRouter()
    router.register('', viewset, basename=basename)
    return router.urls


urlpatterns = [
    path('', include(resume_router.urls)),
    path(
        '<int:resume_id>/education/',
        include(child_patterns(ResumeEducationViewSet, 'resume-education')),
    ),
    path(
        '<int:resume_id>/experience/',
        include(child_patterns(ResumeExperienceViewSet, 'resume-experience')),
    ),
    path(
        '<int:resume_id>/projects/',
        include(child_patterns(ResumeProjectViewSet, 'resume-project')),
    ),
    path(
        '<int:resume_id>/skills/',
        include(child_patterns(ResumeSkillViewSet, 'resume-skill')),
    ),
    path(
        '<int:resume_id>/certifications/',
        include(child_patterns(ResumeCertificationViewSet, 'resume-certification')),
    ),
    path(
        '<int:resume_id>/sections/',
        include(child_patterns(ResumeCustomSectionViewSet, 'resume-section')),
    ),
    path(
        '<int:resume_id>/versions/<int:version_id>/',
        ResumeVersionDetailView.as_view(),
        name='resume-version-detail',
    ),
    path(
        '<int:resume_id>/versions/restore/<int:version_id>/',
        ResumeVersionRestoreView.as_view(),
        name='resume-version-restore',
    ),
]
