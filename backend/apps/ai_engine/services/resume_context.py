import json

from apps.personalization.services import get_profile_context

from ..providers.base import AIContextTooLarge

PROFILE_CONTEXT_BY_FEATURE = {
    'generate_summary': (
        'professional_summary',
        'education',
        'skills',
        'projects',
        'experience',
        'certifications',
        'career_goals',
    ),
    'improve_summary': ('professional_summary', 'skills', 'career_goals'),
    'rewrite_bullets': ('experience', 'projects', 'skills'),
    'improve_grammar': (),
    'generate_project_description': ('projects', 'skills'),
    'suggest_skills': ('skills', 'projects', 'experience'),
    'review_resume': (),
}
MAX_APPROVED_CONTEXT_CHARACTERS = 10000
MAX_RESUME_CONTEXT_CHARACTERS = 18000


def get_approved_context(user, feature):
    section_names = PROFILE_CONTEXT_BY_FEATURE[feature]
    if not section_names:
        return {}
    context_record = get_profile_context(user)
    context = context_record.context
    metadata = context.get('metadata')
    sections = context.get('sections')
    if (
        not isinstance(metadata, dict)
        or metadata.get('approval_status') != 'approved'
        or not isinstance(sections, dict)
    ):
        return {}

    approved = {
        name: sections[name]
        for name in section_names
        if name in sections and sections[name]
    }
    if len(json.dumps(approved, ensure_ascii=False)) > MAX_APPROVED_CONTEXT_CHARACTERS:
        return {}
    return approved


def get_resume_context(resume, feature):
    context = {
        'professional_title': resume.professional_title,
        'professional_summary': resume.professional_summary,
        'education': [
            {
                'degree': record.degree,
                'specialization': record.specialization,
                'institution': record.institution,
                'description': record.description,
            }
            for record in resume.education_records.all()
        ],
        'experience': [
            {
                'record_id': record.pk,
                'job_title': record.job_title,
                'company': record.company,
                'responsibilities': record.responsibilities,
                'achievements': record.achievements,
                'technologies': [],
            }
            for record in resume.experience_records.all()
        ],
        'projects': [
            {
                'record_id': record.pk,
                'project_name': record.project_name,
                'description': record.description,
                'technologies': record.technologies,
            }
            for record in resume.project_records.all()
        ],
        'skills': [record.skill_name for record in resume.skill_records.all()],
        'certifications': [
            {
                'certification_name': record.certification_name,
                'issuing_organization': record.issuing_organization,
            }
            for record in resume.certification_records.all()
        ],
    }
    if feature == 'improve_summary':
        context = {
            'professional_title': resume.professional_title,
            'professional_summary': resume.professional_summary,
        }
    elif feature in {'rewrite_bullets', 'generate_project_description'}:
        context = {}
    elif feature == 'improve_grammar':
        context = {}

    if len(json.dumps(context, ensure_ascii=False)) > MAX_RESUME_CONTEXT_CHARACTERS:
        raise AIContextTooLarge()
    return context
