from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.jobs.models import JobListing
from apps.resumes.models import Resume

from .models import Application, ApplicationStatus, ExtensionSession


User = get_user_model()


class ApplicationTrackerTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='applications-owner@example.com',
            password='Secure-Application-Password-984!',
        )
        self.other_user = User.objects.create_user(
            email='applications-other@example.com',
            password='Another-Application-Password-648!',
        )
        self.resume = Resume.objects.create(
            user=self.user,
            title='Application Resume',
            professional_title='Developer',
            professional_summary='Builds reliable software.',
        )
        self.job = JobListing.objects.create(
            source='test',
            external_id='application-job-1',
            title='Backend Engineer',
            company='Example Labs',
            location='Remote',
            employment_type='full_time',
            work_arrangement='remote',
            external_url='https://example.com/job/1',
        )
        self.client.force_authenticate(self.user)

    def test_application_crud_and_duplicate_from_job(self):
        created = self.client.post(
            reverse('application-from-job'),
            {'job_id': self.job.pk, 'resume_id': self.resume.pk},
            format='json',
        )
        self.assertEqual(created.status_code, 201)
        application_id = created.data['data']['id']

        duplicate = self.client.post(
            reverse('application-from-job'),
            {'job_id': self.job.pk, 'resume_id': self.resume.pk},
            format='json',
        )
        self.assertEqual(duplicate.status_code, 200)
        self.assertEqual(duplicate.data['data']['id'], application_id)

        detail = self.client.patch(
            reverse('application-detail', args=[application_id]),
            {'notes': 'Prepare a tailored resume.', 'follow_up_date': '2026-12-20'},
            format='json',
        )
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data['data']['notes'], 'Prepare a tailored resume.')

        listing = self.client.get(reverse('application-list'), {'status': 'preparing'})
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data['data']['count'], 1)

        deleted = self.client.delete(reverse('application-detail', args=[application_id]))
        self.assertEqual(deleted.status_code, 204)

    def test_application_status_requires_explicit_submission_confirmation(self):
        application = Application.objects.create(
            user=self.user,
            job=self.job,
            resume=self.resume,
            company_name='Example Labs',
            job_title='Backend Engineer',
            status=ApplicationStatus.READY_TO_APPLY,
        )
        url = reverse('application-status', args=[application.pk])

        no_confirmation = self.client.post(
            url,
            {'status': 'applied', 'confirm_submission': False},
            format='json',
        )
        self.assertEqual(no_confirmation.status_code, 400)

        confirmed = self.client.post(
            url,
            {'status': 'applied', 'confirm_submission': True},
            format='json',
        )
        self.assertEqual(confirmed.status_code, 200)
        application.refresh_from_db()
        self.assertTrue(application.submission_confirmed)
        self.assertIsNotNone(application.submission_confirmed_at)

    def test_application_owner_and_resume_isolation(self):
        application = Application.objects.create(
            user=self.other_user,
            company_name='Private Company',
            job_title='Private Role',
        )
        self.assertEqual(
            self.client.get(reverse('application-detail', args=[application.pk])).status_code,
            404,
        )
        foreign_resume = Resume.objects.create(
            user=self.other_user,
            title='Private Resume',
        )
        response = self.client.post(
            reverse('application-list'),
            {
                'company_name': 'Example',
                'job_title': 'Developer',
                'resume': foreign_resume.pk,
            },
            format='json',
        )
        self.assertEqual(response.status_code, 400)

    def test_extension_connection_profile_draft_confirmation_and_disconnect(self):
        connected = self.client.post(
            reverse('extension-connect'),
            {
                'email': self.user.email,
                'password': 'Secure-Application-Password-984!',
            },
            format='json',
        )
        self.assertEqual(connected.status_code, 201)
        token = connected.data['data']['session_token']
        headers = {'HTTP_X_CAREERPILOT_EXTENSION_TOKEN': token}

        profile = self.client.get(
            reverse('extension-profile'),
            **headers,
        )
        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.data['data']['profile']['email'], self.user.email)

        draft = self.client.post(
            reverse('extension-draft'),
            {
                'company_name': 'Extension Company',
                'job_title': 'QA Engineer',
                'job_url': 'https://example.com/qa',
                'resume_id': self.resume.pk,
            },
            **headers,
            format='json',
        )
        self.assertEqual(draft.status_code, 201)
        application_id = draft.data['data']['id']

        confirmed = self.client.post(
            reverse('extension-confirm-submission', args=[application_id]),
            {'confirmed': True},
            **headers,
            format='json',
        )
        self.assertEqual(confirmed.status_code, 200)
        application = Application.objects.get(pk=application_id)
        self.assertTrue(application.submission_confirmed)

        disconnected = self.client.post(
            reverse('extension-disconnect'),
            {},
            **headers,
            format='json',
        )
        self.assertEqual(disconnected.status_code, 200)
        expired_profile = self.client.get(
            reverse('extension-profile'),
            **headers,
        )
        self.assertEqual(expired_profile.status_code, 401)

    def test_extension_requires_credentials_and_rejects_expired_sessions(self):
        unauthenticated = self.client.post(
            reverse('extension-connect'),
            {'email': self.user.email, 'password': 'wrong-password'},
            format='json',
        )
        self.assertEqual(unauthenticated.status_code, 401)

        expired_profile = self.client.get(
            reverse('extension-profile'),
            **{'HTTP_X_CAREERPILOT_EXTENSION_TOKEN': 'invalid'},
        )
        self.assertEqual(expired_profile.status_code, 401)
