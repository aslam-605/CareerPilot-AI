from datetime import date

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from apps.profiles.models import UserProfile

from .models import (
    Resume,
    ResumeCertification,
    ResumeCustomSection,
    ResumeEducation,
    ResumeExperience,
    ResumeProject,
    ResumeSkill,
    ResumeTemplate,
    ResumeVersion,
    ResumeVersionSource,
)


User = get_user_model()


class ResumeModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='resume-owner@example.com',
            password='Secure-Resume-Passphrase-984!',
        )
        self.other_user = User.objects.create_user(
            email='other-resume-owner@example.com',
            password='Another-Resume-Passphrase-648!',
        )

    def create_resume(self, user=None, **kwargs):
        return Resume.objects.create(
            user=user or self.user,
            title=kwargs.pop('title', 'Software Engineer'),
            **kwargs,
        )

    def assert_database_constraint_rejects(self, record):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                record.save()

    def test_user_can_create_multiple_resumes_with_different_templates(self):
        professional = self.create_resume(template=ResumeTemplate.PROFESSIONAL)
        modern = self.create_resume(
            title='Developer Resume',
            template=ResumeTemplate.MODERN,
        )

        self.assertEqual(self.user.resumes.count(), 2)
        self.assertEqual(professional.template, 'professional')
        self.assertEqual(modern.template, 'modern')
        self.assertQuerySetEqual(
            Resume.objects.filter(user=self.other_user),
            [],
        )

    def test_resume_data_is_an_independent_profile_snapshot(self):
        profile = UserProfile.objects.create(
            user=self.user,
            full_name='Taylor Original',
            headline='Software developer',
            professional_summary='Builds reliable systems.',
        )
        resume = self.create_resume(
            full_name=profile.full_name,
            professional_title=profile.headline,
            professional_summary=profile.professional_summary,
            email=self.user.email,
        )

        profile.full_name = 'Taylor Updated'
        profile.save()
        self.user.email = 'updated@example.com'
        self.user.save(update_fields=('email',))
        resume.refresh_from_db()

        self.assertEqual(resume.full_name, 'Taylor Original')
        self.assertEqual(resume.email, 'resume-owner@example.com')

    def test_snapshot_captures_resume_content_and_versions_are_immutable(self):
        resume = self.create_resume(
            full_name='Taylor Example',
            professional_summary='Builds APIs.',
        )
        education = ResumeEducation.objects.create(
            resume=resume,
            institution='North University',
            degree='Bachelor of Science',
            specialization='Computer Science',
            start_date=date(2020, 9, 1),
            end_date=date(2024, 5, 30),
        )
        ResumeExperience.objects.create(
            resume=resume,
            company='Example Labs',
            job_title='Developer',
            responsibilities='Maintained application services.',
            achievements='Improved service reliability.',
        )
        ResumeProject.objects.create(
            resume=resume,
            project_name='Portfolio API',
            technologies=['Django', 'MySQL'],
        )
        ResumeSkill.objects.create(
            resume=resume,
            skill_name='Python',
            category='programming_language',
        )
        ResumeCertification.objects.create(
            resume=resume,
            certification_name='Cloud Fundamentals',
            issuing_organization='Example Academy',
        )
        ResumeCustomSection.objects.create(
            resume=resume,
            section_type='publications',
            title='Publications',
            content=[{'title': 'A sample article'}],
            display_order=1,
        )

        first_version = resume.create_version()
        self.assertEqual(first_version.version_number, 1)
        self.assertEqual(first_version.source, ResumeVersionSource.MANUAL_SAVE)
        self.assertEqual(
            first_version.content_snapshot['resume']['full_name'],
            'Taylor Example',
        )
        self.assertEqual(
            first_version.content_snapshot['education'][0]['institution'],
            'North University',
        )
        self.assertEqual(
            first_version.content_snapshot['custom_sections'][0]['section_type'],
            'publications',
        )

        resume.full_name = 'Taylor Revised'
        resume.save()
        education.description = 'Graduated with honors.'
        education.save()
        second_version = resume.create_version(
            source=ResumeVersionSource.PROFILE_IMPORT,
        )

        self.assertEqual(second_version.version_number, 2)
        self.assertEqual(
            second_version.content_snapshot['resume']['full_name'],
            'Taylor Revised',
        )
        self.assertEqual(
            first_version.content_snapshot['resume']['full_name'],
            'Taylor Example',
        )
        self.assertEqual(
            first_version.content_snapshot['education'][0]['description'],
            '',
        )
        self.assertEqual(
            second_version.content_snapshot['education'][0]['description'],
            'Graduated with honors.',
        )
        self.assertEqual(ResumeVersion.objects.filter(resume=resume).count(), 2)

    def test_version_snapshots_reject_mutation_and_direct_deletion(self):
        resume = self.create_resume()
        version = resume.create_version()
        version.content_snapshot['resume']['title'] = 'Changed'

        with self.assertRaises(ValidationError):
            version.save()
        with self.assertRaises(ValidationError):
            version.delete()
        with self.assertRaises(ValidationError):
            ResumeVersion.objects.filter(pk=version.pk).update(
                source=ResumeVersionSource.AI_ASSISTANT,
            )
        with self.assertRaises(ValidationError):
            ResumeVersion.objects.filter(pk=version.pk).delete()

        version.refresh_from_db()
        self.assertEqual(version.content_snapshot['resume']['title'], resume.title)

    def test_version_number_must_be_sequential(self):
        resume = self.create_resume()
        first_version = resume.create_version()
        non_sequential = ResumeVersion(
            resume=resume,
            version_number=3,
            content_snapshot={'schema_version': 1},
        )

        self.assertEqual(first_version.version_number, 1)
        with self.assertRaises(ValidationError):
            non_sequential.save()
        self.assertEqual(ResumeVersion.objects.filter(resume=resume).count(), 1)

    def test_date_range_constraints_reject_invalid_records(self):
        resume = self.create_resume()

        self.assert_database_constraint_rejects(
            ResumeEducation(
                resume=resume,
                start_date=date(2024, 1, 1),
                end_date=date(2023, 1, 1),
            )
        )
        self.assert_database_constraint_rejects(
            ResumeEducation(
                resume=resume,
                start_date=date(2020, 1, 1),
                currently_studying=True,
                end_date=date(2021, 1, 1),
            )
        )
        self.assert_database_constraint_rejects(
            ResumeExperience(
                resume=resume,
                start_date=date(2024, 1, 1),
                end_date=date(2023, 1, 1),
            )
        )
        self.assert_database_constraint_rejects(
            ResumeProject(
                resume=resume,
                start_date=date(2024, 1, 1),
                end_date=date(2023, 1, 1),
            )
        )

    def test_order_constraints_and_extensible_sections(self):
        resume = self.create_resume()

        self.assert_database_constraint_rejects(
            ResumeSkill(resume=resume, skill_name='Python', display_order=-1)
        )
        custom_section = ResumeCustomSection.objects.create(
            resume=resume,
            section_type='volunteer-experience',
            title='Community work',
            content=['Mentored new developers.'],
            display_order=3,
            is_visible=False,
        )

        self.assertEqual(custom_section.section_type, 'volunteer-experience')
        self.assertFalse(custom_section.is_visible)

    def test_deleting_resume_cascades_only_its_data_and_versions(self):
        resume = self.create_resume()
        other_resume = self.create_resume(
            user=self.other_user,
            title='Other user resume',
        )
        education = ResumeEducation.objects.create(
            resume=resume,
            institution='North University',
        )
        experience = ResumeExperience.objects.create(
            resume=resume,
            company='Example Labs',
        )
        project = ResumeProject.objects.create(
            resume=resume,
            project_name='Portfolio API',
        )
        skill = ResumeSkill.objects.create(resume=resume, skill_name='Python')
        certification = ResumeCertification.objects.create(
            resume=resume,
            certification_name='Cloud Fundamentals',
        )
        section = ResumeCustomSection.objects.create(
            resume=resume,
            section_type='achievements',
            title='Achievements',
        )
        version = resume.create_version()
        other_version = other_resume.create_version()

        resume.delete()

        self.assertFalse(Resume.objects.filter(pk=resume.pk).exists())
        self.assertFalse(ResumeEducation.objects.filter(pk=education.pk).exists())
        self.assertFalse(ResumeExperience.objects.filter(pk=experience.pk).exists())
        self.assertFalse(ResumeProject.objects.filter(pk=project.pk).exists())
        self.assertFalse(ResumeSkill.objects.filter(pk=skill.pk).exists())
        self.assertFalse(ResumeCertification.objects.filter(pk=certification.pk).exists())
        self.assertFalse(ResumeCustomSection.objects.filter(pk=section.pk).exists())
        self.assertFalse(ResumeVersion.objects.filter(pk=version.pk).exists())
        self.assertTrue(ResumeVersion.objects.filter(pk=other_version.pk).exists())
        self.assertEqual(self.other_user.resumes.count(), 1)
