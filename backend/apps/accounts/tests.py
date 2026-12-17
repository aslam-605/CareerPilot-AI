from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

User = get_user_model()


class AuthenticationApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='sam@example.com',
            password='Secure-Passphrase-482!',
            first_name='Sam',
            last_name='Example',
        )

    def test_registration_creates_user_and_returns_safe_profile_and_tokens(self):
        response = self.client.post(
            reverse('auth-register'),
            {
                'email': 'new.user@example.com',
                'password': 'Another-Secure-Passphrase-852!',
                'first_name': 'New',
                'last_name': 'User',
            },
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(
            User.objects.get(email='new.user@example.com').check_password(
                'Another-Secure-Passphrase-852!'
            )
        )
        self.assertNotIn('password', response.data['data']['user'])
        self.assertIn('access', response.data['data']['tokens'])
        self.assertIn('refresh', response.data['data']['tokens'])

    def test_registration_rejects_duplicate_email_case_insensitively(self):
        response = self.client.post(
            reverse('auth-register'),
            {
                'email': 'SAM@EXAMPLE.COM',
                'password': 'Another-Secure-Passphrase-852!',
            },
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['error']['code'], 'validation_error')
        self.assertEqual(User.objects.count(), 1)

    def test_registration_rejects_invalid_password(self):
        response = self.client.post(
            reverse('auth-register'),
            {
                'email': 'weak.password@example.com',
                'password': 'password',
            },
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('password', response.data['error']['details'])
        self.assertFalse(User.objects.filter(email='weak.password@example.com').exists())

    def test_login_accepts_email_and_returns_token_pair(self):
        response = self.client.post(
            reverse('auth-login'),
            {'email': 'SAM@EXAMPLE.COM', 'password': 'Secure-Passphrase-482!'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['data']['user']['email'], self.user.email)
        self.assertIn('access', response.data['data']['tokens'])
        self.assertIn('refresh', response.data['data']['tokens'])
        self.assertNotIn('password', response.data['data']['user'])

    def test_login_rejects_invalid_credentials(self):
        response = self.client.post(
            reverse('auth-login'),
            {'email': self.user.email, 'password': 'incorrect-password'},
            format='json',
        )

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.data['error']['code'], 'invalid_credentials')

    def test_refresh_rotates_and_invalidates_the_previous_refresh_token(self):
        login = self.client.post(
            reverse('auth-login'),
            {'email': self.user.email, 'password': 'Secure-Passphrase-482!'},
            format='json',
        )
        old_refresh = login.data['data']['tokens']['refresh']

        response = self.client.post(
            reverse('auth-refresh'),
            {'refresh': old_refresh},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        new_refresh = response.data['data']['tokens']['refresh']
        self.assertNotEqual(new_refresh, old_refresh)

        replay = self.client.post(
            reverse('auth-refresh'),
            {'refresh': old_refresh},
            format='json',
        )
        self.assertEqual(replay.status_code, 401)

    def test_logout_blacklists_the_current_users_refresh_token(self):
        login = self.client.post(
            reverse('auth-login'),
            {'email': self.user.email, 'password': 'Secure-Passphrase-482!'},
            format='json',
        )
        tokens = login.data['data']['tokens']
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

        response = self.client.post(
            reverse('auth-logout'),
            {'refresh': tokens['refresh']},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        refresh_response = self.client.post(
            reverse('auth-refresh'),
            {'refresh': tokens['refresh']},
            format='json',
        )
        self.assertEqual(refresh_response.status_code, 401)

    def test_protected_current_user_endpoint_requires_jwt_and_returns_only_self(self):
        anonymous_response = self.client.get(reverse('auth-me'))
        self.assertEqual(anonymous_response.status_code, 401)

        other_user = User.objects.create_user(
            email='other@example.com',
            password='Different-Secure-Passphrase-358!',
        )
        from rest_framework_simplejwt.tokens import RefreshToken

        access = str(RefreshToken.for_user(self.user).access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')
        response = self.client.get(reverse('auth-me'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['data']['user']['email'], self.user.email)
        self.assertNotEqual(response.data['data']['user']['email'], other_user.email)

    def test_existing_health_endpoint_remains_public(self):
        response = self.client.get('/api/health/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'ok')
