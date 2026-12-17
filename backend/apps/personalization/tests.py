from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.exceptions import ValidationError
from rest_framework.test import APITestCase

from apps.profiles.models import (
    CareerGoal,
    CareerPreference,
    Certification,
    Education,
    Experience,
    Project,
    Skill,
    UserProfile,
    UserSkill,
)

from .models import (
    AIProfileContext,
    ChangeSource,
    ConfirmationStatus,
    EmbeddingIndexMetadata,
    ProfileChangeHistory,
    ProfileSection,
)
from .services import record_profile_suggestion

User = get_user_model()


class PersonalizationApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='memory-owner@example.com',
            password='Secure-Memory-Passphrase-984!',
        )
        self.other_user = User.objects.create_user(
            email='memory-other@example.com',
            password='Another-Memory-Passphrase-648!',
        )
        self.client.force_authenticate(self.user)

    def data(self, response):
        return response.data['data']

    def test_complete_profile_builds_context_from_approved_records(self):
        profile = UserProfile.objects.create(
            user=self.user,
            full_name='Taylor Example',
            phone_number='555-0100',
            headline='Backend developer',
            professional_summary='Builds reliable APIs.',
            current_location='Toronto',
            preferred_locations=['Toronto'],
        )
        Education.objects.create(
            user=self.user,
            institution='North University',
            degree='Bachelor of Science',
            field_of_study='Computer Science',
            start_date='2020-09-01',
            end_date='2024-05-30',
        )
        skill = Skill.objects.create(
            name='Python',
            category=Skill.Category.PROGRAMMING_LANGUAGE,
        )
        UserSkill.objects.create(
            user=self.user,
            skill=skill,
            proficiency_level='advanced',
            years_of_experience='3.5',
        )
        Project.objects.create(
            user=self.user,
            title='Portfolio API',
            description='A project portfolio service.',
            technologies_used=['Django', 'MySQL'],
        )
        Experience.objects.create(
            user=self.user,
            company_name='Example Labs',
            job_title='Developer',
            employment_type='internship',
            start_date='2023-01-01',
            currently_working=True,
            description='Built API endpoints.',
        )
        Certification.objects.create(
            user=self.user,
            name='Cloud Fundamentals',
            issuing_organization='Example Academy',
            issue_date='2024-03-01',
        )
        CareerPreference.objects.create(
            user=self.user,
            preferred_job_roles=['Backend developer'],
            expected_salary_min='60000.00',
        )
        CareerGoal.objects.create(
            user=self.user,
            target_role='Senior backend developer',
        )

        response = self.client.get(reverse('ai-memory-context'))

        self.assertEqual(response.status_code, 200)
        context = self.data(response)
        self.assertEqual(context['schema_version'], 1)
        self.assertEqual(context['metadata']['approval_status'], 'approved')
        self.assertEqual(context['metadata']['source'], 'authoritative_profile_records')
        self.assertEqual(
            context['sections']['personal_information']['full_name'],
            'Taylor Example',
        )
        self.assertEqual(
            context['sections']['professional_summary']['headline'],
            'Backend developer',
        )
        for section in (
            'education',
            'skills',
            'projects',
            'experience',
            'certifications',
            'career_preferences',
            'career_goals',
        ):
            self.assertTrue(context['sections'][section])
        self.assertNotIn('phone_number', context['sections']['personal_information'])
        self.assertNotIn('email', str(context))
        self.assertEqual(AIProfileContext.objects.get(user=self.user).context_version, 1)
        self.assertEqual(profile.user, self.user)

    def test_empty_profile_returns_stable_empty_sections_without_empty_fields(self):
        response = self.client.get(reverse('ai-memory-context'))

        self.assertEqual(response.status_code, 200)
        sections = self.data(response)['sections']
        self.assertEqual(sections['personal_information'], {})
        self.assertEqual(sections['professional_summary'], {})
        self.assertEqual(sections['education'], [])
        self.assertEqual(sections['skills'], [])
        self.assertEqual(sections['career_preferences'], {})
        self.assertEqual(sections['career_goals'], {})

    def test_pending_suggestion_is_not_in_context_or_applied_automatically(self):
        profile = UserProfile.objects.create(
            user=self.user,
            headline='Approved headline',
        )
        suggestion = record_profile_suggestion(
            self.user,
            ProfileSection.PROFESSIONAL_SUMMARY,
            'headline',
            'Approved headline',
            'Unreviewed imported headline',
            source=ChangeSource.RESUME_IMPORT,
            related_record_id=profile.pk,
        )

        context_response = self.client.get(reverse('ai-memory-context'))
        suggestions_response = self.client.get(reverse('ai-memory-suggestions'))

        self.assertEqual(context_response.status_code, 200)
        self.assertEqual(
            self.data(context_response)['sections']['professional_summary']['headline'],
            'Approved headline',
        )
        self.assertNotIn('Unreviewed imported headline', str(self.data(context_response)))
        self.assertEqual(len(self.data(suggestions_response)), 1)
        profile.refresh_from_db()
        self.assertEqual(profile.headline, 'Approved headline')
        self.assertEqual(suggestion.confirmation_status, ConfirmationStatus.PENDING)

    def test_profile_update_records_change_and_refreshes_context(self):
        profile_url = reverse('profile-detail')
        initial_context = self.data(self.client.get(reverse('ai-memory-context')))
        self.assertEqual(initial_context['metadata']['context_version'], 1)

        update = self.client.patch(
            profile_url,
            {'headline': 'Platform engineer'},
            format='json',
        )

        self.assertEqual(update.status_code, 200)
        updated_context = self.data(self.client.get(reverse('ai-memory-context')))
        self.assertEqual(updated_context['metadata']['context_version'], 2)
        self.assertEqual(
            updated_context['sections']['professional_summary']['headline'],
            'Platform engineer',
        )
        change = ProfileChangeHistory.objects.get(
            user=self.user,
            section=ProfileSection.PROFESSIONAL_SUMMARY,
            field_name='headline',
        )
        self.assertEqual(change.previous_value, '')
        self.assertEqual(change.new_value, 'Platform engineer')
        self.assertEqual(change.source, ChangeSource.MANUAL_EDIT)
        self.assertEqual(change.confirmation_status, ConfirmationStatus.CONFIRMED)
        self.assertIsNotNone(change.confirmed_at)

    def test_unrelated_personal_field_does_not_refresh_ai_context(self):
        self.client.get(reverse('ai-memory-context'))
        context_before = AIProfileContext.objects.get(user=self.user)
        version_before = context_before.context_version
        synced_at_before = context_before.last_synced_at

        response = self.client.patch(
            reverse('profile-detail'),
            {'phone_number': '555-0188'},
            format='json',
        )
        self.assertEqual(response.status_code, 200)

        status = self.data(self.client.get(reverse('ai-memory-status')))
        self.assertEqual(status['context_version'], version_before)
        context_after = AIProfileContext.objects.get(user=self.user)
        self.assertEqual(context_after.context_version, version_before)
        self.assertEqual(context_after.last_synced_at, synced_at_before)
        self.assertTrue(
            ProfileChangeHistory.objects.filter(
                user=self.user,
                section=ProfileSection.PERSONAL_INFORMATION,
                field_name='phone_number',
            ).exists()
        )

    def test_child_record_history_tracks_update_values(self):
        create = self.client.post(
            reverse('profile-education-list'),
            {
                'institution': 'North University',
                'degree': 'Bachelor',
                'field_of_study': 'Computer Science',
                'start_date': '2020-09-01',
            },
            format='json',
        )
        self.assertEqual(create.status_code, 201)
        record_id = self.data(create)['id']

        update = self.client.patch(
            reverse('profile-education-detail', args=[record_id]),
            {'grade': 'Honors'},
            format='json',
        )

        self.assertEqual(update.status_code, 200)
        change = ProfileChangeHistory.objects.get(
            user=self.user,
            section=ProfileSection.EDUCATION,
            related_record_id=record_id,
            field_name='grade',
            new_value='Honors',
        )
        self.assertEqual(change.previous_value, '')
        self.assertEqual(change.new_value, 'Honors')

    def test_accepting_suggestion_updates_profile_and_confirms_history(self):
        profile = UserProfile.objects.create(
            user=self.user,
            professional_summary='Approved summary',
        )
        suggestion = record_profile_suggestion(
            self.user,
            ProfileSection.PROFESSIONAL_SUMMARY,
            'professional_summary',
            'Approved summary',
            'Updated imported summary',
            related_record_id=profile.pk,
        )

        response = self.client.post(
            reverse('ai-memory-suggestion-accept', args=[suggestion.pk]),
            {},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        profile.refresh_from_db()
        suggestion.refresh_from_db()
        self.assertEqual(profile.professional_summary, 'Updated imported summary')
        self.assertEqual(suggestion.confirmation_status, ConfirmationStatus.CONFIRMED)
        self.assertIsNotNone(suggestion.confirmed_at)
        self.assertEqual(
            AIProfileContext.objects.get(user=self.user).context['sections']
            ['professional_summary']['professional_summary'],
            'Updated imported summary',
        )

    def test_rejecting_suggestion_preserves_approved_profile_value(self):
        profile = UserProfile.objects.create(
            user=self.user,
            headline='Approved headline',
        )
        suggestion = record_profile_suggestion(
            self.user,
            ProfileSection.PROFESSIONAL_SUMMARY,
            'headline',
            'Approved headline',
            'Rejected headline',
            source=ChangeSource.AI_SUGGESTION,
            related_record_id=profile.pk,
        )

        response = self.client.post(
            reverse('ai-memory-suggestion-reject', args=[suggestion.pk]),
            {},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        profile.refresh_from_db()
        suggestion.refresh_from_db()
        self.assertEqual(profile.headline, 'Approved headline')
        self.assertEqual(suggestion.confirmation_status, ConfirmationStatus.REJECTED)
        self.assertIsNone(suggestion.confirmed_at)

    def test_outdated_suggestion_cannot_overwrite_a_newer_approved_value(self):
        profile = UserProfile.objects.create(user=self.user, headline='Original')
        suggestion = record_profile_suggestion(
            self.user,
            ProfileSection.PROFESSIONAL_SUMMARY,
            'headline',
            'Original',
            'Imported suggestion',
            related_record_id=profile.pk,
        )
        profile.headline = 'Newer manual value'
        profile.save(update_fields=('headline', 'updated_at'))

        response = self.client.post(
            reverse('ai-memory-suggestion-accept', args=[suggestion.pk]),
            {},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        profile.refresh_from_db()
        suggestion.refresh_from_db()
        self.assertEqual(profile.headline, 'Newer manual value')
        self.assertEqual(suggestion.confirmation_status, ConfirmationStatus.PENDING)

    def test_history_and_suggestions_are_scoped_to_the_authenticated_user(self):
        profile = UserProfile.objects.create(user=self.other_user, headline='Private')
        suggestion = record_profile_suggestion(
            self.other_user,
            ProfileSection.PROFESSIONAL_SUMMARY,
            'headline',
            'Private',
            'Private suggestion',
            related_record_id=profile.pk,
        )
        ProfileChangeHistory.objects.create(
            user=self.other_user,
            section=ProfileSection.PROFESSIONAL_SUMMARY,
            related_record_id=profile.pk,
            field_name='headline',
            previous_value='',
            new_value='Private',
            source=ChangeSource.MANUAL_EDIT,
            confirmation_status=ConfirmationStatus.CONFIRMED,
        )

        history = self.client.get(reverse('ai-memory-history'))
        suggestions = self.client.get(reverse('ai-memory-suggestions'))
        accept = self.client.post(
            reverse('ai-memory-suggestion-accept', args=[suggestion.pk]),
            {},
            format='json',
        )
        reject = self.client.post(
            reverse('ai-memory-suggestion-reject', args=[suggestion.pk]),
            {},
            format='json',
        )

        self.assertEqual(history.status_code, 200)
        self.assertEqual(self.data(history), [])
        self.assertEqual(self.data(suggestions), [])
        self.assertEqual(accept.status_code, 404)
        self.assertEqual(reject.status_code, 404)
        suggestion.refresh_from_db()
        self.assertEqual(suggestion.confirmation_status, ConfirmationStatus.PENDING)

    def test_every_memory_endpoint_requires_authentication(self):
        profile = UserProfile.objects.create(user=self.user, headline='Developer')
        suggestion = record_profile_suggestion(
            self.user,
            ProfileSection.PROFESSIONAL_SUMMARY,
            'headline',
            'Developer',
            'Suggested',
            related_record_id=profile.pk,
        )
        paths_and_methods = (
            (reverse('ai-memory-context'), 'get'),
            (reverse('ai-memory-history'), 'get'),
            (reverse('ai-memory-suggestions'), 'get'),
            (reverse('ai-memory-suggestion-accept', args=[suggestion.pk]), 'post'),
            (reverse('ai-memory-suggestion-reject', args=[suggestion.pk]), 'post'),
            (reverse('ai-memory-sync'), 'post'),
            (reverse('ai-memory-status'), 'get'),
        )
        self.client.force_authenticate(user=None)

        for path, method in paths_and_methods:
            with self.subTest(path=path):
                response = getattr(self.client, method)(path, {}, format='json')
                self.assertEqual(response.status_code, 401)

    def test_sync_endpoint_and_status_report_context_and_embedding_readiness(self):
        initial = self.client.get(reverse('ai-memory-status'))
        self.assertEqual(initial.status_code, 200)
        self.assertEqual(self.data(initial)['sync_status'], 'synced')
        self.assertFalse(self.data(initial)['needs_refresh'])
        self.assertEqual(
            self.data(initial)['embedding']['indexing_status'],
            EmbeddingIndexMetadata.IndexingStatus.NOT_INDEXED,
        )

        sync = self.client.post(reverse('ai-memory-sync'), {}, format='json')

        self.assertEqual(sync.status_code, 200)
        status = self.data(sync)
        self.assertEqual(status['sync_status'], 'synced')
        self.assertIsNotNone(status['last_synced_at'])
        self.assertEqual(
            status['embedding']['context_version'],
            status['context_version'],
        )
        self.assertEqual(
            EmbeddingIndexMetadata.objects.get(user=self.user).indexing_status,
            EmbeddingIndexMetadata.IndexingStatus.NOT_INDEXED,
        )

    def test_repeated_manual_sync_is_stable_and_does_not_increment_version(self):
        initial = self.data(self.client.get(reverse('ai-memory-context')))
        record = AIProfileContext.objects.get(user=self.user)
        initial_hash = record.context_hash
        initial_version = record.context_version

        first_sync = self.client.post(reverse('ai-memory-sync'), {}, format='json')
        second_sync = self.client.post(reverse('ai-memory-sync'), {}, format='json')

        self.assertEqual(first_sync.status_code, 200)
        self.assertEqual(second_sync.status_code, 200)
        record.refresh_from_db()
        self.assertFalse(record.needs_refresh)
        self.assertEqual(record.sync_status, AIProfileContext.SyncStatus.SYNCED)
        self.assertEqual(record.context_version, initial_version)
        self.assertEqual(record.context_hash, initial_hash)
        self.assertEqual(initial['metadata']['context_version'], initial_version)

    def test_repeated_accept_and_reject_requests_are_rejected_as_not_pending(self):
        profile = UserProfile.objects.create(
            user=self.user,
            headline='Original headline',
        )
        accepted = record_profile_suggestion(
            self.user,
            ProfileSection.PROFESSIONAL_SUMMARY,
            'headline',
            'Original headline',
            'Accepted headline',
            related_record_id=profile.pk,
        )
        accepted_accept = reverse(
            'ai-memory-suggestion-accept',
            args=[accepted.pk],
        )
        self.assertEqual(
            self.client.post(accepted_accept, {}, format='json').status_code,
            200,
        )
        self.assertEqual(
            self.client.post(accepted_accept, {}, format='json').status_code,
            404,
        )

        rejected = record_profile_suggestion(
            self.user,
            ProfileSection.PROFESSIONAL_SUMMARY,
            'headline',
            'Accepted headline',
            'Rejected headline',
            related_record_id=profile.pk,
        )
        rejected_reject = reverse(
            'ai-memory-suggestion-reject',
            args=[rejected.pk],
        )
        self.assertEqual(
            self.client.post(rejected_reject, {}, format='json').status_code,
            200,
        )
        self.assertEqual(
            self.client.post(rejected_reject, {}, format='json').status_code,
            404,
        )

        accepted.refresh_from_db()
        rejected.refresh_from_db()
        self.assertEqual(accepted.confirmation_status, ConfirmationStatus.CONFIRMED)
        self.assertEqual(rejected.confirmation_status, ConfirmationStatus.REJECTED)
        self.assertEqual(
            self.data(self.client.get(reverse('ai-memory-suggestions'))),
            [],
        )

    def test_context_and_hash_change_for_skills_but_not_phone_number(self):
        profile = UserProfile.objects.create(
            user=self.user,
            phone_number='555-0100',
        )
        skill = Skill.objects.create(name='Python', category='programming_language')
        user_skill = UserSkill.objects.create(
            user=self.user,
            skill=skill,
            proficiency_level='advanced',
            years_of_experience='2',
        )

        initial = self.data(self.client.get(reverse('ai-memory-context')))
        record = AIProfileContext.objects.get(user=self.user)
        initial_hash = record.context_hash
        initial_version = record.context_version

        user_skill.proficiency_level = 'expert'
        user_skill.save(update_fields=('proficiency_level',))
        updated = self.data(self.client.get(reverse('ai-memory-context')))
        record.refresh_from_db()
        self.assertEqual(
            updated['sections']['skills'][0]['proficiency_level'],
            'expert',
        )
        self.assertNotEqual(record.context_hash, initial_hash)
        self.assertEqual(record.context_version, initial_version + 1)

        relevant_hash = record.context_hash
        relevant_version = record.context_version
        profile.phone_number = '555-0199'
        profile.save(update_fields=('phone_number', 'updated_at'))
        phone_updated = self.data(self.client.get(reverse('ai-memory-context')))
        record.refresh_from_db()

        self.assertEqual(record.context_hash, relevant_hash)
        self.assertEqual(record.context_version, relevant_version)
        self.assertNotIn(
            'phone_number',
            phone_updated['sections']['personal_information'],
        )

    def test_context_refresh_detects_direct_profile_updates(self):
        profile = UserProfile.objects.create(user=self.user, headline='Developer')
        first = self.data(self.client.get(reverse('ai-memory-context')))
        profile.headline = 'Principal developer'
        profile.save(update_fields=('headline', 'updated_at'))

        refreshed = self.data(self.client.get(reverse('ai-memory-context')))

        self.assertEqual(first['metadata']['context_version'], 1)
        self.assertEqual(refreshed['metadata']['context_version'], 2)
        self.assertEqual(
            refreshed['sections']['professional_summary']['headline'],
            'Principal developer',
        )

    def test_suggestion_service_rejects_unapproved_or_unsupported_fields(self):
        with self.assertRaises(ValidationError):
            record_profile_suggestion(
                self.user,
                ProfileSection.PERSONAL_INFORMATION,
                'password',
                None,
                'not-allowed',
            )
