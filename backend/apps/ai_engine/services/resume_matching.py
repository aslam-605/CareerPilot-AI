import re

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.resumes.models import (
    ResumeVersionSource,
)
from .factual_grounding import TECHNICAL_TERMS
from .resume_ai_service import run_resume_ai_feature

from ..models import (
    JobDescriptionAnalysis,
    TailoringSuggestion,
    TailoringSuggestionStatus,
)


STOPWORDS = {
    'and', 'or', 'the', 'with', 'for', 'from', 'you', 'your', 'will', 'should',
    'must', 'have', 'has', 'able', 'work', 'working', 'team', 'role', 'company',
    'job', 'years', 'year', 'experience', 'required', 'preferred', 'qualification',
    'qualifications', 'responsibilities', 'include', 'including', 'using', 'use',
}

INSTRUCTIONAL_SUGGESTION = re.compile(
    r'^(?:please\s+)?(?:update|provide|add|include|highlight|consider|try|rewrite|'
    r'mention|replace|describe|explain)\b|^to\s+(?:improve|make)\b|^'
    r'(?:the|your)\s+(?:professional\s+)?(?:summary|description)\s+(?:should|needs to)\b',
    re.IGNORECASE,
)


def normalize_terms(text):
    normalized = re.sub(r'[^a-zA-Z0-9+#./\- ]', ' ', str(text or '').lower())
    terms = re.findall(r'[a-zA-Z0-9+#./\-]{2,}', normalized)
    return list(dict.fromkeys(
        term.strip('.')
        for term in terms
        if term not in STOPWORDS and len(term) >= 2
    ))


def split_sections(text):
    raw_lines = str(text or '').replace('\r', '\n').splitlines()
    lines = []
    for raw_line in raw_lines:
        lines.extend(
            segment.strip()
            for segment in re.split(r'[.\n]+', raw_line)
            if segment.strip()
        )
    current = 'general'
    sections = {'required': [], 'preferred': [], 'responsibilities': [], 'general': []}
    for line in lines:
        lowered = line.lower()
        if any(word in lowered for word in ('required', 'must have', 'requirements')):
            current = 'required'
        elif any(word in lowered for word in ('preferred', 'nice to have', 'bonus')):
            current = 'preferred'
        elif any(word in lowered for word in ('responsibilities', 'what you will do')):
            current = 'responsibilities'
        sections[current].append(line)
    return sections


def extract_job_description(text, company='', title=''):
    sections = split_sections(text)
    all_terms = normalize_terms(text)
    technical_terms = [
        term for term in all_terms
        if term in TECHNICAL_TERMS
    ]
    required_terms = normalize_terms(' '.join(sections['required']))
    preferred_terms = normalize_terms(' '.join(sections['preferred']))
    responsibility_terms = normalize_terms(' '.join(sections['responsibilities']))

    important_keywords = list(dict.fromkeys(
        technical_terms + required_terms + preferred_terms + responsibility_terms
    ))[:80]
    return {
        'job_title': str(title or '').strip(),
        'company': str(company or '').strip(),
        'required_skills': [
            term for term in required_terms
            if term in TECHNICAL_TERMS
        ],
        'preferred_skills': [
            term for term in preferred_terms
            if term in TECHNICAL_TERMS
        ],
        'required_qualifications': [
            line for line in sections['required']
            if not line.startswith(('•', '-'))
            or len(line) > 0
        ][:20],
        'experience_requirements': [
            line for line in sections['required']
            if re.search(r'\b\d+\s*(year|years)\b', line.lower())
        ],
        'responsibilities': sections['responsibilities'][:30],
        'technical_tools': technical_terms,
        'important_keywords': important_keywords,
    }


def resume_text(resume):
    values = [
        resume.professional_title,
        resume.professional_summary,
        resume.target_job_title,
    ]
    for record in resume.education_records.all():
        values += [record.degree, record.specialization, record.institution, record.description]
    for record in resume.experience_records.all():
        values += [
            record.job_title,
            record.company,
            record.responsibilities,
            record.achievements,
        ]
    for record in resume.project_records.all():
        values += [
            record.project_name,
            record.description,
            ' '.join(record.technologies or []),
        ]
    for record in resume.skill_records.all():
        values += [record.skill_name, record.category]
    for record in resume.certification_records.all():
        values += [record.certification_name, record.issuing_organization]
    for section in resume.custom_sections.filter(is_visible=True):
        values.append(str(section.content))
    return ' '.join(value for value in values if value)


def calculate_match(resume, extracted):
    resume_terms = set(normalize_terms(resume_text(resume)))
    required = extracted.get('required_skills', [])
    preferred = extracted.get('preferred_skills', [])
    keywords = extracted.get('important_keywords', [])

    def coverage(items):
        if not items:
            return None
        matched = [item for item in items if item.casefold() in resume_terms]
        return {
            'matched': matched,
            'missing': [item for item in items if item not in matched],
            'percentage': round((len(matched) / len(items)) * 100),
        }

    skills_coverage = coverage(list(dict.fromkeys(required + preferred)))
    keyword_coverage = coverage(keywords)

    skill_score = skills_coverage['percentage'] if skills_coverage else 0
    keyword_score = keyword_coverage['percentage'] if keyword_coverage else 0
    experience_score = 50 if resume.experience_records.exists() else 0
    education_score = 50 if resume.education_records.exists() else 0
    project_score = 50 if resume.project_records.exists() else 0

    available = [
        skill_score,
        keyword_score,
        experience_score,
        education_score,
        project_score,
    ]
    overall = round(sum(available) / len(available))

    return {
        'methodology': {
            'description': (
                'Transparent heuristic: equal-weighted skill, keyword, experience, '
                'education and project availability scores. It is not an official ATS score.'
            ),
            'overall_range': '0-100',
            'limitations': [
                'Does not parse semantic meaning beyond normalized text.',
                'Does not guarantee interview or ATS selection.',
                'Missing profile information is reported separately.',
            ],
        },
        'overall_score': overall,
        'category_scores': {
            'skills': skill_score,
            'keywords': keyword_score,
            'experience': experience_score,
            'education': education_score,
            'projects': project_score,
        },
        'matched_skills': skills_coverage['matched'] if skills_coverage else [],
        'missing_skills': skills_coverage['missing'] if skills_coverage else [],
        'matching_keywords': keyword_coverage['matched'] if keyword_coverage else [],
        'missing_keywords': keyword_coverage['missing'] if keyword_coverage else [],
        'strengths': [
            skill for skill in (skills_coverage['matched'] if skills_coverage else [])
        ][:20],
        'improvement_suggestions': [
            f'Clarify evidence for missing keyword: {keyword}'
            for keyword in (
                keyword_coverage['missing'] if keyword_coverage else []
            )[:10]
        ],
    }


@transaction.atomic
def analyze_job_description(user, resume, title, company, job_description):
    if resume is not None and resume.user_id != user.pk:
        raise NotFound('The resume was not found.')
    if len(job_description.strip()) < 30:
        raise ValidationError(
            {'job_description': 'Enter at least 30 characters of job description text.'}
        )
    extracted = extract_job_description(job_description, company, title)
    match = calculate_match(resume, extracted) if resume else {
        'methodology': {
            'description': 'Resume unavailable; scoring was not performed.',
            'overall_range': 'unavailable',
            'limitations': ['Select a saved resume to calculate match scores.'],
        },
        'overall_score': None,
        'category_scores': {},
        'strengths': [],
        'improvement_suggestions': [],
    }
    return JobDescriptionAnalysis.objects.create(
        user=user,
        resume=resume,
        title=title.strip(),
        company=company.strip(),
        job_description=job_description,
        extracted=extracted,
        match_result=match,
    )


@transaction.atomic
def create_tailoring_suggestions(user, resume, analysis):
    if resume.user_id != user.pk or analysis.user_id != user.pk:
        raise NotFound('The resume analysis was not found.')

    existing = TailoringSuggestion.objects.filter(
        user=user,
        resume=resume,
        analysis=analysis,
        status=TailoringSuggestionStatus.PENDING,
    ).exists()
    if existing:
        return list(TailoringSuggestion.objects.filter(
            user=user,
            resume=resume,
            analysis=analysis,
        ).order_by('-created_at'))

    suggestions = []
    missing_keywords = analysis.match_result.get('missing_keywords', [])
    extracted = analysis.extracted
    target_job = {
        'title': analysis.title,
        'company': analysis.company,
        'required_skills': extracted.get('required_skills', []),
        'preferred_skills': extracted.get('preferred_skills', []),
        'required_qualifications': extracted.get('required_qualifications', []),
        'experience_requirements': extracted.get('experience_requirements', []),
        'responsibilities': extracted.get('responsibilities', []),
        'missing_keywords': missing_keywords,
    }
    review, _ = run_resume_ai_feature(
        user,
        resume,
        'review_resume',
        {'target_job': target_job},
    )
    for finding in review.get('findings', [])[:20]:
        section = finding.get('section')
        field_name = finding.get('field_name')
        record_id = finding.get('record_id')
        if section not in {'professional_summary', 'experience', 'projects'}:
            continue
        if section == 'professional_summary':
            original = resume.professional_summary
        elif section == 'experience':
            record = resume.experience_records.filter(pk=record_id).first()
            if record is None:
                continue
            original = getattr(record, field_name, '')
        else:
            record = resume.project_records.filter(pk=record_id).first()
            if record is None:
                continue
            original = getattr(record, 'description', '')
        proposed = finding.get('suggestion', '')
        if (
            not isinstance(proposed, str)
            or not proposed.strip()
            or INSTRUCTIONAL_SUGGESTION.search(proposed.strip())
        ):
            continue
        suggestions.append(TailoringSuggestion(
            user=user,
            resume=resume,
            analysis=analysis,
            section=section,
            field_name=field_name,
            related_record_id=record_id,
            original_value=original,
            proposed_value=proposed,
            rationale=finding.get('rationale', ''),
            related_keywords=missing_keywords[:10],
        ))

    TailoringSuggestion.objects.bulk_create(suggestions)
    return list(TailoringSuggestion.objects.filter(
        user=user,
        resume=resume,
        analysis=analysis,
    ).order_by('-created_at'))


@transaction.atomic
def resolve_tailoring_suggestion(user, suggestion, accept):
    suggestion = TailoringSuggestion.objects.select_for_update().filter(
        pk=suggestion.pk,
        user=user,
        resume__user=user,
        status=TailoringSuggestionStatus.PENDING,
    ).first()
    if suggestion is None:
        raise NotFound('The pending tailoring suggestion was not found.')

    if not accept:
        suggestion.status = TailoringSuggestionStatus.REJECTED
        suggestion.resolved_at = timezone.now()
        suggestion.save(update_fields=('status', 'resolved_at'))
        return suggestion

    resume = resume = suggestion.resume
    section = suggestion.section
    field_name = suggestion.field_name
    proposed = suggestion.proposed_value

    if section == 'professional_summary' and field_name == 'professional_summary':
        if not isinstance(proposed, str):
            raise ValidationError({'suggestion': 'The proposed summary is invalid.'})
        resume.professional_summary = proposed
        resume.save(update_fields=('professional_summary', 'updated_at'))
    elif section == 'experience':
        record = resume.experience_records.filter(
            pk=suggestion.related_record_id,
        ).first()
        if record is None:
            raise NotFound('The targeted experience record was not found.')
        if field_name not in {'responsibilities', 'achievements'}:
            raise ValidationError({'suggestion': 'The experience field is unsupported.'})
        setattr(record, field_name, proposed)
        record.save(update_fields=(field_name,))
    elif section == 'projects':
        record = resume.project_records.filter(
            pk=suggestion.related_record_id,
        ).first()
        if record is None:
            raise NotFound('The targeted project record was not found.')
        if field_name != 'description':
            raise ValidationError({'suggestion': 'The project field is unsupported.'})
        record.description = proposed
        record.save(update_fields=('description',))
    else:
        raise ValidationError({'suggestion': 'This suggestion cannot be applied safely.'})

    suggestion.status = TailoringSuggestionStatus.ACCEPTED
    suggestion.resolved_at = timezone.now()
    suggestion.save(update_fields=('status', 'resolved_at'))
    resume.create_version(
        source=ResumeVersionSource.MANUAL_SAVE,
        change_description='Applied approved AI tailoring change.',
    )
    return suggestion
