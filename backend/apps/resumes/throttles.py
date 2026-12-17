from rest_framework.throttling import UserRateThrottle


class ResumeAssistantThrottle(UserRateThrottle):
    scope = 'resume_assistant'
