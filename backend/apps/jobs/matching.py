import re

from apps.personalization.services import get_profile_context


def normalize(value):
    return set(re.findall(r'[a-zA-Z0-9+#.\-]{2,}', str(value or '').lower()))


def profile_text(profile_context, resume):
    sections = profile_context.get('sections', {})
    values = []
    values.extend(sections.get('skills', []))
    values.extend(sections.get('education', []))
    values.extend(sections.get('experience', []))
    values.extend(sections.get('projects', []))
    values.extend(sections.get('career_preferences', {}).values())
    values.extend(sections.get('career_goals', {}).values())
    values.extend(sections.get('professional_summary', {}).values())
    if resume:
        values.append(resume.professional_summary)
        values.append(resume.professional_title)
        values += [record.skill_name for record in resume.skill_records.all()]
        values += [record.job_title for record in resume.experience_records.all()]
        values += [record.project_name for record in resume.project_records.all()]
    return ' '.join(str(value) for value in values)


def calculate_job_match(user, job, resume=None):
    context = get_profile_context(user).context
    profile_terms = normalize(profile_text(context, resume))
    job_terms = normalize(
        ' '.join([
            job.title,
            job.description,
            job.location,
            ' '.join(job.required_skills),
        ])
    )
    matched = sorted(profile_terms & job_terms)
    missing = sorted(
        term for term in job_terms
        if term not in profile_terms
    )[:30]

    skills = [
        str(skill).lower()
        for skill in job.required_skills
        if str(skill).strip()
    ]
    skill_hits = [skill for skill in skills if normalize(skill) & profile_terms]
    skill_score = round((len(skill_hits) / len(skills)) * 100) if skills else 50
    experience_score = 50
    education_score = 50
    preference_score = 50

    sections = context.get('sections', {})
    preferences = sections.get('career_preferences', {})
    locations = preferences.get('preferred_locations') or []
    work_mode = preferences.get('preferred_work_mode')
    if locations:
        preference_score = 100 if any(
            str(location).lower() in job.location.lower()
            or str(location).lower() == 'remote'
            and job.work_arrangement == 'remote'
            for location in locations
        ) else 25
    if work_mode:
        preference_score = max(
            preference_score,
            100 if work_mode.lower() in job.work_arrangement else 25,
        )

    if resume:
        experience_score = 100 if resume.experience_records.exists() else 50
        education_score = 100 if resume.education_records.exists() else 50
    else:
        experiences = sections.get('experience', [])
        education = sections.get('education', [])
        experience_score = 100 if experiences else 50
        education_score = 100 if education else 50

    overall = round(
        skill_score * 0.35
        + experience_score * 0.20
        + education_score * 0.15
        + preference_score * 0.15
        + min(100, len(matched) * 5) * 0.15
    )
    return {
        'methodology': {
            'description': (
                'Transparent heuristic combining skills 35%, experience 20%, '
                'education 15%, preferences 15%, and keyword overlap 15%.'
            ),
            'limitations': [
                'Not an official ATS or hiring prediction.',
                'Missing profile fields are unavailable, not proof of lack.',
                'Provider descriptions may be incomplete or delayed.',
            ],
        },
        'overall_score': overall,
        'category_scores': {
            'skills': skill_score,
            'experience': experience_score,
            'education': education_score,
            'career_preferences': preference_score,
        },
        'matching_skills': skill_hits,
        'missing_skills': [
            skill for skill in skills
            if skill not in skill_hits
        ],
        'matching_keywords': matched[:30],
        'missing_keywords': missing,
        'relevant_projects': [
            str(project.get('title') or '')
            for project in sections.get('projects', [])
            if project.get('title')
        ],
        'reasons': [
            f'{len(skill_hits)} of {len(skills)} listed skills match your approved profile.'
            if skills else 'Skills could not be determined from the source listing.',
            'Location or work-arrangement preferences contributed to this score.'
            if locations or work_mode else 'Career preferences were not provided.',
        ],
    }
