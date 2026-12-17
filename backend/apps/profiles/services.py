from .models import (
    CareerGoal,
    CareerPreference,
    Certification,
    Education,
    EmploymentType,
    Experience,
    Project,
    ProficiencyLevel,
    Skill,
    UserProfile,
)


SECTION_DEFINITIONS = (
    ('personal_information', 'Personal information', 15),
    ('headline_and_summary', 'Professional headline and summary', 10),
    ('education', 'Education', 15),
    ('skills', 'Skills', 15),
    ('projects', 'Projects', 15),
    ('experience', 'Work experience / internship', 10),
    ('certifications', 'Certifications', 5),
    ('preferences_and_goals', 'Career preferences and goals', 15),
)


def _valid_education(user):
    return any(
        record.institution.strip()
        and record.degree.strip()
        and record.field_of_study.strip()
        and record.start_date is not None
        and (record.end_date is None or record.end_date >= record.start_date)
        and (not record.currently_studying or record.end_date is None)
        for record in Education.objects.filter(user=user)
    )


def _valid_experience(user):
    return any(
        record.company_name.strip()
        and record.job_title.strip()
        and record.description.strip()
        and record.employment_type in EmploymentType.values
        and record.start_date is not None
        and (record.end_date is None or record.end_date >= record.start_date)
        and (not record.currently_working or record.end_date is None)
        for record in Experience.objects.filter(user=user)
    )


def _valid_skill(user):
    return any(
        record.skill.name.strip()
        and record.skill.category in Skill.Category.values
        and record.proficiency_level in ProficiencyLevel.values
        and (
            record.years_of_experience is None
            or 0 <= record.years_of_experience <= 80
        )
        for record in user.user_skills.select_related('skill').all()
    )


def _valid_project(user):
    return any(
        project.title.strip()
        and project.description.strip()
        and (
            project.start_date is None
            or project.end_date is None
            or project.end_date >= project.start_date
        )
        for project in Project.objects.filter(user=user)
    )


def _valid_certification(user):
    return any(
        certification.name.strip()
        and certification.issuing_organization.strip()
        and certification.issue_date is not None
        and (
            certification.expiry_date is None
            or certification.expiry_date >= certification.issue_date
        )
        for certification in Certification.objects.filter(user=user)
    )


def _has_values(values):
    return isinstance(values, list) and any(
        isinstance(value, str) and value.strip()
        for value in values
    )


def _section(key, name, weight, completed, missing, completion_basis=None):
    section = {
        'key': key,
        'name': name,
        'weight': weight,
        'completed': bool(completed),
        'status': 'completed' if completed else 'incomplete',
        'missing_required_fields': [] if completed else missing,
    }
    if completion_basis:
        section['completion_basis'] = completion_basis
    return section


def get_onboarding_progress(user):
    profile = UserProfile.objects.filter(user=user).first()
    preference = CareerPreference.objects.filter(user=user).first()
    goal = CareerGoal.objects.filter(user=user).first()

    personal_missing = []
    if not profile or not profile.full_name.strip():
        personal_missing.append('full_name')
    if not profile or not profile.current_location.strip():
        personal_missing.append('current_location')

    headline_missing = []
    if not profile or not profile.headline.strip():
        headline_missing.append('headline')
    if not profile or not profile.professional_summary.strip():
        headline_missing.append('professional_summary')

    has_experience = _valid_experience(user)
    is_fresher = bool(profile and profile.is_fresher)
    experience_complete = has_experience or is_fresher
    experience_basis = (
        'experience_record' if has_experience else 'fresher_choice' if is_fresher else None
    )

    has_certification = _valid_certification(user)
    no_certifications_yet = bool(profile and profile.no_certifications_yet)
    certifications_complete = has_certification or no_certifications_yet
    certifications_basis = (
        'certification_record'
        if has_certification
        else 'no_certifications_choice'
        if no_certifications_yet
        else None
    )

    preference_goal_missing = []
    if not preference or not _has_values(preference.preferred_job_roles):
        preference_goal_missing.append('preferred_job_roles')
    if not goal or not goal.target_role.strip():
        preference_goal_missing.append('target_role')

    sections = [
        _section(
            'personal_information',
            'Personal information',
            15,
            not personal_missing,
            personal_missing,
        ),
        _section(
            'headline_and_summary',
            'Professional headline and summary',
            10,
            not headline_missing,
            headline_missing,
        ),
        _section(
            'education',
            'Education',
            15,
            _valid_education(user),
            ['at_least_one_valid_education_record'],
        ),
        _section(
            'skills',
            'Skills',
            15,
            _valid_skill(user),
            ['at_least_one_valid_skill'],
        ),
        _section(
            'projects',
            'Projects',
            15,
            _valid_project(user),
            ['at_least_one_valid_project'],
        ),
        _section(
            'experience',
            'Work experience / internship',
            10,
            experience_complete,
            ['experience_record_or_is_fresher'],
            experience_basis,
        ),
        _section(
            'certifications',
            'Certifications',
            5,
            certifications_complete,
            ['certification_record_or_no_certifications_yet'],
            certifications_basis,
        ),
        _section(
            'preferences_and_goals',
            'Career preferences and goals',
            15,
            not preference_goal_missing,
            preference_goal_missing,
        ),
    ]

    completion_percentage = min(
        100,
        sum(section['weight'] for section in sections if section['completed']),
    )
    completed_sections = [
        section['name'] for section in sections if section['completed']
    ]
    missing_sections = [
        section['name'] for section in sections if not section['completed']
    ]

    return {
        'completion_percentage': completion_percentage,
        'onboarding_completed': completion_percentage == 100,
        'completed_sections': completed_sections,
        'missing_sections': missing_sections,
        'sections': sections,
    }


def sync_onboarding_status(user):
    profile = UserProfile.objects.filter(user=user).first()
    if profile is None:
        return None

    completed = get_onboarding_progress(user)['onboarding_completed']
    if profile.onboarding_completed != completed:
        profile.onboarding_completed = completed
        profile.save(update_fields=('onboarding_completed', 'updated_at'))
    return profile
