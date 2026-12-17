from django.contrib.auth import authenticate, get_user_model
from django.db import transaction
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .serializers import (
    LoginSerializer,
    RegistrationSerializer,
    TokenRefreshInputSerializer,
    UserSerializer,
)

User = get_user_model()


def _token_pair(user):
    refresh = RefreshToken.for_user(user)
    return {
        'access': str(refresh.access_token),
        'refresh': str(refresh),
    }


def _success_response(message, data, status=200):
    return Response(
        {'success': True, 'message': message, 'data': data},
        status=status,
    )


class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return _success_response(
            'Account created successfully.',
            {'user': UserSerializer(user).data, 'tokens': _token_pair(user)},
            status=201,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(
            request=request,
            email=serializer.validated_data['email'],
            password=serializer.validated_data['password'],
        )
        if user is None:
            raise AuthenticationFailed(
                'Email or password is incorrect.',
                code='invalid_credentials',
            )

        return _success_response(
            'Login successful.',
            {'user': UserSerializer(user).data, 'tokens': _token_pair(user)},
        )


class TokenRefreshView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = TokenRefreshInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            old_refresh = RefreshToken(serializer.validated_data['refresh'])
            user_id = old_refresh['user_id']
        except (KeyError, TokenError) as exc:
            raise AuthenticationFailed(
                'Refresh token is invalid or expired.',
                code='invalid_refresh_token',
            ) from exc

        user = User.objects.filter(pk=user_id, is_active=True).first()
        if user is None:
            raise AuthenticationFailed(
                'Refresh token is invalid or expired.',
                code='invalid_refresh_token',
            )

        with transaction.atomic():
            old_refresh.blacklist()
            tokens = _token_pair(user)

        return _success_response('Token refreshed successfully.', {'tokens': tokens})


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = TokenRefreshInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            refresh = RefreshToken(serializer.validated_data['refresh'])
            token_user_id = refresh['user_id']
        except (KeyError, TokenError) as exc:
            raise AuthenticationFailed(
                'Refresh token is invalid or expired.',
                code='invalid_refresh_token',
            ) from exc

        if str(token_user_id) != str(request.user.pk):
            raise AuthenticationFailed(
                'Refresh token is invalid or expired.',
                code='invalid_refresh_token',
            )

        refresh.blacklist()
        return _success_response('Logout successful.', {})


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return _success_response(
            'Current user retrieved successfully.',
            {'user': UserSerializer(request.user).data},
        )
