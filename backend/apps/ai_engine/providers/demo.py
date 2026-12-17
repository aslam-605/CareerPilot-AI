import json
from copy import deepcopy

from .base import (
    AIProviderConfigurationError,
    ProviderHealth,
    ProviderResult,
)


DEMO_TIMESTAMP = '2026-01-01T00:00:00Z'
DEMO_MODEL = 'careerpilot-static-samples-v1'

_SAMPLES = {
    'resume.generate_summary': {
        'summary': (
            'Fictional sample: Entry-level software developer interested in '
            'building reliable web applications.'
        ),
        'short_summary': (
            'Fictional sample: Entry-level developer focused on web applications.'
        ),
        'detailed_summary': (
            'Fictional sample: An entry-level developer example emphasizing clear '
            'communication, software fundamentals, and practical project work.'
        ),
        'needs_more_information': [],
    },
    'resume.improve_summary': {
        'suggested_text': (
            'Fictional sample: Entry-level developer who enjoys building clear, '
            'maintainable web applications.'
        ),
        'rationale': 'Sample wording only; it is not based on your saved information.',
        'needs_more_information': [],
    },
    'resume.rewrite_bullets': {
        'alternatives': [
            'Fictional sample: Built a small web application to organize study tasks.',
            'Fictional sample: Documented the application flow and reviewed it with peers.',
        ],
        'needs_more_information': [],
    },
    'resume.improve_grammar': {
        'suggested_text': (
            'Fictional sample: I built a small application for organizing study tasks.'
        ),
        'rationale': 'Sample grammar revision; it is not based on your saved information.',
        'needs_more_information': [],
    },
    'resume.generate_project_description': {
        'suggested_text': (
            'Fictional sample: A study task application that lets users organize '
            'tasks by subject and due date.'
        ),
        'rationale': 'Fictional project example; it is not based on your project.',
        'needs_more_information': [],
    },
    'resume.suggest_skills': {
        'existing_skills': ['Python', 'Django'],
        'suggestions': [
            {
                'skill_name': 'REST API design',
                'category': 'software development',
                'reason': 'Fictional sample skill associated with the example project.',
                'supporting_context': 'Fictional sample project only.',
            },
        ],
    },
    'resume.review_resume': {
        'findings': [
            {
                'section': 'sample_resume',
                'field_name': '',
                'record_id': None,
                'priority': 'medium',
                'issue': 'The fictional example could state its scope more clearly.',
                'original_text': 'Fictional sample: Built a web application.',
                'suggestion': (
                    'Fictional sample: Built a web application for organizing study tasks.'
                ),
                'rationale': 'Illustrates adding context without adding a result or metric.',
                'needs_more_information': [],
            },
        ],
        'needs_more_information': [],
    },
    'resume.assistant': {
        'suggested_text': (
            'Fictional sample: Entry-level developer interested in building '
            'maintainable web applications.'
        ),
        'rationale': 'Fictional example only; your resume was not used.',
    },
    'ats.analysis': {
        'id': 0,
        'resume': None,
        'title': 'Sample Backend Developer',
        'company': 'Example Studio',
        'job_description': (
            'Fictional sample role. Required: Python and Django. '
            'Preferred: Docker. Responsibilities: build and maintain web APIs.'
        ),
        'extracted': {
            'job_title': 'Sample Backend Developer',
            'company': 'Example Studio',
            'required_skills': ['python', 'django'],
            'preferred_skills': ['docker'],
            'required_qualifications': ['Fictional sample qualification.'],
            'experience_requirements': [],
            'responsibilities': ['Build and maintain web APIs.'],
            'technical_tools': ['python', 'django', 'docker'],
            'important_keywords': ['python', 'django', 'docker', 'api'],
        },
        'match_result': {
            'methodology': {
                'description': (
                    'Fictional sample score for illustration only; not calculated '
                    'from your resume or a real ATS.'
                ),
                'overall_range': '0-100',
                'limitations': ['This sample does not evaluate your information.'],
            },
            'overall_score': 68,
            'category_scores': {
                'skills': 67,
                'keywords': 60,
                'experience': 50,
                'education': 50,
                'projects': 50,
            },
            'matched_skills': ['python'],
            'missing_skills': ['django', 'docker'],
            'matching_keywords': ['python', 'api'],
            'missing_keywords': ['django', 'docker'],
            'strengths': ['Fictional sample: Python appears in the example profile.'],
            'improvement_suggestions': [
                'Fictional sample: Describe evidence for Django if applicable.'
            ],
        },
        'created_at': DEMO_TIMESTAMP,
        'updated_at': DEMO_TIMESTAMP,
    },
    'resume.tailoring_suggestions': [
        {
            'id': 0,
            'analysis': 0,
            'section': 'professional_summary',
            'field_name': 'professional_summary',
            'related_record_id': None,
            'original_value': 'Fictional sample: Entry-level developer.',
            'proposed_value': (
                'Fictional sample: Entry-level developer interested in web APIs.'
            ),
            'rationale': 'Sample change only; it cannot be accepted or saved.',
            'related_keywords': ['python', 'api'],
            'status': 'pending',
            'created_at': DEMO_TIMESTAMP,
            'resolved_at': None,
        },
    ],
    'career_guidance': {
        'answer': (
            'Sample guidance (fictional example): For a software developer role, '
            'choose a small project, practice explaining its design decisions, and '
            'compare the role requirements with information you have verified. '
            'This is general sample advice, not a personalized assessment.'
        ),
    },
    'generate_interview_questions': {
        'questions': [
            {
                'question': 'How would you explain the purpose of an API to a teammate?',
                'category': 'technical',
                'difficulty': 'beginner',
                'suggested_points': ['Describe its interface', 'Give a simple example'],
            },
            {
                'question': 'How would you investigate a bug that you cannot reproduce?',
                'category': 'problem solving',
                'difficulty': 'intermediate',
                'suggested_points': ['Collect evidence', 'Narrow the conditions'],
            },
            {
                'question': 'Describe how you would plan a small feature from start to finish.',
                'category': 'behavioral',
                'difficulty': 'beginner',
                'suggested_points': ['Clarify requirements', 'Test the result'],
            },
        ],
    },
    'interview.question_set': {
        'id': 0,
        'resume': None,
        'target_role': 'Sample Software Developer',
        'company': 'Example Studio',
        'interview_type': 'technical',
        'difficulty': 'beginner',
        'questions': [
            {
                'question': 'How would you explain the purpose of an API to a teammate?',
                'category': 'technical',
                'difficulty': 'beginner',
                'suggested_points': ['Describe its interface', 'Give a simple example'],
            },
            {
                'question': 'How would you investigate a bug that you cannot reproduce?',
                'category': 'problem solving',
                'difficulty': 'intermediate',
                'suggested_points': ['Collect evidence', 'Narrow the conditions'],
            },
            {
                'question': 'Describe how you would plan a small feature from start to finish.',
                'category': 'behavioral',
                'difficulty': 'beginner',
                'suggested_points': ['Clarify requirements', 'Test the result'],
            },
        ],
        'created_at': DEMO_TIMESTAMP,
    },
    'evaluate_interview_answer': {
        'score': 72,
        'strengths': ['Sample evaluation: The fictional answer is organized.'],
        'weaknesses': ['Sample evaluation: The fictional answer could add a concrete example.'],
        'missing_points': ['A specific example, if one is available.'],
        'improved_example_answer': (
            'Fictional example: I would clarify the expected behavior, reproduce the '
            'issue with a small test, and explain what the test showed.'
        ),
    },
    'interview.session': {
        'id': 0,
        'question_set': 0,
        'status': 'in_progress',
        'current_question_index': 0,
        'overall_score': None,
        'strengths': [],
        'weaknesses': [],
        'recommended_topics': [],
        'started_at': DEMO_TIMESTAMP,
        'completed_at': None,
        'responses': [],
    },
    'interview.answer': {
        'id': 0,
        'question_index': 0,
        'question': 'How would you explain the purpose of an API to a teammate?',
        'answer': 'Fictional sample answer; your submitted answer was not evaluated.',
        'evaluation': {
            'strengths': ['Sample evaluation: The fictional answer is organized.'],
            'weaknesses': [
                'Sample evaluation: The fictional answer could add a concrete example.'
            ],
            'missing_points': ['A specific example, if one is available.'],
            'improved_example_answer': (
                'Fictional example: I would clarify the expected behavior, reproduce '
                'the issue with a small test, and explain what the test showed.'
            ),
            'advisory': True,
        },
        'score': 72,
        'created_at': DEMO_TIMESTAMP,
    },
    'interview.completed': {
        'id': 0,
        'question_set': 0,
        'status': 'completed',
        'current_question_index': 1,
        'overall_score': 72,
        'strengths': ['Sample evaluation: The fictional answer is organized.'],
        'weaknesses': [
            'Sample evaluation: The fictional answer could add a concrete example.'
        ],
        'recommended_topics': ['Giving concrete examples'],
        'started_at': DEMO_TIMESTAMP,
        'completed_at': DEMO_TIMESTAMP,
        'responses': [],
    },
    'generate_learning_roadmap': {
        'items': [
            {
                'topic': 'Web application fundamentals',
                'why': 'Sample learning recommendation for a software developer role.',
                'priority': 'high',
                'objectives': ['Explain request and response flow'],
                'exercises': ['Build a small read-only API'],
                'project_ideas': ['Create a fictional book catalog'],
            },
            {
                'topic': 'Automated testing',
                'why': 'Sample recommendation to practice validating behavior.',
                'priority': 'medium',
                'objectives': ['Write unit and API tests'],
                'exercises': ['Test valid and invalid inputs'],
                'project_ideas': ['Add tests to the sample catalog'],
            },
        ],
    },
    'learning.roadmap': {
        'id': 0,
        'target_role': 'Sample Software Developer',
        'title': 'Sample learning roadmap: Software Developer',
        'items': [
            {
                'topic': 'Web application fundamentals',
                'why': 'Sample learning recommendation for a software developer role.',
                'priority': 'high',
                'objectives': ['Explain request and response flow'],
                'exercises': ['Build a small read-only API'],
                'project_ideas': ['Create a fictional book catalog'],
                'status': 'not_started',
            },
            {
                'topic': 'Automated testing',
                'why': 'Sample recommendation to practice validating behavior.',
                'priority': 'medium',
                'objectives': ['Write unit and API tests'],
                'exercises': ['Test valid and invalid inputs'],
                'project_ideas': ['Add tests to the sample catalog'],
                'status': 'not_started',
            },
        ],
        'created_at': DEMO_TIMESTAMP,
        'updated_at': DEMO_TIMESTAMP,
    },
    'application_question_assistance': {
        'suggested_answer': (
            'Sample answer: I am interested in the role because it offers an '
            'opportunity to contribute to practical software projects. Replace this '
            'example with reasons that are true for you.'
        ),
        'missing_information': [
            'Your actual reasons for applying and relevant verified experience.',
        ],
        'rationale': 'Fictional sample only; it is not based on your profile or resume.',
    },
}


class DemoChatProvider:
    provider_name = 'demo'
    model = DEMO_MODEL

    def sample_for(self, feature):
        try:
            return deepcopy(_SAMPLES[feature])
        except KeyError:
            raise AIProviderConfigurationError(
                'No deterministic demo response is available for this feature.'
            ) from None

    def generate_for(self, feature):
        return ProviderResult(
            text=json.dumps(self.sample_for(feature), ensure_ascii=False),
            model=self.model,
            provider=self.provider_name,
        )

    def generate(self, messages):
        user_messages = [
            message.get('content', '')
            for message in messages
            if message.get('role') == 'user'
        ]
        if not user_messages or not isinstance(user_messages[-1], str):
            raise AIProviderConfigurationError(
                'The demo provider requires a task-labelled JSON request.'
            )
        try:
            payload = json.loads(user_messages[-1])
        except json.JSONDecodeError:
            raise AIProviderConfigurationError(
                'The demo provider requires a task-labelled JSON request.'
            ) from None
        if not isinstance(payload, dict) or not isinstance(payload.get('task'), str):
            raise AIProviderConfigurationError(
                'The demo provider requires a supported task.'
            )
        return self.generate_for(payload['task'])

    def health_check(self):
        return ProviderHealth(
            configured=True,
            reachable=None,
            model_available=None,
            provider=self.provider_name,
            model=self.model,
        )
