from datetime import date
from unittest.mock import patch
import io

import pymupdf as fitz
from docx import Document

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.profiles.models import (
    Certification,
    Education,
    Experience,
    Project,
    Skill,
    UserProfile,
    UserSkill,
)

from .models import (
    Resume,
    ResumeCertification,
    ResumeCustomSection,
    ResumeEducation,
    ResumeExperience,
    ResumeProject,
    ResumeSkill,
    ResumeVersion,
)


User = get_user_model()


class ResumeApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='resume-api-owner@example.com',
            password='Secure-Resume-API-Passphrase-984!',
        )
        self.other_user = User.objects.create_user(
            email='resume-api-other@example.com',
            password='Another-Resume-API-Passphrase-648!',
        )
        self.client.force_authenticate(self.user)

    def payload(self, response):
        self.assertIn('success', response.data)
        self.assertIn('data', response.data)
        return response.data['data']

    def create_resume(self, user=None, **values):
        return Resume.objects.create(
            user=user or self.user,
            title=values.pop('title', 'API Resume'),
            **values,
        )

    def test_resume_crud_and_user_ownership(self):
        collection_url = reverse('resume-list')
        create = self.client.post(
            collection_url,
            {
                'title': 'Backend Engineer',
                'template': 'modern',
                'full_name': 'Taylor Example',
                'user': self.other_user.pk,
            },
            format='json',
        )
        self.assertEqual(create.status_code, 201)
        resume_id = self.payload(create)['id']
        resume = Resume.objects.get(pk=resume_id)
        self.assertEqual(resume.user, self.user)

        other_resume = self.create_resume(user=self.other_user)
        listing = self.client.get(collection_url)
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(len(self.payload(listing)), 1)

        detail_url = reverse('resume-detail', args=[resume_id])
        retrieved = self.client.get(detail_url)
        self.assertEqual(retrieved.status_code, 200)
        self.assertEqual(self.payload(retrieved)['full_name'], 'Taylor Example')

        update = self.client.patch(
            detail_url,
            {'title': 'Updated Resume', 'user': self.other_user.pk},
            format='json',
        )
        self.assertEqual(update.status_code, 200)
        resume.refresh_from_db()
        self.assertEqual(resume.title, 'Updated Resume')
        self.assertEqual(resume.user, self.user)

        self.assertEqual(
            self.client.get(reverse('resume-detail', args=[other_resume.pk])).status_code,
            404,
        )
        self.assertEqual(self.client.delete(detail_url).status_code, 204)
        self.assertFalse(Resume.objects.filter(pk=resume_id).exists())
        self.assertTrue(Resume.objects.filter(pk=other_resume.pk).exists())

    def test_primary_resume_is_unique_and_scoped_to_one_user(self):
        first = self.create_resume(title='First', is_primary=True)
        second = self.create_resume(title='Second')

        set_first = self.client.post(
            reverse('resume-set-primary', args=[second.pk]),
            {},
            format='json',
        )
        self.assertEqual(set_first.status_code, 200)
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertFalse(first.is_primary)
        self.assertTrue(second.is_primary)
        self.assertEqual(
            Resume.objects.filter(user=self.user, is_primary=True).count(),
            1,
        )
        self.assertEqual(
            self.client.post(
                reverse(
                    'resume-set-primary',
                    args=[self.create_resume(user=self.other_user).pk],
                ),
                {},
                format='json',
            ).status_code,
            404,
        )

    def test_resume_accepts_target_status_and_summary_fields(self):
        create = self.client.post(
            reverse('resume-list'),
            {
                'title': 'Targeted resume',
                'target_job_title': 'Backend engineer',
                'target_company': 'Example Inc',
                'template': 'modern',
                'summary': 'Backend resume summary',
                'status': 'completed',
            },
            format='json',
        )
        self.assertEqual(create.status_code, 201, create.data)
        data = self.payload(create)
        self.assertEqual(data['target_job_title'], 'Backend engineer')
        self.assertEqual(data['target_company'], 'Example Inc')
        self.assertEqual(data['summary'], 'Backend resume summary')
        self.assertEqual(data['status'], 'completed')

    def test_duplicate_snapshot_is_not_created(self):
        resume = self.create_resume(full_name='Taylor Example')
        url = reverse('resume-versions', args=[resume.pk])

        first = self.client.post(url, {}, format='json')
        second = self.client.post(url, {}, format='json')

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(
            self.payload(first)['id'],
            self.payload(second)['id'],
        )
        self.assertEqual(resume.versions.count(), 1)

    def test_resume_endpoints_require_authentication(self):
        self.client.force_authenticate(None)
        response = self.client.get(reverse('resume-list'))
        self.assertEqual(response.status_code, 401)
        resume = Resume.objects.create(
            user=self.other_user,
            title='Private',
        )
        self.assertEqual(
            self.client.get(
                reverse('resume-export-pdf', args=[resume.pk]),
            ).status_code,
            401,
        )

    def test_nested_sections_are_scoped_to_owned_parent(self):
        resume = self.create_resume()
        other_resume = self.create_resume(user=self.other_user, title='Private')

        for route_name, values, model, expected in (
            (
                'resume-education-list',
                {'institution': 'North University', 'degree': 'BSc'},
                ResumeEducation,
                {'institution': 'North University'},
            ),
            (
                'resume-experience-list',
                {'company': 'Example Labs', 'job_title': 'Developer'},
                ResumeExperience,
                {'company': 'Example Labs'},
            ),
            (
                'resume-project-list',
                {'project_name': 'Portfolio API', 'technologies': ['Django']},
                ResumeProject,
                {'project_name': 'Portfolio API'},
            ),
            (
                'resume-skill-list',
                {'skill_name': 'Python', 'category': 'programming_language'},
                ResumeSkill,
                {'skill_name': 'Python'},
            ),
            (
                'resume-certification-list',
                {
                    'certification_name': 'Cloud Fundamentals',
                    'issuing_organization': 'Example Academy',
                },
                ResumeCertification,
                {'certification_name': 'Cloud Fundamentals'},
            ),
            (
                'resume-section-list',
                {
                    'section_type': 'publications',
                    'title': 'Publications',
                    'content': [{'title': 'Article'}],
                    'display_order': 2,
                },
                ResumeCustomSection,
                {'section_type': 'publications'},
            ),
        ):
            url = reverse(route_name, kwargs={'resume_id': resume.pk})
            create = self.client.post(
                url,
                {**values, 'resume': other_resume.pk},
                format='json',
            )
            self.assertEqual(create.status_code, 201, create.data)
            created = model.objects.get(pk=self.payload(create)['id'])
            self.assertEqual(created.resume, resume)
            for field, expected_value in expected.items():
                self.assertEqual(getattr(created, field), expected_value)

            detail_url = reverse(
                route_name.replace('-list', '-detail'),
                kwargs={'resume_id': resume.pk, 'pk': created.pk},
            )
            updated = self.client.patch(
                detail_url,
                {'display_order': 7},
                format='json',
            )
            self.assertEqual(updated.status_code, 200, updated.data)
            created.refresh_from_db()
            self.assertEqual(created.display_order, 7)
            self.assertEqual(self.client.delete(detail_url).status_code, 204)

            other_parent_url = reverse(
                route_name,
                kwargs={'resume_id': other_resume.pk},
            )
            self.assertEqual(self.client.get(other_parent_url).status_code, 404)

    def test_nested_updates_validate_dates_and_reject_cross_parent_ids(self):
        resume = self.create_resume()
        other_resume = self.create_resume(user=self.other_user, title='Private')
        child = ResumeEducation.objects.create(
            resume=resume,
            institution='North University',
            start_date=date(2020, 1, 1),
            end_date=date(2021, 1, 1),
        )
        other_child = ResumeEducation.objects.create(
            resume=other_resume,
            institution='Private University',
        )
        own_url = reverse(
            'resume-education-detail',
            kwargs={'resume_id': resume.pk, 'pk': child.pk},
        )
        invalid = self.client.patch(
            own_url,
            {'end_date': '2019-01-01'},
            format='json',
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertFalse(invalid.data['success'])

        foreign_url = reverse(
            'resume-education-detail',
            kwargs={'resume_id': resume.pk, 'pk': other_child.pk},
        )
        self.assertEqual(self.client.get(foreign_url).status_code, 404)
        self.assertEqual(self.client.delete(foreign_url).status_code, 404)

    def test_duplicate_copies_sections_but_not_history(self):
        original = self.create_resume(
            title='Original',
            full_name='Taylor Example',
            template='minimal',
        )
        ResumeEducation.objects.create(
            resume=original,
            institution='North University',
            display_order=3,
        )
        ResumeCustomSection.objects.create(
            resume=original,
            section_type='achievements',
            title='Achievements',
            content=['Won an award'],
        )
        original.create_version()

        duplicate_response = self.client.post(
            reverse('resume-duplicate', args=[original.pk]),
            {'title': 'Tailored Copy'},
            format='json',
        )
        self.assertEqual(duplicate_response.status_code, 201)
        duplicate_id = self.payload(duplicate_response)['id']
        duplicate = Resume.objects.get(pk=duplicate_id)
        self.assertEqual(duplicate.user, self.user)
        self.assertEqual(duplicate.template, original.template)
        self.assertEqual(duplicate.education_records.get().display_order, 3)
        self.assertEqual(duplicate.custom_sections.get().content, ['Won an award'])
        self.assertEqual(duplicate.versions.count(), 1)
        self.assertEqual(original.versions.count(), 1)

        foreign_copy = self.client.post(
            reverse('resume-duplicate', args=[self.create_resume(user=self.other_user).pk]),
            {},
            format='json',
        )
        self.assertEqual(foreign_copy.status_code, 404)

    def test_profile_import_requires_mode_preserves_and_deduplicates_content(self):
        UserProfile.objects.create(
            user=self.user,
            full_name='Taylor Profile',
            headline='Software developer',
            phone_number='555-0123',
            current_location='Toronto',
            professional_summary='Builds software.',
        )
        Education.objects.create(
            user=self.user,
            institution='North University',
            degree='Bachelor',
            field_of_study='Computer Science',
            start_date=date(2020, 9, 1),
        )
        resume = self.create_resume(
            full_name='Existing Resume Name',
            professional_summary='Resume-authored summary.',
        )
        url = reverse('resume-import-profile', args=[resume.pk])

        missing_mode = self.client.post(url, {}, format='json')
        self.assertEqual(missing_mode.status_code, 400)

        imported = self.client.post(
            url,
            {'mode': 'fill_empty'},
            format='json',
        )
        self.assertEqual(imported.status_code, 200, imported.data)
        data = self.payload(imported)
        self.assertEqual(data['mode'], 'fill_empty')
        self.assertEqual(data['resume']['full_name'], 'Existing Resume Name')
        self.assertEqual(data['resume']['professional_summary'], 'Resume-authored summary.')
        self.assertEqual(data['resume']['phone'], '555-0123')
        self.assertEqual(resume.education_records.count(), 1)

        repeated = self.client.post(url, {'mode': 'fill_empty'}, format='json')
        self.assertEqual(repeated.status_code, 200)
        resume.refresh_from_db()
        self.assertEqual(resume.education_records.count(), 1)
        self.assertEqual(resume.full_name, 'Existing Resume Name')

    def test_profile_import_replace_requires_confirmation_and_copies_all_records(self):
        UserProfile.objects.create(
            user=self.user,
            full_name='Taylor Profile',
            headline='Engineer',
        )
        profile_education = Education.objects.create(
            user=self.user,
            institution='North University',
            degree='Bachelor',
            field_of_study='Computing',
            start_date=date(2020, 1, 1),
        )
        experience = Experience.objects.create(
            user=self.user,
            company_name='Example Labs',
            job_title='Developer',
            employment_type='full_time',
            start_date=date(2021, 1, 1),
            description='Built APIs.',
        )
        Project.objects.create(
            user=self.user,
            title='Portfolio',
            description='A personal website.',
            technologies_used=['React'],
        )
        skill = Skill.objects.create(name='Python', category='programming_language')
        UserSkill.objects.create(
            user=self.user,
            skill=skill,
            proficiency_level='advanced',
        )
        Certification.objects.create(
            user=self.user,
            name='Cloud Fundamentals',
            issuing_organization='Example Academy',
            issue_date=date(2024, 1, 1),
        )
        resume = self.create_resume(full_name='Old name')
        ResumeEducation.objects.create(resume=resume, institution='Old school')
        url = reverse('resume-import-profile', args=[resume.pk])

        not_confirmed = self.client.post(
            url,
            {'mode': 'replace'},
            format='json',
        )
        self.assertEqual(not_confirmed.status_code, 400)
        self.assertTrue(
            ResumeEducation.objects.filter(resume=resume, institution='Old school').exists()
        )

        replaced = self.client.post(
            url,
            {'mode': 'replace', 'confirm_replace': True},
            format='json',
        )
        self.assertEqual(replaced.status_code, 200, replaced.data)
        resume.refresh_from_db()
        self.assertEqual(resume.full_name, 'Taylor Profile')
        self.assertFalse(
            ResumeEducation.objects.filter(resume=resume, institution='Old school').exists()
        )
        self.assertEqual(
            ResumeEducation.objects.get(resume=resume).institution,
            profile_education.institution,
        )
        self.assertEqual(ResumeExperience.objects.get(resume=resume).company, experience.company_name)
        self.assertEqual(ResumeProject.objects.get(resume=resume).project_name, 'Portfolio')
        self.assertEqual(ResumeSkill.objects.get(resume=resume).skill_name, 'Python')
        self.assertEqual(
            ResumeCertification.objects.get(resume=resume).certification_name,
            'Cloud Fundamentals',
        )

    def test_profile_import_uses_only_request_user_profile(self):
        UserProfile.objects.create(user=self.other_user, full_name='Private Profile')
        resume = self.create_resume(user=self.other_user, full_name='Private Resume')
        response = self.client.post(
            reverse('resume-import-profile', args=[resume.pk]),
            {'mode': 'replace', 'confirm_replace': True},
            format='json',
        )
        self.assertEqual(response.status_code, 404)
        resume.refresh_from_db()
        self.assertEqual(resume.full_name, 'Private Resume')

    def test_profile_import_from_empty_profile_keeps_resume_independent(self):
        resume = self.create_resume()
        response = self.client.post(
            reverse('resume-import-profile', args=[resume.pk]),
            {'mode': 'fill_empty'},
            format='json',
        )

        self.assertEqual(response.status_code, 200, response.data)
        resume.refresh_from_db()
        self.assertEqual(resume.email, self.user.email)
        self.assertEqual(resume.full_name, '')
        self.assertEqual(resume.education_records.count(), 0)
        self.assertEqual(
            self.payload(response)['imported'],
            {
                'education': 0,
                'experience': 0,
                'projects': 0,
                'skills': 0,
                'certifications': 0,
            },
        )

    def test_profile_import_rolls_back_all_changes_on_failure(self):
        UserProfile.objects.create(user=self.user, full_name='Taylor Profile')
        resume = self.create_resume()

        def fail_after_partial_import(user, target_resume, mode):
            ResumeEducation.objects.create(
                resume=target_resume,
                institution='Temporary imported record',
            )
            raise RuntimeError('Simulated import failure')

        with patch(
            'apps.resumes.views._import_profile_data',
            side_effect=fail_after_partial_import,
        ):
            with self.assertRaises(RuntimeError):
                self.client.post(
                    reverse('resume-import-profile', args=[resume.pk]),
                    {'mode': 'fill_empty'},
                    format='json',
                )

        resume.refresh_from_db()
        self.assertEqual(resume.full_name, '')
        self.assertIsNone(resume.profile_imported_at)
        self.assertFalse(
            ResumeEducation.objects.filter(
                resume=resume,
                institution='Temporary imported record',
            ).exists()
        )

    def test_version_endpoints_create_sequence_list_and_scope_detail(self):
        resume = self.create_resume(full_name='Taylor Example')
        other_resume = self.create_resume(user=self.other_user, title='Private')

        create_url = reverse('resume-versions', args=[resume.pk])
        first = self.client.post(create_url, {}, format='json')
        second = self.client.post(
            create_url,
            {},
            format='json',
        )
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 200)
        first_data = self.payload(first)
        self.assertEqual(first_data['version_number'], 1)
        self.assertEqual(self.payload(second)['version_number'], 1)
        self.assertEqual(self.payload(second)['source'], 'manual_save')
        self.assertEqual(
            first_data['content_snapshot']['resume']['full_name'],
            'Taylor Example',
        )

        listed = self.client.get(create_url)
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(
            [item['version_number'] for item in self.payload(listed)],
            [1],
        )
        detail = self.client.get(
            reverse(
                'resume-version-detail',
                kwargs={'resume_id': resume.pk, 'version_id': first_data['id']},
            )
        )
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(self.payload(detail)['id'], first_data['id'])
        self.assertEqual(
            self.client.post(
                create_url,
                {'source': 'ai_assistant'},
                format='json',
            ).status_code,
            400,
        )
        self.assertFalse(
            ResumeVersion.objects.filter(resume=other_resume).exists()
        )
        self.assertEqual(
            self.client.get(
                reverse(
                    'resume-version-detail',
                    kwargs={
                        'resume_id': other_resume.pk,
                        'version_id': first_data['id'],
                    },
                )
            ).status_code,
            404,
        )

    def test_restore_version_restores_content_and_creates_new_version(self):
        resume = self.create_resume(full_name='Original name')
        first = resume.create_version(change_description='Initial snapshot.')

        resume.full_name = 'Later name'
        resume.save(update_fields=('full_name', 'updated_at'))
        ResumeEducation.objects.create(
            resume=resume,
            institution='Later University',
        )
        later = resume.create_version(change_description='Later snapshot.')

        response = self.client.post(
            reverse(
                'resume-version-restore',
                kwargs={
                    'resume_id': resume.pk,
                    'version_id': first.pk,
                },
            ),
            {},
            format='json',
        )

        self.assertEqual(response.status_code, 200, response.data)
        resume.refresh_from_db()
        self.assertEqual(resume.full_name, 'Original name')
        self.assertFalse(
            ResumeEducation.objects.filter(
                resume=resume,
                institution='Later University',
            ).exists()
        )
        new_version = ResumeVersion.objects.filter(resume=resume).order_by(
            '-version_number'
        ).first()
        self.assertEqual(new_version.version_number, later.version_number + 1)
        self.assertEqual(new_version.source, 'restore')
        self.assertIn('Restored version', new_version.change_description)

    def test_pdf_and_docx_exports_use_saved_owned_resume_content(self):
        resume = self.create_resume(
            full_name='Taylor Example',
            professional_title='Backend Engineer',
            professional_summary='Builds reliable APIs.',
            template='ats',
        )
        ResumeEducation.objects.create(
            resume=resume,
            institution='North University',
            degree='Bachelor',
        )
        ResumeCustomSection.objects.create(
            resume=resume,
            section_type='publications',
            title='Publications',
            content=['CareerPilot Architecture'],
            display_order=1,
            is_visible=True,
        )

        pdf = self.client.get(
            reverse('resume-export-pdf', args=[resume.pk]),
        )
        docx = self.client.get(
            reverse('resume-export-docx', args=[resume.pk]),
        )

        self.assertEqual(pdf.status_code, 200)
        self.assertEqual(pdf['Content-Type'], 'application/pdf')
        pdf_text = ''.join(
            page.get_text()
            for page in fitz.open(stream=pdf.content, filetype='pdf')
        )
        self.assertIn('Taylor Example', pdf_text)
        self.assertIn('Builds reliable APIs.', pdf_text)
        self.assertIn('North University', pdf_text)

        self.assertEqual(docx.status_code, 200)
        self.assertEqual(
            docx['Content-Type'],
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        )
        doc = Document(io.BytesIO(docx.content))
        doc_text = '\n'.join(
            paragraph.text
            for paragraph in doc.paragraphs
        )
        self.assertIn('Taylor Example', doc_text)
        self.assertIn('Builds reliable APIs.', doc_text)
        self.assertIn('Publications', doc_text)

        foreign = self.create_resume(
            user=self.other_user,
            full_name='Private User',
        )
        self.assertEqual(
            self.client.get(
                reverse('resume-export-pdf', args=[foreign.pk]),
            ).status_code,
            404,
        )
