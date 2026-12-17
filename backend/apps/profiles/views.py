from django.db import IntegrityError, transaction
from rest_framework import generics, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.personalization.models import ChangeSource
from apps.personalization.services import record_model_changes, sync_profile_context

from .models import (
    CareerGoal,
    CareerPreference,
    Certification,
    Education,
    Experience,
    Project,
    UserProfile,
    UserSkill,
)
from .serializers import (
    CareerGoalSerializer,
    CareerPreferenceSerializer,
    CertificationSerializer,
    EducationSerializer,
    ExperienceSerializer,
    ProjectSerializer,
    UserProfileSerializer,
    UserSkillSerializer,
)
from .services import get_onboarding_progress, sync_onboarding_status


class APIEnvelopeMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        if (
            200 <= response.status_code < 300
            and response.status_code != 204
            and not (
                isinstance(response.data, dict)
                and 'success' in response.data
            )
        ):
            response.data = {
                'success': True,
                'message': self.get_success_message(),
                'data': response.data,
            }
        return response

    def get_success_message(self):
        return 'Profile data retrieved successfully.'


class UserProfileView(APIEnvelopeMixin, generics.RetrieveUpdateAPIView):
    serializer_class = UserProfileSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        profile, _ = UserProfile.objects.get_or_create(user=self.request.user)
        return profile

    def get_success_message(self):
        if self.request.method == 'PATCH' or self.request.method == 'PUT':
            return 'Profile updated successfully.'
        return 'Profile retrieved successfully.'

    def perform_update(self, serializer):
        with transaction.atomic():
            previous_values = serializer.to_representation(serializer.instance)
            profile = serializer.save()
            synced_profile = sync_onboarding_status(profile.user)
            if synced_profile is not None:
                profile.onboarding_completed = synced_profile.onboarding_completed
                profile.updated_at = synced_profile.updated_at
            context_changed = record_model_changes(
                self.request.user,
                profile,
                previous_values,
                serializer.to_representation(profile),
            )
            if context_changed:
                sync_profile_context(self.request.user)


class UserOwnedSingletonView(APIEnvelopeMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated]
    model = None

    def get_object(self):
        instance, _ = self.model.objects.get_or_create(user=self.request.user)
        return instance

    def get_success_message(self):
        return f'{self.model._meta.verbose_name.title()} retrieved successfully.'

    def perform_update(self, serializer):
        with transaction.atomic():
            previous_values = serializer.to_representation(serializer.instance)
            instance = serializer.save()
            sync_onboarding_status(self.request.user)
            context_changed = record_model_changes(
                self.request.user,
                instance,
                previous_values,
                serializer.to_representation(instance),
            )
            if context_changed:
                sync_profile_context(self.request.user)


class CareerPreferenceView(UserOwnedSingletonView):
    model = CareerPreference
    serializer_class = CareerPreferenceSerializer


class CareerGoalView(UserOwnedSingletonView):
    model = CareerGoal
    serializer_class = CareerGoalSerializer


class OnboardingProgressView(APIEnvelopeMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(get_onboarding_progress(request.user))

    def get_success_message(self):
        return 'Onboarding progress retrieved successfully.'


class UserOwnedModelViewSet(APIEnvelopeMixin, viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    model = None
    queryset = None
    serializer_class = None

    def get_queryset(self):
        queryset = (
            self.queryset
            if self.queryset is not None
            else self.model.objects.all()
        )
        return queryset.filter(user=self.request.user)

    def get_success_message(self):
        messages = {
            'list': 'Profile records retrieved successfully.',
            'retrieve': 'Profile record retrieved successfully.',
            'create': 'Profile record created successfully.',
            'update': 'Profile record updated successfully.',
            'partial_update': 'Profile record updated successfully.',
        }
        return messages.get(self.action, 'Profile request completed successfully.')

    def after_create(self, instance):
        return None

    def perform_create(self, serializer):
        try:
            with transaction.atomic():
                instance = serializer.save(user=self.request.user)
                self.after_create(instance)
                context_changed = record_model_changes(
                    self.request.user,
                    instance,
                    {},
                    serializer.to_representation(instance),
                )
                sync_onboarding_status(self.request.user)
                if context_changed:
                    sync_profile_context(self.request.user)
        except IntegrityError as exc:
            raise ValidationError(
                'A conflicting profile record already exists.'
            ) from exc

    def perform_update(self, serializer):
        try:
            with transaction.atomic():
                previous_values = serializer.to_representation(serializer.instance)
                instance = serializer.save()
                sync_onboarding_status(self.request.user)
                context_changed = record_model_changes(
                    self.request.user,
                    instance,
                    previous_values,
                    serializer.to_representation(instance),
                )
                if context_changed:
                    sync_profile_context(self.request.user)
        except IntegrityError as exc:
            raise ValidationError(
                'A conflicting profile record already exists.'
            ) from exc

    def perform_destroy(self, instance):
        with transaction.atomic():
            previous_values = self.get_serializer(instance).data
            instance.delete()
            context_changed = record_model_changes(
                self.request.user,
                instance,
                previous_values,
                {},
            )
            sync_onboarding_status(self.request.user)
            if context_changed:
                sync_profile_context(self.request.user)


class EducationViewSet(UserOwnedModelViewSet):
    model = Education
    queryset = Education.objects.all()
    serializer_class = EducationSerializer


class ExperienceViewSet(UserOwnedModelViewSet):
    model = Experience
    queryset = Experience.objects.all()
    serializer_class = ExperienceSerializer

    def after_create(self, instance):
        _clear_profile_choice(instance.user, 'is_fresher')


class UserSkillViewSet(UserOwnedModelViewSet):
    model = UserSkill
    queryset = UserSkill.objects.select_related('skill').all()
    serializer_class = UserSkillSerializer


class ProjectViewSet(UserOwnedModelViewSet):
    model = Project
    queryset = Project.objects.all()
    serializer_class = ProjectSerializer


class CertificationViewSet(UserOwnedModelViewSet):
    model = Certification
    queryset = Certification.objects.all()
    serializer_class = CertificationSerializer

    def after_create(self, instance):
        _clear_profile_choice(instance.user, 'no_certifications_yet')


def _clear_profile_choice(user, field_name):
    profile = UserProfile.objects.filter(user=user).first()
    if profile and getattr(profile, field_name):
        previous_values = {field_name: getattr(profile, field_name)}
        setattr(profile, field_name, False)
        profile.save(update_fields=(field_name, 'updated_at'))
        record_model_changes(
            user,
            profile,
            previous_values,
            {field_name: getattr(profile, field_name)},
            source=ChangeSource.SYSTEM_UPDATE,
        )
