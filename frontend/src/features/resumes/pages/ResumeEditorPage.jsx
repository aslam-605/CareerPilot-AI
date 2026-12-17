import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'

import '../resumeStudio.css'
import PageHeader from '../../../components/ui/PageHeader.jsx'
import AIResumeFieldAssistant from '../components/AIResumeFieldAssistant.jsx'
import AIResumeInsightsPanel from '../components/AIResumeInsightsPanel.jsx'
import ResumeSectionEditor from '../components/ResumeSectionEditor.jsx'
import ResumeTemplatePreview from '../components/ResumeTemplatePreview.jsx'
import ResumeVersionHistory from '../components/ResumeVersionHistory.jsx'
import { getAIProfileContext } from '../../personalization/services/aiMemory.js'
import {
  addCertification,
  addCustomSection,
  addEducation,
  addExperience,
  addProject,
  addSkill,
  deleteCertification,
  deleteCustomSection,
  deleteEducation,
  deleteExperience,
  deleteProject,
  deleteSkill,
  getResume,
  getResumeErrorMessage,
  importProfile,
  updateCertification,
  updateCustomSection,
  updateEducation,
  updateExperience,
  updateProject,
  updateResume,
  updateSkill,
  setPrimaryResume,
  downloadResumePdf,
  downloadResumeDocx,
} from '../../../services/resumes.js'

const personalFields = [
  { name: 'full_name', label: 'Full name', type: 'text' },
  { name: 'professional_title', label: 'Professional title', type: 'text' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'phone', label: 'Phone', type: 'tel' },
  { name: 'location', label: 'Location', type: 'text' },
  { name: 'linkedin_url', label: 'LinkedIn URL', type: 'url' },
  { name: 'github_url', label: 'GitHub URL', type: 'url' },
  { name: 'portfolio_url', label: 'Portfolio URL', type: 'url' },
]

const employmentTypes = [
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'contract', label: 'Contract' },
  { value: 'internship', label: 'Internship' },
  { value: 'freelance', label: 'Freelance' },
  { value: 'temporary', label: 'Temporary' },
  { value: 'other', label: 'Other' },
]

const skillCategories = [
  { value: 'programming_language', label: 'Programming language' },
  { value: 'framework', label: 'Framework' },
  { value: 'database', label: 'Database' },
  { value: 'cloud', label: 'Cloud' },
  { value: 'ai_ml', label: 'AI / ML' },
  { value: 'tool', label: 'Tool' },
  { value: 'soft_skill', label: 'Soft skill' },
  { value: 'other', label: 'Other' },
]

const proficiencyLevels = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'expert', label: 'Expert' },
]

const sectionDefinitions = [
  {
    key: 'education',
    title: 'Education',
    relation: 'education',
    add: addEducation,
    update: updateEducation,
    remove: deleteEducation,
    fields: [
      { name: 'institution', label: 'Institution', type: 'text' },
      { name: 'degree', label: 'Degree', type: 'text' },
      { name: 'specialization', label: 'Field of study', type: 'text' },
      { name: 'start_date', label: 'Start date', type: 'date' },
      { name: 'end_date', label: 'End date', type: 'date' },
      { name: 'currently_studying', label: 'Currently studying', type: 'checkbox' },
      { name: 'grade', label: 'CGPA / Percentage', type: 'text' },
      { name: 'description', label: 'Description', type: 'textarea', columnClass: 'col-12' },
    ],
  },
  {
    key: 'experience',
    title: 'Experience',
    relation: 'experience',
    add: addExperience,
    update: updateExperience,
    remove: deleteExperience,
    fields: [
      { name: 'company', label: 'Company', type: 'text' },
      { name: 'job_title', label: 'Job title', type: 'text' },
      { name: 'employment_type', label: 'Employment type', type: 'select', options: employmentTypes },
      { name: 'location', label: 'Location', type: 'text' },
      { name: 'start_date', label: 'Start date', type: 'date' },
      { name: 'end_date', label: 'End date', type: 'date' },
      { name: 'currently_working', label: 'Currently working here', type: 'checkbox' },
      { name: 'responsibilities', label: 'Responsibilities', type: 'textarea', columnClass: 'col-12' },
      { name: 'achievements', label: 'Achievements', type: 'textarea', columnClass: 'col-12' },
    ],
  },
  {
    key: 'projects',
    title: 'Projects',
    relation: 'projects',
    add: addProject,
    update: updateProject,
    remove: deleteProject,
    fields: [
      { name: 'project_name', label: 'Project name', type: 'text' },
      { name: 'technologies', label: 'Technologies (comma separated)', type: 'array' },
      { name: 'github_url', label: 'GitHub URL', type: 'url' },
      { name: 'live_url', label: 'Live project URL', type: 'url' },
      { name: 'start_date', label: 'Start date', type: 'date' },
      { name: 'end_date', label: 'End date', type: 'date' },
      { name: 'description', label: 'Description', type: 'textarea', columnClass: 'col-12' },
    ],
  },
  {
    key: 'skills',
    title: 'Skills',
    relation: 'skills',
    add: addSkill,
    update: updateSkill,
    remove: deleteSkill,
    fields: [
      { name: 'skill_name', label: 'Skill', type: 'text' },
      { name: 'category', label: 'Category', type: 'select', options: skillCategories },
      { name: 'proficiency_level', label: 'Proficiency', type: 'select', options: proficiencyLevels },
    ],
  },
  {
    key: 'certifications',
    title: 'Certifications',
    relation: 'certifications',
    add: addCertification,
    update: updateCertification,
    remove: deleteCertification,
    fields: [
      { name: 'certification_name', label: 'Certification name', type: 'text' },
      { name: 'issuing_organization', label: 'Issuing organization', type: 'text' },
      { name: 'issue_date', label: 'Issue date', type: 'date' },
      { name: 'credential_url', label: 'Credential URL', type: 'url' },
    ],
  },
  {
    key: 'custom_sections',
    title: 'Additional sections',
    relation: 'custom_sections',
    add: addCustomSection,
    update: updateCustomSection,
    remove: deleteCustomSection,
    fields: [
      { name: 'section_type', label: 'Section type (short identifier)', type: 'text', maxLength: 80 },
      { name: 'title', label: 'Section title', type: 'text', maxLength: 120 },
      { name: 'content', label: 'Content (JSON list or object)', type: 'json', columnClass: 'col-12' },
      { name: 'is_visible', label: 'Show this section', type: 'checkbox' },
      { name: 'display_order', label: 'Display order', type: 'number' },
    ],
  },
]

const emptyForm = {
  title: '',
  target_job_title: '',
  target_company: '',
  template: 'professional',
  status: 'draft',
  full_name: '',
  professional_title: '',
  email: '',
  phone: '',
  location: '',
  linkedin_url: '',
  github_url: '',
  portfolio_url: '',
  professional_summary: '',
}

function formFromResume(resume) {
  return Object.fromEntries(
    Object.keys(emptyForm).map((field) => [field, resume[field] ?? emptyForm[field]]),
  )
}

function hasResumeContent(resume, sectionCounts) {
  if (!resume) return false
  const fields = [
    'full_name',
    'professional_title',
    'email',
    'phone',
    'location',
    'linkedin_url',
    'github_url',
    'portfolio_url',
    'professional_summary',
  ]
  return (
    fields.some((field) => Boolean(resume[field]?.trim())) ||
    sectionDefinitions.some(
      (section) =>
        (sectionCounts[section.key] ?? (resume[section.relation] ?? []).length) > 0,
    )
  )
}

function ResumeEditorPage() {
  const { resumeId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [resume, setResume] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [savedForm, setSavedForm] = useState(JSON.stringify(emptyForm))
  const [dirtySections, setDirtySections] = useState({})
  const [sectionCounts, setSectionCounts] = useState({})
  const [assistantRevision, setAssistantRevision] = useState(0)
  const [loadedResumeId, setLoadedResumeId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState('')
  const [importing, setImporting] = useState(false)
  const [importMode, setImportMode] = useState('fill_empty')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [approvedContext, setApprovedContext] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const dirtyRef = useRef(false)

  const formDirty = useMemo(
    () => JSON.stringify(form) !== savedForm,
    [form, savedForm],
  )
  const hasUnsavedChanges = formDirty || Object.values(dirtySections).some(Boolean)
  const loading = loadedResumeId !== resumeId

  useEffect(() => {
    dirtyRef.current = hasUnsavedChanges
  }, [hasUnsavedChanges])

  useEffect(() => {
    let active = true
    getAIProfileContext()
      .then((context) => {
        if (active) setApprovedContext(context)
      })
      .catch(() => {
        if (active) setApprovedContext(null)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    getResume(resumeId)
      .then((loadedResume) => {
        if (!active) return
        const loadedForm = formFromResume(loadedResume)
        setResume(loadedResume)
        setForm(loadedForm)
        setSavedForm(JSON.stringify(loadedForm))
        setDirtySections({})
        setError('')
        setSectionCounts(
          Object.fromEntries(
            sectionDefinitions.map((section) => [
              section.key,
              (loadedResume[section.relation] ?? []).length,
            ]),
          ),
        )
      })
      .catch((loadError) => {
        if (!active) return
        setResume(null)
        setError(getResumeErrorMessage(loadError))
      })
      .finally(() => {
        if (active) setLoadedResumeId(resumeId)
      })
    return () => {
      active = false
    }
  }, [resumeId])

  useEffect(() => {
    function warnBeforeUnload(event) {
      if (!dirtyRef.current) return
      event.preventDefault()
      event.returnValue = ''
    }

    function guardInternalNavigation(event) {
      const link = event.target.closest?.('a[href]')
      if (!link || !dirtyRef.current || link.target || link.origin !== window.location.origin) {
        return
      }
      const destination = `${link.pathname}${link.search}${link.hash}`
      if (destination === `${location.pathname}${location.search}${location.hash}`) return
      if (!window.confirm('You have unsaved resume changes. Leave without saving?')) {
        event.preventDefault()
        event.stopPropagation()
      }
    }

    window.addEventListener('beforeunload', warnBeforeUnload)
    document.addEventListener('click', guardInternalNavigation, true)
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload)
      document.removeEventListener('click', guardInternalNavigation, true)
    }
  }, [location.hash, location.pathname, location.search])

  const handleSectionDirtyChange = useCallback((key, isDirty) => {
    setDirtySections((current) => {
      if (current[key] === isDirty) return current
      return { ...current, [key]: isDirty }
    })
  }, [])

  const handleSectionCountChange = useCallback((key, count) => {
    setSectionCounts((current) => ({ ...current, [key]: count }))
  }, [])

  async function saveForm() {
    if (saving || !formDirty) return true
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const saved = await updateResume(resumeId, form)
      const savedValues = formFromResume(saved)
      setResume((current) => ({
        ...current,
        ...saved,
        education: current?.education ?? saved.education,
        experience: current?.experience ?? saved.experience,
        projects: current?.projects ?? saved.projects,
        skills: current?.skills ?? saved.skills,
        certifications: current?.certifications ?? saved.certifications,
        custom_sections: current?.custom_sections ?? saved.custom_sections,
      }))
      setForm(savedValues)
      setSavedForm(JSON.stringify(savedValues))
      setNotice('Your resume changes were saved.')
      return true
    } catch (saveError) {
      setError(getResumeErrorMessage(saveError))
      return false
    } finally {
      setSaving(false)
    }
  }

  function handleSave(event) {
    event.preventDefault()
    saveForm()
  }

  async function handleSetPrimary() {
    if (saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const saved = await setPrimaryResume(resumeId)
      setResume((current) => ({ ...current, ...saved }))
      setNotice('This resume is now your primary resume.')
    } catch (primaryError) {
      setError(getResumeErrorMessage(primaryError))
    } finally {
      setSaving(false)
    }
  }

  async function handleDownload(format) {
    if (hasUnsavedChanges) {
      if (!window.confirm('You have unsaved changes. Save the resume before exporting?')) {
        return
      }
      const saved = await saveForm()
      if (!saved) return
    }
    setExporting(format)
    setError('')
    setNotice('')
    try {
      const filename = format === 'pdf'
        ? await downloadResumePdf(resumeId, resume.title)
        : await downloadResumeDocx(resumeId, resume.title)
      setNotice(`Downloaded ${filename}.`)
    } catch (exportError) {
      setError(getResumeErrorMessage(exportError))
    } finally {
      setExporting('')
    }
  }

  async function handleImport(event) {
    event.preventDefault()
    if (importing || hasUnsavedChanges) return
    if (importMode === 'replace') {
      if (!confirmReplace) {
        setError('Confirm that you want to replace the current resume content.')
        return
      }
      if (!window.confirm('Replace existing resume content with your saved profile information?')) {
        return
      }
    }
    setImporting(true)
    setError('')
    setNotice('')
    try {
      const result = await importProfile(resumeId, {
        mode: importMode,
        ...(importMode === 'replace' ? { confirm_replace: true } : {}),
      })
      const importedResume = await getResume(resumeId)
      const importedForm = formFromResume(importedResume)
      setResume(importedResume)
      setForm(importedForm)
      setSavedForm(JSON.stringify(importedForm))
      setDirtySections({})
      setSectionCounts(
        Object.fromEntries(
          sectionDefinitions.map((section) => [
            section.key,
            (importedResume[section.relation] ?? []).length,
          ]),
        ),
      )
      const total = Object.values(result.imported ?? {}).reduce(
        (sum, count) => sum + count,
        0,
      )
      setNotice(`Profile information imported. ${total} profile records copied.`)
      setConfirmReplace(false)
    } catch (importError) {
      setError(getResumeErrorMessage(importError))
    } finally {
      setImporting(false)
    }
  }

  async function applyReviewedFinding(finding, editedText) {
    try {
      if (finding.section === 'professional_summary') {
        await updateResume(resumeId, { professional_summary: editedText })
      } else if (finding.section === 'experience') {
        await updateExperience(resumeId, finding.record_id, {
          [finding.field_name]: editedText,
        })
      } else if (finding.section === 'projects') {
        await updateProject(resumeId, finding.record_id, {
          description: editedText,
        })
      } else {
        throw new Error('This AI review item cannot be applied to an editable resume field.')
      }

      const refreshedResume = await getResume(resumeId)
      const refreshedForm = formFromResume(refreshedResume)
      setResume(refreshedResume)
      setForm(refreshedForm)
      setSavedForm(JSON.stringify(refreshedForm))
      setDirtySections({})
      setSectionCounts(
        Object.fromEntries(
          sectionDefinitions.map((section) => [
            section.key,
            (refreshedResume[section.relation] ?? []).length,
          ]),
        ),
      )
      setAssistantRevision((current) => current + 1)
      setNotice('The reviewed change was saved to your resume.')
      setError('')
    } catch (saveError) {
      const error = new Error(getResumeErrorMessage(saveError))
      error.code = 'USER_VISIBLE'
      throw error
    }
  }

  async function refreshAfterRestore(restored) {
    const restoredResume = restored?.resume ?? await getResume(resumeId)
    const restoredForm = formFromResume(restoredResume)
    setResume(restoredResume)
    setForm(restoredForm)
    setSavedForm(JSON.stringify(restoredForm))
    setDirtySections({})
    setSectionCounts(
      Object.fromEntries(
        sectionDefinitions.map((section) => [
          section.key,
          (restoredResume[section.relation] ?? []).length,
        ]),
      ),
    )
  }

  function navigateBack() {
    if (
      hasUnsavedChanges &&
      !window.confirm('You have unsaved resume changes. Leave without saving?')
    ) {
      return
    }
    navigate('/resume-studio')
  }

  if (loading) {
    return (
      <div className="workspace-panel resume-loading" role="status">
        <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />
        Loading your resume…
      </div>
    )
  }

  if (!resume) {
    return (
      <section className="workspace-panel resume-not-found">
        <i className="bi bi-file-earmark-x" aria-hidden="true" />
        <h2>Resume unavailable</h2>
        <p>{error || 'This resume could not be found or is no longer available.'}</p>
        <Link className="btn btn-primary" to="/resume-studio">Back to My Resumes</Link>
      </section>
    )
  }

  const existingResumeContent = hasResumeContent(resume, sectionCounts)
  const completenessItems = [
    { label: 'Contact information', complete: Boolean(form.full_name && (form.email || form.phone)) },
    { label: 'Professional summary', complete: Boolean(form.professional_summary?.trim()) },
    { label: 'Education', complete: (resume.education ?? []).length > 0 },
    { label: 'Skills', complete: (resume.skills ?? []).length > 0 },
    { label: 'Projects', complete: (resume.projects ?? []).length > 0 },
    { label: 'Experience', complete: (resume.experience ?? []).length > 0 },
    { label: 'Certifications', complete: (resume.certifications ?? []).length > 0 },
  ]
  const completenessPercentage = Math.round(
    (completenessItems.filter((item) => item.complete).length /
      completenessItems.length) * 100,
  )

  return (
    <>
      <PageHeader
        eyebrow="Resume Studio"
        title={resume.title}
        description="Edit resume-specific content. Changes here do not modify your profile."
        action={
          <button className="btn btn-outline-secondary" onClick={navigateBack} type="button">
            <i className="bi bi-arrow-left me-2" aria-hidden="true" />
            My Resumes
          </button>
        }
      />

      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      <div className="resume-editor-toolbar">
        <div className="resume-editor-toolbar__status" aria-live="polite">
          {saving ? (
            <><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Saving…</>
          ) : hasUnsavedChanges ? (
            <><i className="bi bi-circle-fill text-warning me-2" aria-hidden="true" />Unsaved changes</>
          ) : (
            <><i className="bi bi-check-circle-fill text-success me-2" aria-hidden="true" />Saved on server</>
          )}
        </div>
        <form className="resume-editor-toolbar__controls" onSubmit={handleSave}>
          <label className="visually-hidden" htmlFor="resume-editor-title">Resume title</label>
          <input
            className="form-control form-control-sm"
            id="resume-editor-title"
            maxLength={160}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
            value={form.title}
          />
          <label className="visually-hidden" htmlFor="resume-editor-template">Template</label>
          <select
            className="form-select form-select-sm"
            id="resume-editor-template"
            onChange={(event) => setForm((current) => ({ ...current, template: event.target.value }))}
            value={form.template}
          >
            <option value="professional">Professional</option>
            <option value="modern">Modern</option>
            <option value="minimal">Minimal</option>
            <option value="ats">ATS Friendly</option>
            <option value="executive">Professional Executive</option>
          </select>
          <label className="visually-hidden" htmlFor="resume-editor-target-role">Target job title</label>
          <input
            className="form-control form-control-sm"
            id="resume-editor-target-role"
            maxLength={240}
            onChange={(event) =>
              setForm((current) => ({ ...current, target_job_title: event.target.value }))
            }
            placeholder="Target job title"
            value={form.target_job_title}
          />
          <label className="visually-hidden" htmlFor="resume-editor-target-company">Target company</label>
          <input
            className="form-control form-control-sm"
            id="resume-editor-target-company"
            maxLength={240}
            onChange={(event) =>
              setForm((current) => ({ ...current, target_company: event.target.value }))
            }
            placeholder="Target company"
            value={form.target_company}
          />
          <label className="visually-hidden" htmlFor="resume-editor-status">Resume status</label>
          <select
            className="form-select form-select-sm"
            id="resume-editor-status"
            onChange={(event) =>
              setForm((current) => ({ ...current, status: event.target.value }))
            }
            value={form.status}
          >
            <option value="draft">Draft</option>
            <option value="completed">Completed</option>
          </select>
          <button
            className="btn btn-outline-primary btn-sm"
            disabled={saving || hasUnsavedChanges || resume.is_primary}
            onClick={handleSetPrimary}
            type="button"
          >
            <i className="bi bi-star me-1" aria-hidden="true" />
            {resume.is_primary ? 'Primary resume' : 'Set primary'}
          </button>
          <button
            className="btn btn-outline-secondary btn-sm"
            disabled={saving || exporting !== ''}
            onClick={() => handleDownload('pdf')}
            type="button"
          >
            {exporting === 'pdf' ? 'Preparing PDF…' : 'Download PDF'}
          </button>
          <button
            className="btn btn-outline-secondary btn-sm"
            disabled={saving || exporting !== ''}
            onClick={() => handleDownload('docx')}
            type="button"
          >
            {exporting === 'docx' ? 'Preparing DOCX…' : 'Download DOCX'}
          </button>
          <button className="btn btn-primary btn-sm" disabled={saving || !formDirty} type="submit">
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      </div>

      <div className="resume-editor-layout">
        <div className="resume-editor-main">
          <form
            className="resume-editor-panel"
            id="personal-information"
            onSubmit={handleSave}
          >
            <div className="resume-editor-panel__heading">
              <div>
                <h3>Personal information</h3>
                <p>These are editable copies for this resume only.</p>
              </div>
            </div>
            <div className="row g-3">
              {personalFields.map((field) => (
                <div className="col-12 col-md-6" key={field.name}>
                  <label className="form-label" htmlFor={`resume-${field.name}`}>{field.label}</label>
                  <input
                    className="form-control"
                    id={`resume-${field.name}`}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, [field.name]: event.target.value }))
                    }
                    type={field.type}
                    value={form[field.name]}
                  />
                </div>
              ))}
            </div>
            <div className="resume-record-card__actions">
              <button className="btn btn-primary btn-sm" disabled={saving || !formDirty} type="submit">
                Save personal information
              </button>
            </div>
          </form>

          <section className="resume-editor-panel" id="professional-summary">
            <div className="resume-editor-panel__heading">
              <div>
                <h3>Professional summary</h3>
                <p>Write a concise introduction using information you can verify.</p>
              </div>
            </div>
            <label className="visually-hidden" htmlFor="resume-summary">Professional summary</label>
            <textarea
              className="form-control"
              id="resume-summary"
              maxLength={3000}
              onChange={(event) =>
                setForm((current) => ({ ...current, professional_summary: event.target.value }))
              }
              rows={5}
              value={form.professional_summary}
            />
            <AIResumeFieldAssistant
              disabled={saving}
              mode="generate-summary"
              onApply={(value) =>
                setForm((current) => ({ ...current, professional_summary: value }))
              }
              resumeId={resumeId}
              sourceText={form.professional_summary}
              target={{
                section: 'professional_summary',
                field_name: 'professional_summary',
                record_id: null,
              }}
            />
            <AIResumeFieldAssistant
              disabled={saving}
              mode="improve-summary"
              onApply={(value) =>
                setForm((current) => ({ ...current, professional_summary: value }))
              }
              resumeId={resumeId}
              sourceText={form.professional_summary}
              target={{
                section: 'professional_summary',
                field_name: 'professional_summary',
                record_id: null,
              }}
            />
            <div className="resume-summary-footer">
              <small>{form.professional_summary.length}/3000 characters</small>
              <div className="d-flex gap-2">
                <button
                  className="btn btn-outline-secondary btn-sm"
                  disabled={!form.professional_summary}
                  onClick={() => setForm((current) => ({ ...current, professional_summary: '' }))}
                  type="button"
                >
                  Clear
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  disabled={saving || !formDirty}
                  onClick={saveForm}
                  type="button"
                >
                  {saving ? 'Saving…' : 'Save summary'}
                </button>
              </div>
            </div>
          </section>

          {sectionDefinitions.map((section) => (
            <ResumeSectionEditor
              description={section.key === 'custom_sections'
                ? 'Add achievements, publications, volunteer work, languages, or other sections.'
                : ''}
              fields={section.fields}
              initialItems={resume[section.relation] ?? []}
              key={`${section.key}-${resume.id}-${resume.profile_imported_at ?? 'not-imported'}-${assistantRevision}`}
              onCreate={(data) => section.add(resumeId, data)}
              onDelete={(id) => section.remove(resumeId, id)}
              onDirtyChange={handleSectionDirtyChange}
              onCountChange={handleSectionCountChange}
              onError={(operationError) => setError(getResumeErrorMessage(operationError))}
              onUpdate={(id, data) => section.update(resumeId, id, data)}
              resumeId={resumeId}
              sectionKey={section.key}
              title={section.title}
            />
          ))}

          <AIResumeInsightsPanel
            disabled={hasUnsavedChanges || saving || importing}
            onApplyFinding={applyReviewedFinding}
            resumeId={resumeId}
          />

          <section className="resume-editor-panel" aria-labelledby="profile-import-title">
            <div className="resume-editor-panel__heading">
              <div>
                <h3 id="profile-import-title">Import from profile</h3>
                <p>
                  Copies saved profile information into this resume. The copies remain editable
                  and do not stay linked to profile records.
                </p>
              </div>
            </div>
            <p className="resume-import-help">
              Available information: contact details, education, experience, projects, skills,
              and certifications.
            </p>
            {approvedContext && (
              <div className="resume-import-review" aria-label="Approved profile import preview">
                <strong>Approved profile preview</strong>
                <span>
                  {approvedContext.sections?.professional_summary?.headline ||
                    approvedContext.sections?.personal_information?.full_name ||
                    'Profile name not set'}
                </span>
                <small>
                  {Object.values(approvedContext.sections ?? {}).reduce(
                    (count, value) => count + (
                      Array.isArray(value)
                        ? value.length
                        : value && typeof value === 'object'
                          ? Object.keys(value).length
                          : 0
                    ),
                    0,
                  )}{' '}
                  approved profile values detected
                </small>
              </div>
            )}
            <form className="resume-import-controls" onSubmit={handleImport}>
              <label className="visually-hidden" htmlFor="resume-import-mode">Import mode</label>
              <select
                className="form-select"
                id="resume-import-mode"
                onChange={(event) => {
                  setImportMode(event.target.value)
                  setConfirmReplace(false)
                }}
                value={importMode}
              >
                <option value="fill_empty">Fill empty fields and append missing records</option>
                <option value="replace">Replace existing content with profile data</option>
              </select>
              {importMode === 'replace' && (
                <>
                  <p className="resume-import-help">
                    {existingResumeContent
                      ? 'This resume contains saved content. Replace will overwrite it with profile data.'
                      : 'This resume is currently empty. Profile values will populate it.'}
                  </p>
                  {existingResumeContent && (
                    <div className="form-check">
                      <input
                        checked={confirmReplace}
                        className="form-check-input"
                        id="confirm-resume-replace"
                        onChange={(event) => setConfirmReplace(event.target.checked)}
                        type="checkbox"
                      />
                      <label className="form-check-label" htmlFor="confirm-resume-replace">
                        I understand existing resume content will be replaced.
                      </label>
                    </div>
                  )}
                </>
              )}
              <button
                className="btn btn-outline-primary"
                disabled={
                  importing ||
                  hasUnsavedChanges ||
                  (importMode === 'replace' && existingResumeContent && !confirmReplace)
                }
                type="submit"
              >
                {importing ? 'Importing…' : 'Import profile'}
              </button>
            </form>
            {hasUnsavedChanges && (
              <small className="text-muted">Save or discard your unsaved edits before importing profile data.</small>
            )}
          </section>

          <ResumeVersionHistory
            disabled={hasUnsavedChanges}
            onError={setError}
            onNotice={setNotice}
            onRestored={refreshAfterRestore}
            resumeId={resumeId}
          />
        </div>

        <aside className="resume-editor-preview" aria-label="Resume content overview">
          <div className="resume-preview-toolbar">
            <div>
              <strong>Live preview</strong>
              <small>{completenessPercentage}% resume checklist complete</small>
            </div>
            <span className="resume-template-badge">{form.template}</span>
          </div>
          <div
            aria-label={`${completenessPercentage}% resume completeness`}
            aria-valuemax="100"
            aria-valuemin="0"
            aria-valuenow={completenessPercentage}
            className="progress resume-preview-progress"
            role="progressbar"
          >
            <div
              className="progress-bar"
              style={{ width: `${completenessPercentage}%` }}
            />
          </div>
          <ResumeTemplatePreview resume={resume} form={form} />
          <div className="resume-completeness-checklist">
            {completenessItems.map((item) => (
              <div className={item.complete ? 'is-complete' : ''} key={item.label}>
                <i
                  className={`bi ${item.complete ? 'bi-check-circle-fill' : 'bi-circle'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
                <small>{item.complete ? 'Added' : 'Suggestion'}</small>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </>
  )
}

export default ResumeEditorPage
