from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.resumes.models import Resume

from .models import JobListing, SavedJob
from .providers import normalize_employment, normalize_arrangement


User = get_user_model()


class JobDiscoveryApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='jobs-owner@example.com',
            password='Secure-Jobs-Password-984!',
        )
        self.other_user = User.objects.create_user(
            email='jobs-other@example.com',
            password='Another-Jobs-Password-648!',
        )
        self.resume = Resume.objects.create(
            user=self.user,
            title='Backend Resume',
            professional_title='Backend Developer',
            professional_summary='Builds Django APIs.',
        )
        self.resume.skill_records.create(skill_name='Python')
        self.job = JobListing.objects.create(
            source='test',
            external_id='job-1',
            title='Backend Engineer',
            company='Example Labs',
            location='Remote',
            employment_type='full_time',
            work_arrangement='remote',
            description='Build Django APIs using Python.',
            required_skills=['Python', 'Django'],
            external_url='https://example.com/jobs/backend',
        )
        self.client.force_authenticate(self.user)

    def test_provider_normalization_handles_missing_fields(self):
        self.assertEqual(normalize_employment('full-time'), 'full_time')
        self.assertEqual(normalize_employment('internship'), 'internship')
        self.assertEqual(normalize_arrangement('Berlin', '', False), 'onsite')
        self.assertEqual(normalize_arrangement('', 'remote work', True), 'remote')

    @patch('apps.jobs.views.sync_provider_jobs')
    def test_search_filters_and_pagination(self, sync):
        response = self.client.get(
            '/api/jobs/',
            {
                'q': 'Backend',
                'remote': '1',
                'employment_type': 'full_time',
                'work_arrangement': 'remote',
                'page_size': '10',
            },
        )
        self.assertEqual(response.status_code, 200)
        data = response.data['data']
        self.assertEqual(data['count'], 1)
        self.assertEqual(data['results'][0]['title'], 'Backend Engineer')
        self.assertEqual(sync.call_count, 2)

    def test_job_detail_and_match_analysis(self):
        detail = self.client.get(
            reverse('job-detail', args=[self.job.pk]),
        )
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data['data']['external_url'], 'https://example.com/jobs/backend')

        match = self.client.post(
            reverse('job-match', args=[self.job.pk]),
            {'resume_id': self.resume.pk},
            format='json',
        )
        self.assertEqual(match.status_code, 200)
        result = match.data['data']['result']
        self.assertIn('methodology', result)
        self.assertIn('overall_score', result)
        self.assertIn('missing profile fields', ' '.join(result['methodology']['limitations']).lower())

    def test_save_unsave_and_user_isolation(self):
        saved = self.client.post(
            reverse('job-save', args=[self.job.pk]),
            {'resume_id': self.resume.pk},
            format='json',
        )
        self.assertEqual(saved.status_code, 200)
        self.assertTrue(
            SavedJob.objects.filter(
                user=self.user,
                job=self.job,
                resume=self.resume,
            ).exists()
        )

        own = self.client.get('/api/jobs/saved/')
        self.assertEqual(len(own.data['data']), 1)

        self.client.force_authenticate(self.other_user)
        foreign = self.client.get('/api/jobs/saved/')
        self.assertEqual(foreign.data['data'], [])

        unsave = self.client.delete(
            reverse('job-unsave', args=[self.job.pk]),
        )
        self.assertEqual(unsave.status_code, 204)
        self.assertFalse(SavedJob.objects.filter(user=self.other_user).exists())

    def test_recommendations_and_dismissal(self):
        recommendations = self.client.get(
            '/api/jobs/recommendations/',
            {'resume_id': self.resume.pk},
        )
        self.assertEqual(recommendations.status_code, 200)
        self.assertTrue(recommendations.data['data'])

        dismissed = self.client.post(
            reverse('job-dismiss', args=[self.job.pk]),
            {},
            format='json',
        )
        self.assertEqual(dismissed.status_code, 200)
        recommendations_again = self.client.get(
            '/api/jobs/recommendations/',
        )
        self.assertEqual(recommendations_again.data['data'], [])

    def test_authentication_and_foreign_resume_validation(self):
        self.client.force_authenticate(None)
        self.assertEqual(
            self.client.get('/api/jobs/').status_code,
            401,
        )
        self.client.force_authenticate(self.user)
        foreign_resume = Resume.objects.create(
            user=self.other_user,
            title='Private',
        )
        response = self.client.post(
            reverse('job-match', args=[self.job.pk]),
            {'resume_id': foreign_resume.pk},
            format='json',
        )
        self.assertEqual(response.status_code, 400)

    @patch('apps.jobs.views.sync_provider_jobs')
    def test_provider_failures_are_returned_without_faking_jobs(self, sync):
        sync.side_effect = [
            __import__('apps.jobs.providers', fromlist=['ProviderError']).ProviderError(
                'The provider is unavailable.'
            ),
            __import__('apps.jobs.providers', fromlist=['ProviderError']).ProviderError(
                'The provider is unavailable.'
            ),
        ]
        response = self.client.get('/api/jobs/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data['data']['provider_errors']), 2)
        self.assertTrue(response.data['data']['count'] >= 1)
