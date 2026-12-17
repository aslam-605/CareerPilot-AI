import json

from django.conf import settings
from rest_framework import serializers

from ..prompts.bullets import BULLET_REWRITE, GRAMMAR_IMPROVEMENT
from ..prompts.project import PROJECT_DESCRIPTION
from ..prompts.review import RESUME_REVIEW
from ..prompts.safety import SYSTEM_INSTRUCTIONS
from ..prompts.skills import SKILL_SUGGESTIONS
from ..prompts.summary import SUMMARY_GENERATION, SUMMARY_IMPROVEMENT
from ..providers import AIProviderInvalidResponse, get_chat_provider
from ..providers.demo import DemoChatProvider
from ..providers.base import ProviderResult
from .factual_grounding import find_unsupported_claims
from ..serializers import (
    ResumeAssistantOutputSerializer,
    ResumeBulletOutputSerializer,
    ResumeReviewOutputSerializer,
    ResumeSkillsOutputSerializer,
    ResumeSummaryOutputSerializer,
    ResumeTextOutputSerializer,
)
from .resume_context import get_approved_context, get_resume_context


FEATURE_PROMPTS = {
    'generate_summary': SUMMARY_GENERATION,
    'improve_summary': SUMMARY_IMPROVEMENT,
    'rewrite_bullets': BULLET_REWRITE,
    'improve_grammar': GRAMMAR_IMPROVEMENT,
    'generate_project_description': PROJECT_DESCRIPTION,
    'suggest_skills': SKILL_SUGGESTIONS,
    'review_resume': RESUME_REVIEW,
}
FEATURE_OUTPUTS = {
    'generate_summary': ResumeSummaryOutputSerializer,
    'improve_summary': ResumeTextOutputSerializer,
    'rewrite_bullets': ResumeBulletOutputSerializer,
    'improve_grammar': ResumeTextOutputSerializer,
    'generate_project_description': ResumeTextOutputSerializer,
    'suggest_skills': ResumeSkillsOutputSerializer,
    'review_resume': ResumeReviewOutputSerializer,
}


def _project_facts(resume, record_id, functionality):
    project = resume.project_records.get(pk=record_id)
    return {
        'project_name': project.project_name,
        'current_description': project.description,
        'technologies': project.technologies,
        'github_url': project.github_url,
        'live_url': project.live_url,
        'user_provided_functionality': functionality,
    }


def _feature_payload(user, resume, feature, request_data):
    payload = {
        'approved_profile_context': get_approved_context(user, feature),
        'saved_resume_context': get_resume_context(resume, feature),
        'user_provided_input': {},
    }
    if feature == 'improve_summary':
        payload['user_provided_input'] = {
            'source_text': request_data.get('source_text')
            or resume.professional_summary,
        }
    elif feature in {'rewrite_bullets', 'improve_grammar'}:
        payload['user_provided_input'] = {
            key: value
            for key, value in request_data.items()
            if key in {'section', 'field_name', 'source_text'}
        }
        if feature == 'rewrite_bullets':
            if request_data['section'] == 'experience':
                record = resume.experience_records.get(pk=request_data['record_id'])
                payload['saved_resume_context'] = {
                    'job_title': record.job_title,
                    'company': record.company,
                    'employment_type': record.employment_type,
                    'location': record.location,
                    'start_date': (
                        record.start_date.isoformat() if record.start_date else None
                    ),
                    'end_date': record.end_date.isoformat() if record.end_date else None,
                }
            else:
                record = resume.project_records.get(pk=request_data['record_id'])
                payload['saved_resume_context'] = {
                    'project_name': record.project_name,
                    'technologies': record.technologies,
                }
    elif feature == 'generate_project_description':
        payload['saved_resume_context'] = {}
        payload['user_provided_input'] = _project_facts(
            resume,
            request_data['record_id'],
            request_data.get('functionality', ''),
        )
    elif feature == 'review_resume':
        payload['saved_resume_context'] = get_resume_context(resume, feature)
        if request_data.get('target_job'):
            payload['target_job'] = request_data['target_job']
    return payload


def _generate(feature, payload, provider=None):
    messages = [
        {'role': 'system', 'content': f'{SYSTEM_INSTRUCTIONS}\n{FEATURE_PROMPTS[feature]}'},
        {
            'role': 'user',
            'content': json.dumps(payload, ensure_ascii=False, separators=(',', ':')),
        },
    ]
    selected_provider = (
        get_chat_provider()
        if settings.AI_DEMO_MODE
        else provider or get_chat_provider()
    )
    if isinstance(selected_provider, DemoChatProvider):
        demo_feature = (
            'resume.assistant'
            if 'target' in payload
            else f'resume.{feature}'
        )
        provider_result = selected_provider.generate_for(demo_feature)
    else:
        provider_result = selected_provider.generate(messages)
    if isinstance(provider_result, str):
        provider_name = getattr(selected_provider, 'provider_name', '')
        model_name = getattr(selected_provider, 'model', '')
        provider_result = ProviderResult(
            text=provider_result,
            model=model_name if isinstance(model_name, str) else '',
            provider=provider_name if isinstance(provider_name, str) else '',
        )
    try:
        response_data = json.loads(provider_result.text)
    except (TypeError, json.JSONDecodeError):
        raise AIProviderInvalidResponse(provider_result=provider_result) from None

    output_serializer = FEATURE_OUTPUTS[feature](data=response_data)
    try:
        output_serializer.is_valid(raise_exception=True)
    except serializers.ValidationError:
        raise AIProviderInvalidResponse(provider_result=provider_result) from None
    return output_serializer.validated_data, provider_result


def _validate_review_targets(resume, findings):
    for finding in findings:
        section = finding['section']
        field_name = finding['field_name']
        record_id = finding.get('record_id')
        original_text = finding['original_text']
        if section == 'professional_summary':
            if field_name != 'professional_summary' or record_id is not None:
                raise AIProviderInvalidResponse()
            source = resume.professional_summary
        elif section == 'experience':
            if field_name not in {'responsibilities', 'achievements'} or record_id is None:
                raise AIProviderInvalidResponse()
            record = resume.experience_records.filter(pk=record_id).first()
            if record is None:
                raise AIProviderInvalidResponse()
            source = getattr(record, field_name)
        elif section == 'projects':
            if field_name != 'description' or record_id is None:
                raise AIProviderInvalidResponse()
            record = resume.project_records.filter(pk=record_id).first()
            if record is None:
                raise AIProviderInvalidResponse()
            source = record.description
        else:
            continue
        if original_text and original_text not in source:
            raise AIProviderInvalidResponse()


def run_resume_ai_feature(user, resume, feature, request_data, provider=None):
    if settings.AI_DEMO_MODE:
        return _generate(feature, {}, provider=provider)
    payload = _feature_payload(user, resume, feature, request_data)
    output, provider_result = _generate(feature, payload, provider=provider)
    if feature == 'suggest_skills':
        actual_skills = [
            item['skill_name']
            for item in resume.skill_records.values('skill_name')
        ]
        existing_skill_lookup = {item.casefold() for item in actual_skills}
        output['existing_skills'] = actual_skills
        evidence = json.dumps(
            {
                'resume': payload['saved_resume_context'],
                'approved_profile': payload['approved_profile_context'],
            },
            ensure_ascii=False,
        ).casefold()
        output['suggestions'] = [
            suggestion
            for suggestion in output['suggestions']
            if suggestion['skill_name'].casefold() not in existing_skill_lookup
            and suggestion['supporting_context']
            and suggestion['supporting_context'].casefold()
            in evidence
        ]
    elif feature == 'review_resume':
        try:
            _validate_review_targets(resume, output['findings'])
        except AIProviderInvalidResponse as exc:
            exc.provider_result = provider_result
            raise
        evidence = json.dumps(
            payload['saved_resume_context'],
            ensure_ascii=False,
        )
        output['findings'] = [
            finding
            for finding in output['findings']
            if not find_unsupported_claims(finding['suggestion'], evidence)
        ]
    return output, provider_result


def create_resume_suggestion(user, resume, request_data, provider=None):
    if settings.AI_DEMO_MODE:
        demo_result = get_chat_provider().generate_for('resume.assistant')
        try:
            demo_data = json.loads(demo_result.text)
        except (TypeError, json.JSONDecodeError):
            raise AIProviderInvalidResponse(provider_result=demo_result) from None
        validated = ResumeAssistantOutputSerializer(data=demo_data)
        try:
            validated.is_valid(raise_exception=True)
        except serializers.ValidationError:
            raise AIProviderInvalidResponse(provider_result=demo_result) from None
        return {
            'section': 'professional_summary',
            'field_name': 'professional_summary',
            'record_id': None,
            'source_text': 'Fictional sample: Entry-level software developer.',
            **validated.validated_data,
        }, demo_result

    section = request_data['section']
    record_id = request_data.get('record_id')
    if section == 'professional_summary':
        context = {'professional_title': resume.professional_title}
    elif section == 'experience':
        record = resume.experience_records.get(pk=record_id)
        context = {
            'company': record.company,
            'job_title': record.job_title,
            'employment_type': record.employment_type,
            'location': record.location,
            'start_date': record.start_date.isoformat() if record.start_date else None,
            'end_date': record.end_date.isoformat() if record.end_date else None,
            'currently_working': record.currently_working,
        }
    else:
        record = resume.project_records.get(pk=record_id)
        context = {
            'project_name': record.project_name,
            'technologies': record.technologies,
            'start_date': record.start_date.isoformat() if record.start_date else None,
            'end_date': record.end_date.isoformat() if record.end_date else None,
        }

    payload = {
        'target': {
            'section': section,
            'field_name': request_data['field_name'],
        },
        'current_text': request_data['source_text'],
        'resume_record_context': context,
        'approved_profile_context': get_approved_context(
            user,
            'improve_summary' if section == 'professional_summary' else 'rewrite_bullets',
        ),
    }
    output, provider_result = _generate(
        'improve_summary',
        payload,
        provider=provider,
    )
    validated = ResumeAssistantOutputSerializer(
        data={
            'suggested_text': output['suggested_text'],
            'rationale': output['rationale'],
        }
    )
    try:
        validated.is_valid(raise_exception=True)
    except serializers.ValidationError:
        raise AIProviderInvalidResponse() from None
    return {
        'section': section,
        'field_name': request_data['field_name'],
        'record_id': record_id,
        'source_text': request_data['source_text'],
        **validated.validated_data,
    }, provider_result
