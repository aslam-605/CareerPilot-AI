const sectionTitle = {
  education: 'Education',
  experience: 'Experience',
  projects: 'Projects',
  skills: 'Skills',
  certifications: 'Certifications',
}

function textValue(value) {
  if (Array.isArray(value)) return value.join(', ')
  if (value && typeof value === 'object') return JSON.stringify(value)
  return value || ''
}

function ResumeTemplatePreview({ resume, form }) {
  const template = form.template
  const displaySections = [
    {
      key: 'experience',
      title: sectionTitle.experience,
      items: resume.experience ?? [],
      visible: true,
      render: (item) => [
        item.job_title && `${item.job_title} · ${item.company}`,
        item.location,
        item.responsibilities,
        item.achievements,
      ].filter(Boolean),
    },
    {
      key: 'education',
      title: sectionTitle.education,
      items: resume.education ?? [],
      visible: true,
      render: (item) => [
        item.degree && `${item.degree}${item.specialization ? ` · ${item.specialization}` : ''}`,
        item.institution,
        item.description,
      ].filter(Boolean),
    },
    {
      key: 'projects',
      title: sectionTitle.projects,
      items: resume.projects ?? [],
      visible: true,
      render: (item) => [
        item.project_name,
        item.technologies?.join(', '),
        item.description,
      ].filter(Boolean),
    },
    {
      key: 'skills',
      title: sectionTitle.skills,
      items: resume.skills ?? [],
      visible: true,
      render: (item) => [
        item.skill_name &&
          `${item.skill_name}${item.proficiency_level ? ` · ${item.proficiency_level}` : ''}`,
      ].filter(Boolean),
    },
    {
      key: 'certifications',
      title: sectionTitle.certifications,
      items: resume.certifications ?? [],
      visible: true,
      render: (item) => [
        item.certification_name,
        item.issuing_organization,
      ].filter(Boolean),
    },
    ...(resume.custom_sections ?? []).map((section) => ({
      key: `custom-${section.id}`,
      title: section.title,
      items: [section],
      visible: section.is_visible !== false,
      render: (item) => [textValue(item.content)].filter(Boolean),
    })),
  ].filter((section) => section.visible)

  return (
    <article className={`resume-template-preview resume-template-preview--${template}`}>
      <header className="resume-template-preview__header">
        <h2>{form.full_name || 'Your name'}</h2>
        <p>{form.professional_title || form.target_job_title || 'Professional title'}</p>
        <div>
          {[form.email, form.phone, form.location].filter(Boolean).join(' · ') ||
            'Contact details'}
        </div>
      </header>

      {form.professional_summary && (
        <section>
          <h3>Professional Summary</h3>
          <p>{form.professional_summary}</p>
        </section>
      )}

      {displaySections.map((section) => {
        const items = section.items ?? []
        if (items.length === 0) return null
        return (
          <section key={section.key}>
            <h3>{section.title}</h3>
            {items.map((item, index) => (
              <div className="resume-template-preview__item" key={item.id ?? index}>
                {section.render(item).map((line, lineIndex) => (
                  <p key={lineIndex}>{line}</p>
                ))}
              </div>
            ))}
          </section>
        )
      })}
    </article>
  )
}

export default ResumeTemplatePreview
