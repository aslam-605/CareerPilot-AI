import io
import re

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer


def _clean_filename(value):
    filename = re.sub(r'[^A-Za-z0-9._-]+', '-', str(value or 'Resume')).strip('-')
    return filename or 'Resume'


def ordered_custom_sections(resume):
    return [
        section
        for section in resume.custom_sections.filter(is_visible=True).order_by(
            'display_order',
            'pk',
        )
    ]


def resume_sections(resume):
    sections = []

    if resume.professional_summary or resume.summary:
        sections.append({
            'title': 'Professional Summary',
            'items': [resume.professional_summary or resume.summary],
        })

    experience = list(resume.experience_records.all())
    if experience:
        sections.append({
            'title': 'Experience',
            'items': [
                {
                    'heading': ' · '.join(filter(None, (
                        item.job_title,
                        item.company,
                    ))),
                    'lines': (
                        item.responsibilities,
                        item.achievements,
                    ),
                }
                for item in experience
            ],
        })

    education = list(resume.education_records.all())
    if education:
        sections.append({
            'title': 'Education',
            'items': [
                {
                    'heading': ' · '.join(filter(None, (
                        item.degree,
                        item.specialization,
                        item.institution,
                    ))),
                    'lines': (item.description,),
                }
                for item in education
            ],
        })

    projects = list(resume.project_records.all())
    if projects:
        sections.append({
            'title': 'Projects',
            'items': [
                {
                    'heading': item.project_name,
                    'lines': (
                        ', '.join(item.technologies or []),
                        item.description,
                    ),
                }
                for item in projects
            ],
        })

    skills = list(resume.skill_records.all())
    if skills:
        sections.append({
            'title': 'Skills',
            'items': [
                {
                    'heading': '',
                    'lines': (
                        ' · '.join(filter(None, (
                            item.skill_name,
                            item.proficiency_level,
                        ))),
                    ),
                }
                for item in skills
            ],
        })

    certifications = list(resume.certification_records.all())
    if certifications:
        sections.append({
            'title': 'Certifications',
            'items': [
                {
                    'heading': ' · '.join(filter(None, (
                        item.certification_name,
                        item.issuing_organization,
                    ))),
                    'lines': ('',),
                }
                for item in certifications
            ],
        })

    for custom in ordered_custom_sections(resume):
        if isinstance(custom.content, list):
            lines = [str(value) if not isinstance(value, dict) else str(value) for value in custom.content]
        elif isinstance(custom.content, dict):
            lines = [f'{key}: {value}' for key, value in custom.content.items()]
        else:
            lines = [str(custom.content)]
        sections.append({
            'title': custom.title,
            'items': [{'heading': '', 'lines': tuple(lines)}],
        })
    return sections


def generate_resume_pdf(resume):
    buffer = io.BytesIO()
    styles = getSampleStyleSheet()
    template_styles = {
        'ats': ('Helvetica', colors.black),
        'minimal': ('Helvetica', colors.HexColor('#4A5568')),
        'executive': ('Times-Roman', colors.HexColor('#26324A')),
        'modern': ('Helvetica', colors.HexColor('#4355C7')),
        'professional': ('Helvetica', colors.HexColor('#26324A')),
    }
    font_name, heading_color = template_styles.get(
        resume.template,
        template_styles['professional'],
    )
    name_style = ParagraphStyle(
        'ResumeName',
        parent=styles['Title'],
        fontName=font_name,
        fontSize=20,
        textColor=heading_color,
        alignment=TA_LEFT,
        spaceAfter=6,
    )
    heading_style = ParagraphStyle(
        'ResumeHeading',
        parent=styles['Heading2'],
        fontName=font_name,
        fontSize=11,
        textColor=heading_color,
        spaceBefore=8,
        spaceAfter=4,
    )
    body_style = ParagraphStyle(
        'ResumeBody',
        parent=styles['BodyText'],
        fontName=font_name,
        fontSize=9,
        leading=12,
        spaceAfter=3,
    )

    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=0.55 * inch,
        leftMargin=0.55 * inch,
        topMargin=0.45 * inch,
        bottomMargin=0.45 * inch,
        title=_clean_filename(resume.title),
    )
    story = []
    story.append(Paragraph(resume.full_name or resume.title, name_style))
    title_line = ' · '.join(filter(None, (
        resume.professional_title or resume.target_job_title,
        resume.target_company,
    )))
    if title_line:
        story.append(Paragraph(title_line, body_style))
    contact = ' · '.join(filter(None, (
        resume.email,
        resume.phone,
        resume.location,
    )))
    if contact:
        story.append(Paragraph(contact, body_style))
    story.append(Spacer(1, 6))

    for section in resume_sections(resume):
        story.append(Paragraph(section['title'], heading_style))
        for item in section['items']:
            if isinstance(item, str):
                if item:
                    story.append(Paragraph(item, body_style))
                continue
            heading = item.get('heading')
            if heading:
                story.append(Paragraph(str(heading), body_style))
            for line in item.get('lines', ()) or ():
                if line:
                    story.append(Paragraph(str(line), body_style))

    document.build(story)
    buffer.seek(0)
    return buffer.getvalue()


def generate_resume_docx(resume):
    document = Document()
    section = document.sections[0]
    section.top_margin = Inches(0.55)
    section.bottom_margin = Inches(0.55)
    section.left_margin = Inches(0.65)
    section.right_margin = Inches(0.65)

    name = document.add_paragraph()
    name.alignment = WD_ALIGN_PARAGRAPH.LEFT
    name_run = name.add_run(resume.full_name or resume.title)
    name_run.bold = True
    name_run.font.size = Pt(20)

    title_line = ' · '.join(filter(None, (
        resume.professional_title or resume.target_job_title,
        resume.target_company,
    )))
    if title_line:
        document.add_paragraph(title_line)
    contact = ' · '.join(filter(None, (
        resume.email,
        resume.phone,
        resume.location,
    )))
    if contact:
        document.add_paragraph(contact)

    for section_data in resume_sections(resume):
        heading = document.add_heading(section_data['title'], level=2)
        heading.paragraph_format.space_before = Pt(8)
        for item in section_data['items']:
            if isinstance(item, str):
                if item:
                    document.add_paragraph(item)
                continue
            if item.get('heading'):
                paragraph = document.add_paragraph()
                run = paragraph.add_run(str(item['heading']))
                run.bold = True
            for line in item.get('lines', ()) or ():
                if line:
                    document.add_paragraph(str(line))

    buffer = io.BytesIO()
    document.save(buffer)
    buffer.seek(0)
    return buffer.getvalue()


def resume_export_filename(resume, extension):
    return f'{_clean_filename(resume.title)}.{extension}'
