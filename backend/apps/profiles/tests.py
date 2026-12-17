from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import (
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

User = get_user_model()


class ProfileApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='profile-owner@example.com',
            password='Secure-Profile-Passphrase-984!',
        )
        self.other_user = User.objects.create_user(
            email='other-owner@example.com',
            password='Another-Secure-Passphrase-648!',
        )
        self.client.force_authenticate(self.user)

    def data(self, response):
        return response.data['data']

    def test_profile_is_created_on_retrieval_and_can_be_updated(self):
        response = self.client.get(reverse('profile-detail'))

        self.assertEqual(response.status_code, 200)
        profile = UserProfile.objects.get(user=self.user)
        self.assertFalse(profile.onboarding_completed)

        update = self.client.patch(
            reverse('profile-detail'),
            {
                'full_name': 'Taylor Example',
                'current_location': 'Toronto',
                'headline': 'Software developer',
                'professional_summary': 'I build accessible web applications.',
            },
            format='json',
        )

        self.assertEqual(update.status_code, 200)
        self.assertEqual(self.data(update)['full_name'], 'Taylor Example')
        profile.refresh_from_db()
        self.assertEqual(profile.current_location, 'Toronto')
        self.assertFalse(profile.onboarding_completed)

    def test_education_crud_uses_authenticated_user(self):
        response = self.client.post(
            reverse('profile-education-list'),
            {
                'user': self.other_user.pk,
                'institution': 'North University',
                'degree': 'Bachelor of Science',
                'field_of_study': 'Computer Science',
                'start_date': '2020-09-01',
                'end_date': '2024-05-30',
            },
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        record_id = self.data(response)['id']
        record = Education.objects.get(pk=record_id)
        self.assertEqual(record.user, self.user)

        detail_url = reverse('profile-education-detail', args=[record_id])
        self.assertEqual(self.client.get(detail_url).status_code, 200)
        update = self.client.patch(
            detail_url,
            {'grade': 'Honors'},
            format='json',
        )
        self.assertEqual(update.status_code, 200)
        record.refresh_from_db()
        self.assertEqual(record.grade, 'Honors')

        delete = self.client.delete(detail_url)
        self.assertEqual(delete.status_code, 204)
        self.assertFalse(Education.objects.filter(pk=record_id).exists())

    def test_experience_crud(self):
        response = self.client.post(
            reverse('profile-experience-list'),
            {
                'company_name': 'Example Labs',
                'job_title': 'Developer',
                'employment_type': 'full_time',
                'start_date': '2022-01-01',
                'currently_working': True,
                'description': 'Developed and maintained web services.',
                'technologies_used': ['Python', 'Django'],
            },
            format='json',
        )
        self.assertEqual(response.status_code, 201)
        record_id = self.data(response)['id']
        record = Experience.objects.get(pk=record_id)
        self.assertEqual(record.user, self.user)

        detail_url = reverse('profile-experience-detail', args=[record_id])
        update = self.client.patch(
            detail_url,
            {'location': 'Remote'},
            format='json',
        )
        self.assertEqual(update.status_code, 200)
        record.refresh_from_db()
        self.assertEqual(record.location, 'Remote')

        self.assertEqual(self.client.delete(detail_url).status_code, 204)
        self.assertFalse(Experience.objects.filter(pk=record_id).exists())

    def test_skills_crud_and_duplicate_prevention(self):
        url = reverse('profile-skill-list')
        response = self.client.post(
            url,
            {
                'name': 'Python',
                'category': 'programming_language',
                'proficiency_level': 'advanced',
                'years_of_experience': '4.5',
            },
            format='json',
        )
        self.assertEqual(response.status_code, 201)
        link_id = self.data(response)['id']
        self.assertEqual(UserSkill.objects.get(pk=link_id).user, self.user)
        self.assertEqual(Skill.objects.count(), 1)

        duplicate = self.client.post(
            url,
            {
                'name': 'PYTHON',
                'category': 'programming_language',
                'proficiency_level': 'intermediate',
            },
            format='json',
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertEqual(UserSkill.objects.filter(user=self.user).count(), 1)

        detail_url = reverse('profile-skill-detail', args=[link_id])
        update = self.client.patch(
            detail_url,
            {'proficiency_level': 'expert'},
            format='json',
        )
        self.assertEqual(update.status_code, 200)
        self.assertEqual(UserSkill.objects.get(pk=link_id).proficiency_level, 'expert')

        self.assertEqual(self.client.delete(detail_url).status_code, 204)
        self.assertFalse(UserSkill.objects.filter(pk=link_id).exists())
        self.assertEqual(Skill.objects.count(), 1)

    def test_projects_crud(self):
        response = self.client.post(
            reverse('profile-project-list'),
            {
                'title': 'Portfolio API',
                'description': 'A REST API for managing portfolio entries.',
                'technologies_used': ['Django REST Framework'],
                'start_date': '2024-01-01',
            },
            format='json',
        )
        self.assertEqual(response.status_code, 201)
        project_id = self.data(response)['id']
        project = Project.objects.get(pk=project_id)
        self.assertEqual(project.user, self.user)

        detail_url = reverse('profile-project-detail', args=[project_id])
        update = self.client.patch(
            detail_url,
            {'title': 'Portfolio Service'},
            format='json',
        )
        self.assertEqual(update.status_code, 200)
        project.refresh_from_db()
        self.assertEqual(project.title, 'Portfolio Service')

        self.assertEqual(self.client.delete(detail_url).status_code, 204)
        self.assertFalse(Project.objects.filter(pk=project_id).exists())

    def test_certification_crud(self):
        response = self.client.post(
            reverse('profile-certification-list'),
            {
                'name': 'Cloud Fundamentals',
                'issuing_organization': 'Example Academy',
                'issue_date': '2024-03-01',
                'expiry_date': '2027-03-01',
            },
            format='json',
        )
        self.assertEqual(response.status_code, 201)
        certification_id = self.data(response)['id']
        certification = Certification.objects.get(pk=certification_id)
        self.assertEqual(certification.user, self.user)

        detail_url = reverse(
            'profile-certification-detail',
            args=[certification_id],
        )
        update = self.client.patch(
            detail_url,
            {'credential_url': 'https://example.com/credential'},
            format='json',
        )
        self.assertEqual(update.status_code, 200)
        certification.refresh_from_db()
        self.assertEqual(
            certification.credential_url,
            'https://example.com/credential',
        )

        self.assertEqual(self.client.delete(detail_url).status_code, 204)
        self.assertFalse(Certification.objects.filter(pk=certification_id).exists())

    def test_preferences_and_goals_are_owned_singletons(self):
        preferences_response = self.client.patch(
            reverse('profile-preferences'),
            {
                'preferred_job_roles': ['Backend developer'],
                'preferred_locations': ['Toronto'],
                'preferred_work_mode': 'hybrid',
                'expected_salary_min': '80000.00',
                'expected_salary_max': '120000.00',
            },
            format='json',
        )
        self.assertEqual(preferences_response.status_code, 200)
        self.assertEqual(CareerPreference.objects.get(user=self.user).user, self.user)

        goals_response = self.client.patch(
            reverse('profile-goals'),
            {
                'short_term_goal': 'Build production experience.',
                'target_role': 'Senior backend developer',
            },
            format='json',
        )
        self.assertEqual(goals_response.status_code, 200)
        goal = CareerGoal.objects.get(user=self.user)
        self.assertEqual(goal.target_role, 'Senior backend developer')

    def test_profile_endpoints_require_authentication(self):
        self.client.force_authenticate(user=None)
        paths = (
            reverse('profile-detail'),
            reverse('profile-education-list'),
            reverse('profile-experience-list'),
            reverse('profile-skill-list'),
            reverse('profile-project-list'),
            reverse('profile-certification-list'),
            reverse('profile-preferences'),
            reverse('profile-goals'),
            reverse('profile-onboarding-progress'),
        )

        for path in paths:
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 401)

    def test_user_cannot_access_another_users_records(self):
        record = Education.objects.create(
            user=self.other_user,
            institution='Other University',
            degree='Bachelor',
            field_of_study='Mathematics',
            start_date='2020-09-01',
        )
        detail_url = reverse('profile-education-detail', args=[record.pk])

        self.assertEqual(self.client.get(detail_url).status_code, 404)
        self.assertEqual(
            self.client.patch(
                detail_url,
                {'institution': 'Changed'},
                format='json',
            ).status_code,
            404,
        )
        self.assertEqual(self.client.delete(detail_url).status_code, 404)
        self.assertEqual(
            list(
                self.client.get(reverse('profile-education-list')).data['data']
            ),
            [],
        )
        record.refresh_from_db()
        self.assertEqual(record.institution, 'Other University')

        profile_response = self.client.get(reverse('profile-detail'))
        self.assertEqual(self.data(profile_response)['user'], self.user.pk)

    def test_invalid_dates_and_salary_ranges_are_rejected(self):
        education_response = self.client.post(
            reverse('profile-education-list'),
            {
                'institution': 'North University',
                'degree': 'Bachelor',
                'field_of_study': 'Computer Science',
                'start_date': '2024-01-01',
                'end_date': '2023-01-01',
            },
            format='json',
        )
        self.assertEqual(education_response.status_code, 400)
        self.assertFalse(Education.objects.exists())

        project_response = self.client.post(
            reverse('profile-project-list'),
            {
                'title': 'Invalid timeline',
                'description': 'Dates are reversed.',
                'start_date': '2024-01-01',
                'end_date': '2023-01-01',
            },
            format='json',
        )
        self.assertEqual(project_response.status_code, 400)
        self.assertFalse(Project.objects.exists())

        preferences_response = self.client.patch(
            reverse('profile-preferences'),
            {
                'expected_salary_min': '120000',
                'expected_salary_max': '80000',
            },
            format='json',
        )
        self.assertEqual(preferences_response.status_code, 400)

    def test_onboarding_progress_reports_weighted_missing_sections(self):
        initial = self.client.get(reverse('profile-onboarding-progress'))
        self.assertEqual(initial.status_code, 200)
        initial_progress = self.data(initial)
        self.assertEqual(initial_progress['completion_percentage'], 0)
        self.assertEqual(len(initial_progress['missing_sections']), 8)
        self.assertEqual(
            sum(section['weight'] for section in initial_progress['sections']),
            100,
        )

        self.client.patch(
            reverse('profile-detail'),
            {
                'full_name': 'Taylor Example',
                'current_location': 'Toronto',
                'headline': 'Software developer',
                'professional_summary': 'I build accessible web applications.',
            },
            format='json',
        )
        self.client.post(
            reverse('profile-education-list'),
            {
                'institution': 'North University',
                'degree': 'Bachelor',
                'field_of_study': 'Computer Science',
                'start_date': '2020-09-01',
                'end_date': '2024-05-30',
            },
            format='json',
        )
        partial = self.data(
            self.client.get(reverse('profile-onboarding-progress'))
        )
        self.assertEqual(partial['completion_percentage'], 40)
        self.assertIn('Skills', partial['missing_sections'])
        self.assertIn('Projects', partial['missing_sections'])

    def test_saved_records_complete_onboarding_and_sync_profile_flag(self):
        self._populate_profile_sections()

        response = self.client.get(reverse('profile-onboarding-progress'))
        self.assertEqual(response.status_code, 200)
        progress = self.data(response)
        self.assertEqual(progress['completion_percentage'], 100)
        self.assertTrue(progress['onboarding_completed'])
        self.assertEqual(progress['missing_sections'], [])
        self.assertTrue(UserProfile.objects.get(user=self.user).onboarding_completed)

    def test_fresher_and_no_certification_choices_complete_those_sections(self):
        self._populate_profile_sections(
            include_experience=False,
            include_certification=False,
            is_fresher=True,
            no_certifications_yet=True,
        )

        progress = self.data(
            self.client.get(reverse('profile-onboarding-progress'))
        )
        self.assertEqual(progress['completion_percentage'], 100)
        by_key = {section['key']: section for section in progress['sections']}
        self.assertEqual(by_key['experience']['completion_basis'], 'fresher_choice')
        self.assertEqual(
            by_key['certifications']['completion_basis'],
            'no_certifications_choice',
        )

    def _populate_profile_sections(
        self,
        include_experience=True,
        include_certification=True,
        is_fresher=False,
        no_certifications_yet=False,
    ):
        self.client.patch(
            reverse('profile-detail'),
            {
                'full_name': 'Taylor Example',
                'current_location': 'Toronto',
                'headline': 'Software developer',
                'professional_summary': 'I build accessible web applications.',
                'is_fresher': is_fresher,
                'no_certifications_yet': no_certifications_yet,
            },
            format='json',
        )
        self.client.post(
            reverse('profile-education-list'),
            {
                'institution': 'North University',
                'degree': 'Bachelor',
                'field_of_study': 'Computer Science',
                'start_date': '2020-09-01',
                'end_date': '2024-05-30',
            },
            format='json',
        )
        self.client.post(
            reverse('profile-skill-list'),
            {
                'name': 'Python',
                'category': 'programming_language',
                'proficiency_level': 'advanced',
            },
            format='json',
        )
        self.client.post(
            reverse('profile-project-list'),
            {
                'title': 'Portfolio API',
                'description': 'A REST API for managing portfolio entries.',
            },
            format='json',
        )
        if include_experience:
            self.client.post(
                reverse('profile-experience-list'),
                {
                    'company_name': 'Example Labs',
                    'job_title': 'Developer',
                    'employment_type': 'full_time',
                    'start_date': '2022-01-01',
                    'end_date': '2024-01-01',
                    'description': 'Developed and maintained web services.',
                },
                format='json',
            )
        if include_certification:
            self.client.post(
                reverse('profile-certification-list'),
                {
                    'name': 'Cloud Fundamentals',
                    'issuing_organization': 'Example Academy',
                    'issue_date': '2024-03-01',
                },
                format='json',
            )
        self.client.patch(
            reverse('profile-preferences'),
            {'preferred_job_roles': ['Backend developer']},
            format='json',
        )
        self.client.patch(
            reverse('profile-goals'),
            {'target_role': 'Senior backend developer'},
            format='json',
        )
