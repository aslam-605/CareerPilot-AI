import json
import re

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.personalization.services import get_profile_context
from apps.resumes.models import Resume

from ..models import (
    CareerCoachingSession,
    InterviewQuestionSet,
    InterviewResponse,
    InterviewSession,
    LearningRoadmap,
)
from ..providers import AIProviderInvalidResponse, get_chat_provider
from .factual_grounding import find_unsupported_claims


SYSTEM = (
    'You are CareerPilot AI Career Coach. Use only supplied verified profile and resume facts. '
    'Never invent experience, skills, achievements or qualifications. '
    'Return only valid JSON matching the task-specific response contract. '
    'Distinguish verified facts from recommendations and label recommendations as advice.'
)

UNSUPPORTED_EMPLOYMENT_CLAIM = re.compile(
    r'\b(?:previous|prior|former|last)\s+(?:role|job|position|employer|company)\b'
    r'|\b(?:my|a|an|the)\s+role\s+as\b'
    r'|\b(?:i|we)\s+worked\s+as\b',
    re.IGNORECASE,
)

TASK_OUTPUT_INSTRUCTIONS = {
    'career_guidance': (
        'Return exactly one JSON object with one string property: '
        '{"answer":"..."}; do not return facts/advice objects or other top-level keys. '
        'In the answer, distinguish supplied facts from recommendations. If the context '
        'does not contain a requested fact, say it was not provided. Give at least three '
        'concrete, actionable recommendations; do not return a heading without the advice.'
    ),
    'generate_interview_questions': (
        'Return exactly one JSON object shaped as '
        '{"questions":[{"question":"...","category":"technical","difficulty":"beginner",'
        '"suggested_points":["..."]}]}. Use the requested interview type and difficulty. '
        'Do not assume the candidate has employment history; questions for a fresher should '
        'be answerable from supplied education/projects or be clearly hypothetical.'
    ),
    'evaluate_interview_answer': (
        'Return exactly one JSON object shaped as '
        '{"score":0,"strengths":[],"weaknesses":[],"missing_points":[],'
        '"improved_example_answer":"..."}. The score must be an integer from 0 to 100. '
        'Evaluate only the supplied answer against the question and role. Keep the score '
        'advisory. Give at least one specific, answer-grounded strength and one specific '
        'weakness; do not return empty lists when the answer can be evaluated. '
        'improved_example_answer may only rephrase facts in the supplied answer '
        'or verified context. Never invent employers, roles, projects, methods, clients, '
        'achievements, or qualifications.'
    ),
    'application_question_assistance': (
        'Return exactly one JSON object shaped as '
        '{"suggested_answer":"...","missing_information":[],"rationale":"..."}. '
        'Draft only from the supplied approved profile and resume. If experience or a '
        'qualification is absent, do not claim it; clearly identify the missing fact in '
        'missing_information and keep the suggested answer honest. Never describe a '
        'project as a job, role, or professional work experience. Do not add project '
        'features, duties, results, or technologies that are not explicitly supplied; '
        'when describing a project, stay close to its saved description and listed facts.'
    ),
    'generate_learning_roadmap': (
        'Return exactly one JSON object shaped as '
        '{"items":[{"topic":"...","why":"...","priority":"medium","objectives":[],'
        '"exercises":[],"project_ideas":[]}]}. Recommendations are advice, not verified '
        'facts about the candidate.'
    ),
}


def _context_payload(user, resume=None):
    profile = get_profile_context(user).context
    resume_context = {}
    if resume:
        resume_context = {
            'title': resume.title,
            'professional_title': resume.professional_title,
            'professional_summary': resume.professional_summary,
            'education': [
                {
                    'institution': item.institution,
                    'degree': item.degree,
                    'specialization': item.specialization,
                }
                for item in resume.education_records.all()
            ],
            'experience': [
                {
                    'company': item.company,
                    'job_title': item.job_title,
                    'responsibilities': item.responsibilities,
                    'achievements': item.achievements,
                }
                for item in resume.experience_records.all()
            ],
            'projects': [
                {
                    'name': item.project_name,
                    'description': item.description,
                    'technologies': item.technologies,
                }
                for item in resume.project_records.all()
            ],
            'skills': [item.skill_name for item in resume.skill_records.all()],
        }
    return {
        'approved_profile': profile,
        'saved_resume': resume_context,
    }


def _generate_json(payload):
    provider = get_chat_provider()
    task_instructions = TASK_OUTPUT_INSTRUCTIONS.get(payload.get('task'), '')
    result = provider.generate([
        {
            'role': 'system',
            'content': f'{SYSTEM}\n{task_instructions}'.strip(),
        },
        {'role': 'user', 'content': json.dumps(payload, ensure_ascii=False)},
    ])
    text = getattr(result, 'text', result)
    try:
        output = json.loads(text)
    except (TypeError, json.JSONDecodeError):
        raise AIProviderInvalidResponse()
    if not isinstance(output, dict):
        raise AIProviderInvalidResponse()
    return output


@transaction.atomic
def create_guidance(user, question, resume=None):
    if resume and resume.user_id != user.pk:
        raise NotFound('The resume was not found.')
    output = _generate_json({
        'task': 'career_guidance',
        'question': question,
        **_context_payload(user, resume),
    })
    if not isinstance(output, dict) or not isinstance(output.get('answer'), str):
        raise AIProviderInvalidResponse()
    return CareerCoachingSession.objects.create(
        user=user,
        question=question,
        answer=output['answer'],
        context_snapshot=_context_payload(user, resume),
    )


@transaction.atomic
def generate_question_set(user, resume, target_role, company, interview_type,
                          difficulty, job_description=''):
    if resume and resume.user_id != user.pk:
        raise NotFound('The resume was not found.')
    output = _generate_json({
        'task': 'generate_interview_questions',
        'target_role': target_role,
        'company': company,
        'interview_type': interview_type,
        'difficulty': difficulty,
        'job_description': job_description,
        **_context_payload(user, resume),
    })
    questions = output.get('questions')
    if not isinstance(questions, list) or not questions:
        raise AIProviderInvalidResponse()
    normalized = []
    for item in questions[:20]:
        if not isinstance(item, dict) or not isinstance(item.get('question'), str):
            raise AIProviderInvalidResponse()
        normalized.append({
            'question': item['question'],
            'category': item.get('category', interview_type),
            'difficulty': item.get('difficulty', difficulty),
            'suggested_points': item.get('suggested_points', []) if isinstance(item.get('suggested_points', []), list) else [],
        })
    return InterviewQuestionSet.objects.create(
        user=user,
        resume=resume,
        target_role=target_role,
        company=company,
        interview_type=interview_type,
        difficulty=difficulty,
        questions=normalized,
    )


@transaction.atomic
def start_mock_interview(user, question_set):
    if question_set.user_id != user.pk:
        raise NotFound('The interview question set was not found.')
    return InterviewSession.objects.create(
        user=user,
        question_set=question_set,
    )


@transaction.atomic
def submit_interview_answer(user, session, answer):
    if session.user_id != user.pk:
        raise NotFound('The interview session was not found.')
    if session.status != InterviewSession.Status.IN_PROGRESS:
        raise ValidationError({'session': 'The interview is no longer in progress.'})
    questions = session.question_set.questions
    index = session.current_question_index
    if index >= len(questions):
        raise ValidationError({'session': 'There are no remaining questions.'})
    question = questions[index]['question']
    context_payload = _context_payload(user, session.question_set.resume)
    output = _generate_json({
        'task': 'evaluate_interview_answer',
        'question': question,
        'answer': answer,
        'target_role': session.question_set.target_role,
        'interview_type': session.question_set.interview_type,
        **context_payload,
    })
    strengths = output.get('strengths', [])
    weaknesses = output.get('weaknesses', [])
    missing = output.get('missing_points', [])
    improved = output.get('improved_example_answer')
    score = output.get('score')
    if not isinstance(score, int) or not 0 <= score <= 100:
        raise AIProviderInvalidResponse()
    improved_example_answer = (
        improved if isinstance(improved, str) else ''
    )
    if not all(
        isinstance(items, list)
        and items
        and all(isinstance(item, str) and item.strip() for item in items)
        for items in (strengths, weaknesses)
    ):
        raise AIProviderInvalidResponse()
    if not isinstance(missing, list) or not all(
        isinstance(item, str) and item.strip() for item in missing
    ):
        raise AIProviderInvalidResponse()
    saved_experience = context_payload['saved_resume'].get('experience', [])
    approved_sections = (
        context_payload['approved_profile'].get('sections', {})
        if isinstance(context_payload['approved_profile'], dict)
        else {}
    )
    approved_experience = approved_sections.get('experience', [])
    improved_example_unsupported = bool(
        find_unsupported_claims(
            improved_example_answer,
            json.dumps(
                {'answer': answer, **context_payload},
                ensure_ascii=False,
            ),
        )
    )
    if not saved_experience and not approved_experience:
        improved_example_answer = answer
    elif improved_example_unsupported:
        improved_example_answer = answer
        weaknesses = [
            *weaknesses,
            (
                'The suggested example contained details not supported by the supplied '
                'answer or verified profile; the original answer is shown instead.'
            ),
        ]
    evaluation = {
        'strengths': strengths if isinstance(strengths, list) else [],
        'weaknesses': weaknesses if isinstance(weaknesses, list) else [],
        'missing_points': missing if isinstance(missing, list) else [],
        'improved_example_answer': improved_example_answer,
        'advisory': True,
    }
    response = InterviewResponse.objects.create(
        session=session,
        question_index=index,
        question=question,
        answer=answer,
        evaluation=evaluation,
        score=score,
    )
    session.current_question_index = index + 1
    session.save(update_fields=('current_question_index',))
    return response


@transaction.atomic
def complete_interview(user, session):
    if session.user_id != user.pk:
        raise NotFound('The interview session was not found.')
    responses = list(session.responses.all())
    scores = [item.score for item in responses if item.score is not None]
    overall = round(sum(scores) / len(scores)) if scores else None
    strengths = []
    weaknesses = []
    recommended = []
    for response in responses:
        strengths.extend(response.evaluation.get('strengths', []))
        weaknesses.extend(response.evaluation.get('weaknesses', []))
    session.status = InterviewSession.Status.COMPLETED
    session.overall_score = overall
    session.strengths = list(dict.fromkeys(strengths))[:20]
    session.weaknesses = list(dict.fromkeys(weaknesses))[:20]
    session.recommended_topics = list(dict.fromkeys(weaknesses))[:15]
    session.completed_at = timezone.now()
    session.save(update_fields=('status', 'overall_score', 'strengths', 'weaknesses',
                               'recommended_topics', 'completed_at'))
    return session


@transaction.atomic
def generate_roadmap(user, target_role):
    output = _generate_json({
        'task': 'generate_learning_roadmap',
        'target_role': target_role,
        **_context_payload(user),
    })
    items = output.get('items')
    if not isinstance(items, list):
        raise AIProviderInvalidResponse()
    normalized = []
    for item in items[:30]:
        if not isinstance(item, dict) or not isinstance(item.get('topic'), str):
            raise AIProviderInvalidResponse()
        normalized.append({
            'topic': item['topic'],
            'why': item.get('why', ''),
            'priority': item.get('priority', 'medium'),
            'objectives': item.get('objectives', []) if isinstance(item.get('objectives', []), list) else [],
            'exercises': item.get('exercises', []) if isinstance(item.get('exercises', []), list) else [],
            'project_ideas': item.get('project_ideas', []) if isinstance(item.get('project_ideas', []), list) else [],
            'status': 'not_started',
        })
    return LearningRoadmap.objects.create(
        user=user,
        target_role=target_role,
        title=f'{target_role} learning roadmap',
        items=normalized,
    )


@transaction.atomic
def update_roadmap_progress(user, roadmap, item_index, status):
    if roadmap.user_id != user.pk:
        raise NotFound('The learning roadmap was not found.')
    if item_index >= len(roadmap.items):
        raise ValidationError({'item_index': 'The roadmap item was not found.'})
    items = roadmap.items
    items[item_index]['status'] = status
    roadmap.items = items
    roadmap.save(update_fields=('items', 'updated_at'))
    return roadmap


def application_question_answer(user, resume, question, job_description=''):
    if resume and resume.user_id != user.pk:
        raise NotFound('The resume was not found.')
    context = _context_payload(user, resume)
    sections = context['approved_profile'].get('sections', {})
    resume_experience = context['saved_resume'].get('experience', [])
    profile_experience = sections.get('experience', []) if isinstance(sections, dict) else []
    approved_text = json.dumps(context, ensure_ascii=False).casefold()
    unverified_terms = []
    ignored_capitalized_terms = {
        'a', 'an', 'and', 'can', 'could', 'describe', 'do', 'does', 'explain',
        'give', 'has', 'have', 'how', 'i', 'is', 'list', 'my', 'please', 'share',
        'summarize', 'tell', 'the', 'what', 'when', 'where', 'which', 'why', 'would',
    }
    for term in re.findall(r'\b[A-Z][A-Za-z0-9+#.-]{2,}\b', question):
        if term.casefold() not in ignored_capitalized_terms and term.casefold() not in approved_text:
            unverified_terms.append(term)
    asks_about_experience = bool(
        re.search(r'\b(experience|employment|work history|professional background)\b', question, re.I)
    )
    asks_about_project = bool(
        re.search(r'\b(project|portfolio|built|created|developed)\b', question, re.I)
    )
    missing_information = []
    if asks_about_experience and not resume_experience and not profile_experience:
        missing_information.append('Verified professional work experience, if any.')
    missing_information.extend(
        f'Verified information about {term}.' for term in dict.fromkeys(unverified_terms)
    )
    if missing_information:
        project_names = [
            item.get('name')
            for item in context['saved_resume'].get('projects', [])
            if isinstance(item, dict) and item.get('name')
        ]
        answer = (
            'The approved profile and resume do not provide enough verified information '
            'to make that claim.'
        )
        if not resume_experience and not profile_experience and asks_about_experience:
            answer += ' They do not list professional work experience.'
            if project_names:
                answer += (
                    ' Relevant projects can be described separately as projects, not '
                    'employment: ' + ', '.join(project_names) + '.'
                )
        if unverified_terms:
            answer += ' Please add verified details about ' + ', '.join(dict.fromkeys(unverified_terms)) + ' before claiming experience with them.'
        return {
            'suggested_answer': answer,
            'missing_information': missing_information,
            'rationale': (
                'The draft is limited to approved profile and resume facts; missing details '
                'are identified instead of inferred.'
            ),
        }
    output = _generate_json({
        'task': 'application_question_assistance',
        'question': question,
        'job_description': job_description,
        **context,
    })
    if not isinstance(output.get('suggested_answer'), str):
        raise AIProviderInvalidResponse()
    unsupported_claims = find_unsupported_claims(
        output['suggested_answer'],
        approved_text,
    )
    unsupported_employment = (
        not resume_experience and not profile_experience
        and bool(UNSUPPORTED_EMPLOYMENT_CLAIM.search(output['suggested_answer']))
    )
    if (
        unsupported_claims
        or unsupported_employment
    ):
        resume_projects = context['saved_resume'].get('projects', [])
        profile_projects = sections.get('projects', []) if isinstance(sections, dict) else []
        projects = resume_projects or profile_projects
        project_details = []
        eligible_projects = projects if asks_about_project else []
        for project in eligible_projects:
            if not isinstance(project, dict):
                continue
            name = project.get('name') or project.get('title')
            description = project.get('description')
            technologies = project.get('technologies') or project.get('technologies_used')
            if name:
                detail = f'The approved profile lists the project "{name}".'
                if isinstance(description, str) and description.strip():
                    detail += f' Its saved description is: {description.strip()}'
                if isinstance(technologies, list) and technologies:
                    detail += ' Listed technologies: ' + ', '.join(
                        str(item) for item in technologies if item
                    ) + '.'
                project_details.append(detail)
        safe_answer = ' '.join(project_details)
        if not safe_answer:
            safe_answer = (
                'The approved profile and resume do not verify the additional details '
                'in the generated draft. Add verified information before using it.'
            )
        missing_claims = output.get('missing_information', [])
        if not isinstance(missing_claims, list):
            missing_claims = []
        missing_claims = [
            item for item in missing_claims if isinstance(item, str)
        ]
        missing_claims.extend(
            f'Verified information about {claim}.'
            for claim in unsupported_claims
        )
        if unsupported_employment:
            missing_claims.append('Verified professional work experience, if any.')
        return {
            'suggested_answer': safe_answer,
            'missing_information': list(dict.fromkeys(missing_claims)),
            'rationale': (
                'Unsupported claims were removed; the answer is limited to approved '
                'profile and resume facts.'
            ),
        }
    return {
        'suggested_answer': output['suggested_answer'],
        'missing_information': output.get('missing_information', []) if isinstance(output.get('missing_information', []), list) else [],
        'rationale': output.get('rationale', ''),
    }
