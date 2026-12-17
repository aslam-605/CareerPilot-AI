import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'

import PageHeader from '../components/ui/PageHeader.jsx'
import { useAuth } from '../context/useAuth.js'
import { onboardingStepSchemas } from '../features/onboarding/onboardingSchemas.js'
import {
  createProfileRecord,
  deleteProfileRecord,
  getOnboardingProgress,
  loadOnboardingData,
  updateGoals,
  updatePreferences,
  updateProfile,
  updateProfileRecord,
} from '../services/onboarding.js'

const steps = [
  {
    key: 'personal_information',
    title: 'Personal information',
    description: 'Start with the details you want to share in your profile.',
    icon: 'bi-person-vcard',
  },
  {
    key: 'headline_and_summary',
    title: 'Headline and summary',
    description: 'Describe your professional focus in your own words.',
    icon: 'bi-card-text',
  },
  {
    key: 'education',
    title: 'Education',
    description: 'Add education records you want included in your profile.',
    icon: 'bi-mortarboard',
  },
  {
    key: 'skills',
    title: 'Skills',
    description: 'Choose skills you actually have and describe your proficiency.',
    icon: 'bi-stars',
  },
  {
    key: 'projects',
    title: 'Projects',
    description: 'Showcase projects you have worked on.',
    icon: 'bi-kanban',
  },
  {
    key: 'experience',
    title: 'Work experience / internship',
    description: 'Add relevant roles, or choose the fresher option.',
    icon: 'bi-briefcase',
  },
  {
    key: 'certifications',
    title: 'Certifications',
    description: 'Add certifications you have earned, or choose the alternative.',
    icon: 'bi-patch-check',
  },
  {
    key: 'preferences_and_goals',
    title: 'Career preferences and goals',
    description: 'Share the roles and direction you are considering.',
    icon: 'bi-compass',
  },
]

const initialFormValues = {
  full_name: '',
  phone_number: '',
  date_of_birth: '',
  current_location: '',
  headline: '',
  professional_summary: '',
  linkedin_url: '',
  github_url: '',
  portfolio_url: '',
  education: [],
  skills: [],
  projects: [],
  experience: [],
  is_fresher: false,
  certifications: [],
  no_certifications_yet: false,
  preferred_job_roles_text: '',
  preferred_locations_text: '',
  preferred_work_mode: '',
  preferred_employment_type: '',
  expected_salary_min: '',
  expected_salary_max: '',
  short_term_goal: '',
  long_term_goal: '',
  target_role: '',
  target_industry: '',
  target_completion_date: '',
}

const recordRequiredFields = {
  education: ['institution', 'degree', 'field_of_study', 'start_date'],
  skills: ['name', 'category', 'proficiency_level'],
  projects: ['title', 'description'],
  experience: [
    'company_name',
    'job_title',
    'employment_type',
    'start_date',
    'description',
  ],
  certifications: ['name', 'issuing_organization', 'issue_date'],
}

const collectionAtStep = {
  2: 'education',
  3: 'skills',
  4: 'projects',
  5: 'experience',
  6: 'certifications',
}

const employmentTypes = [
  ['full_time', 'Full-time'],
  ['part_time', 'Part-time'],
  ['contract', 'Contract'],
  ['internship', 'Internship'],
  ['freelance', 'Freelance'],
  ['temporary', 'Temporary'],
  ['other', 'Other'],
]

const skillCategories = [
  ['programming_language', 'Programming language'],
  ['framework', 'Framework'],
  ['database', 'Database'],
  ['cloud', 'Cloud'],
  ['ai_ml', 'AI / ML'],
  ['tool', 'Tool'],
  ['soft_skill', 'Soft skill'],
  ['other', 'Other'],
]

const proficiencyLevels = [
  ['beginner', 'Beginner'],
  ['intermediate', 'Intermediate'],
  ['advanced', 'Advanced'],
  ['expert', 'Expert'],
]

const workModes = [
  ['', 'Choose a work mode'],
  ['onsite', 'On-site'],
  ['hybrid', 'Hybrid'],
  ['remote', 'Remote'],
  ['flexible', 'Flexible'],
]

const employmentPreferences = [
  ['', 'Choose an employment type'],
  ...employmentTypes,
]

function splitLines(value) {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function toFormValues(data) {
  const { profile, preferences, goals } = data
  return {
    ...initialFormValues,
    full_name: profile.full_name ?? '',
    phone_number: profile.phone_number ?? '',
    date_of_birth: profile.date_of_birth ?? '',
    current_location: profile.current_location ?? '',
    headline: profile.headline ?? '',
    professional_summary: profile.professional_summary ?? '',
    linkedin_url: profile.linkedin_url ?? '',
    github_url: profile.github_url ?? '',
    portfolio_url: profile.portfolio_url ?? '',
    education: data.education.map((record) => ({
      ...record,
      serverId: record.id,
      end_date: record.end_date ?? '',
      grade: record.grade ?? '',
      description: record.description ?? '',
    })),
    skills: data.skills.map((record) => ({
      ...record,
      serverId: record.id,
      years_of_experience:
        record.years_of_experience == null
          ? ''
          : Number(record.years_of_experience),
    })),
    projects: data.projects.map((record) => ({
      ...record,
      serverId: record.id,
      project_url: record.project_url ?? '',
      github_url: record.github_url ?? '',
      start_date: record.start_date ?? '',
      end_date: record.end_date ?? '',
      technologies_text: (record.technologies_used ?? []).join('\n'),
    })),
    experience: data.experience.map((record) => ({
      ...record,
      serverId: record.id,
      location: record.location ?? '',
      end_date: record.end_date ?? '',
      technologies_text: (record.technologies_used ?? []).join('\n'),
    })),
    is_fresher: Boolean(profile.is_fresher),
    certifications: data.certifications.map((record) => ({
      ...record,
      serverId: record.id,
      expiry_date: record.expiry_date ?? '',
      credential_url: record.credential_url ?? '',
    })),
    no_certifications_yet: Boolean(profile.no_certifications_yet),
    preferred_job_roles_text: (preferences.preferred_job_roles ?? []).join('\n'),
    preferred_locations_text: (
      preferences.preferred_locations ?? []
    ).join('\n'),
    preferred_work_mode: preferences.preferred_work_mode ?? '',
    preferred_employment_type: preferences.preferred_employment_type ?? '',
    expected_salary_min:
      preferences.expected_salary_min == null
        ? ''
        : Number(preferences.expected_salary_min),
    expected_salary_max:
      preferences.expected_salary_max == null
        ? ''
        : Number(preferences.expected_salary_max),
    short_term_goal: goals.short_term_goal ?? '',
    long_term_goal: goals.long_term_goal ?? '',
    target_role: goals.target_role ?? '',
    target_industry: goals.target_industry ?? '',
    target_completion_date: goals.target_completion_date ?? '',
  }
}

function getErrorMessage(error) {
  const payload = error?.response?.data
  const details = payload?.error?.details

  function firstMessage(value) {
    if (typeof value === 'string') {
      return value
    }
    if (Array.isArray(value)) {
      return value.map(firstMessage).find(Boolean)
    }
    if (value && typeof value === 'object') {
      return Object.values(value).map(firstMessage).find(Boolean)
    }
    return null
  }

  return (
    firstMessage(details) ??
    payload?.message ??
    (error?.isAxiosError && !error.response
      ? 'Unable to reach CareerPilot AI. Check your connection and try again.'
      : error?.message) ??
    'We could not save your profile. Please try again.'
  )
}

function errorAt(errors, name) {
  return name.split('.').reduce((value, part) => value?.[part], errors)?.message
}

function Field({
  name,
  label,
  register,
  errors,
  type = 'text',
  optional = false,
  hint,
  rows,
  inputMode,
  setValueAs,
  max,
  step,
}) {
  const message = errorAt(errors, name)
  const id = `onboarding-${name.replaceAll('.', '-')}`
  const commonProps = {
    ...register(name, setValueAs ? { setValueAs } : undefined),
    'aria-invalid': Boolean(message),
    'aria-describedby': message ? `${id}-error` : undefined,
    className: `form-control onboarding-input${message ? ' is-invalid' : ''}`,
    id,
    max,
    step,
    inputMode,
    placeholder: optional ? 'Optional' : undefined,
  }

  return (
    <div className="onboarding-field">
      <label className="form-label" htmlFor={id}>
        {label}
        {optional ? (
          <span className="onboarding-optional">Optional</span>
        ) : (
          <span className="visually-hidden"> (required)</span>
        )}
      </label>
      {rows ? (
        <textarea {...commonProps} rows={rows} />
      ) : (
        <input {...commonProps} type={type} />
      )}
      {hint && <div className="form-text">{hint}</div>}
      {message && (
        <div className="invalid-feedback d-block" id={`${id}-error`}>
          {message}
        </div>
      )}
    </div>
  )
}

function SelectField({ name, label, register, errors, options, optional = false }) {
  const message = errorAt(errors, name)
  const id = `onboarding-${name.replaceAll('.', '-')}`
  const hasEmptyOption = options.some(([value]) => value === '')
  return (
    <div className="onboarding-field">
      <label className="form-label" htmlFor={id}>
        {label}
        {optional ? (
          <span className="onboarding-optional">Optional</span>
        ) : (
          <span className="visually-hidden"> (required)</span>
        )}
      </label>
      <select
        {...register(name)}
        aria-invalid={Boolean(message)}
        aria-describedby={message ? `${id}-error` : undefined}
        className={`form-select onboarding-input${message ? ' is-invalid' : ''}`}
        id={id}
      >
        {!optional && !hasEmptyOption && (
          <option value="">Choose {label.toLowerCase()}</option>
        )}
        {options.map(([value, title]) => (
          <option key={value || 'empty'} value={value}>
            {title}
          </option>
        ))}
      </select>
      {message && (
        <div className="invalid-feedback d-block" id={`${id}-error`}>
          {message}
        </div>
      )}
    </div>
  )
}

function CheckboxField({ name, label, register, errors, help }) {
  const message = errorAt(errors, name)
  const id = `onboarding-${name}`
  return (
    <div className="onboarding-choice">
      <div className="form-check">
        <input
          {...register(name)}
          aria-describedby={message ? `${id}-error` : undefined}
          className="form-check-input"
          id={id}
          type="checkbox"
        />
        <label className="form-check-label" htmlFor={id}>
          {label}
        </label>
      </div>
      <p>{help}</p>
      {message && (
        <div className="invalid-feedback d-block" id={`${id}-error`}>
          {message}
        </div>
      )}
    </div>
  )
}

function RecordHeader({ title, index, onRemove }) {
  return (
    <div className="onboarding-record__header">
      <h3>{title} {index + 1}</h3>
      <button
        aria-label={`Remove ${title.toLowerCase()} ${index + 1}`}
        className="btn btn-sm btn-outline-secondary"
        onClick={onRemove}
        type="button"
      >
        <i className="bi bi-trash3 me-1" aria-hidden="true" />
        Remove
      </button>
    </div>
  )
}

function EmptyRecords({ noun }) {
  return (
    <div className="onboarding-empty-records">
      <i className="bi bi-inbox" aria-hidden="true" />
      <p>No {noun} added. You can continue and add these later.</p>
    </div>
  )
}

function EducationFields({ fields, register, errors, append, remove }) {
  return (
    <div className="onboarding-record-list">
      {fields.length === 0 && <EmptyRecords noun="education records" />}
      {fields.map((field, index) => (
        <article className="onboarding-record" key={field.fieldKey}>
          <RecordHeader
            index={index}
            onRemove={() => remove(index)}
            title="Education"
          />
          <div className="row g-3">
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Institution"
                name={`education.${index}.institution`}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Degree"
                name={`education.${index}.degree`}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Field of study"
                name={`education.${index}.field_of_study`}
                register={register}
              />
            </div>
            <div className="col-md-3">
              <Field
                errors={errors}
                label="Start date"
                name={`education.${index}.start_date`}
                register={register}
                type="date"
              />
            </div>
            <div className="col-md-3">
              <Field
                errors={errors}
                label="End date"
                name={`education.${index}.end_date`}
                optional
                register={register}
                type="date"
              />
            </div>
            <div className="col-12">
              <CheckboxField
                errors={errors}
                help="Leave the end date empty while you are studying."
                label="I am currently studying here"
                name={`education.${index}.currently_studying`}
                register={register}
              />
            </div>
            <div className="col-md-4">
              <Field
                errors={errors}
                label="Grade"
                name={`education.${index}.grade`}
                optional
                register={register}
              />
            </div>
            <div className="col-md-8">
              <Field
                errors={errors}
                label="Additional details"
                name={`education.${index}.description`}
                optional
                register={register}
              />
            </div>
          </div>
        </article>
      ))}
      <button
        className="btn btn-outline-primary onboarding-add-button"
        onClick={() =>
          append({
            institution: '',
            degree: '',
            field_of_study: '',
            start_date: '',
            end_date: '',
            currently_studying: false,
            grade: '',
            description: '',
          })
        }
        type="button"
      >
        <i className="bi bi-plus-lg me-2" aria-hidden="true" />
        Add education
      </button>
    </div>
  )
}

function SkillFields({ fields, register, errors, append, remove }) {
  return (
    <div className="onboarding-record-list">
      {fields.length === 0 && <EmptyRecords noun="skills" />}
      {fields.map((field, index) => (
        <article className="onboarding-record" key={field.fieldKey}>
          <RecordHeader
            index={index}
            onRemove={() => remove(index)}
            title="Skill"
          />
          <div className="row g-3">
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Skill name"
                name={`skills.${index}.name`}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <SelectField
                errors={errors}
                label="Category"
                name={`skills.${index}.category`}
                options={skillCategories}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <SelectField
                errors={errors}
                label="Proficiency"
                name={`skills.${index}.proficiency_level`}
                options={proficiencyLevels}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                inputMode="decimal"
                label="Years of experience"
                name={`skills.${index}.years_of_experience`}
                optional
                register={register}
                setValueAs={(value) => (value === '' ? '' : Number(value))}
                step="0.1"
                type="number"
              />
            </div>
          </div>
        </article>
      ))}
      <button
        className="btn btn-outline-primary onboarding-add-button"
        onClick={() =>
          append({
            name: '',
            category: '',
            proficiency_level: '',
            years_of_experience: '',
          })
        }
        type="button"
      >
        <i className="bi bi-plus-lg me-2" aria-hidden="true" />
        Add skill
      </button>
    </div>
  )
}

function ProjectFields({ fields, register, errors, append, remove }) {
  return (
    <div className="onboarding-record-list">
      {fields.length === 0 && <EmptyRecords noun="projects" />}
      {fields.map((field, index) => (
        <article className="onboarding-record" key={field.fieldKey}>
          <RecordHeader
            index={index}
            onRemove={() => remove(index)}
            title="Project"
          />
          <div className="row g-3">
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Project title"
                name={`projects.${index}.title`}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Technologies used"
                name={`projects.${index}.technologies_text`}
                optional
                register={register}
                hint="Enter one technology per line."
                rows={2}
              />
            </div>
            <div className="col-12">
              <Field
                errors={errors}
                label="Description"
                name={`projects.${index}.description`}
                register={register}
                rows={3}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Project URL"
                name={`projects.${index}.project_url`}
                optional
                register={register}
                type="url"
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="GitHub URL"
                name={`projects.${index}.github_url`}
                optional
                register={register}
                type="url"
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Start date"
                name={`projects.${index}.start_date`}
                optional
                register={register}
                type="date"
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="End date"
                name={`projects.${index}.end_date`}
                optional
                register={register}
                type="date"
              />
            </div>
          </div>
        </article>
      ))}
      <button
        className="btn btn-outline-primary onboarding-add-button"
        onClick={() =>
          append({
            title: '',
            description: '',
            technologies_text: '',
            project_url: '',
            github_url: '',
            start_date: '',
            end_date: '',
          })
        }
        type="button"
      >
        <i className="bi bi-plus-lg me-2" aria-hidden="true" />
        Add project
      </button>
    </div>
  )
}

function ExperienceFields({
  fields,
  register,
  errors,
  append,
  remove,
  isFresher,
}) {
  return (
    <div className="onboarding-record-list">
      <CheckboxField
        errors={errors}
        help="Choose this if you have no work experience or internship to add. It is an alternative, not a required step."
        label="I am a fresher / I do not have work experience yet"
        name="is_fresher"
        register={register}
      />
      {fields.length === 0 && <EmptyRecords noun="experience records" />}
      {fields.map((field, index) => (
        <article className="onboarding-record" key={field.fieldKey}>
          <RecordHeader
            index={index}
            onRemove={() => remove(index)}
            title="Experience"
          />
          <div className="row g-3">
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Company"
                name={`experience.${index}.company_name`}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Job title"
                name={`experience.${index}.job_title`}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <SelectField
                errors={errors}
                label="Employment type"
                name={`experience.${index}.employment_type`}
                options={employmentTypes}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Location"
                name={`experience.${index}.location`}
                optional
                register={register}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Start date"
                name={`experience.${index}.start_date`}
                register={register}
                type="date"
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="End date"
                name={`experience.${index}.end_date`}
                optional
                register={register}
                type="date"
              />
            </div>
            <div className="col-12">
              <CheckboxField
                errors={errors}
                help="Leave the end date empty while you still work here."
                label="I currently work here"
                name={`experience.${index}.currently_working`}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Technologies used"
                name={`experience.${index}.technologies_text`}
                optional
                register={register}
                hint="Enter one technology per line."
                rows={2}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Description"
                name={`experience.${index}.description`}
                register={register}
                rows={3}
              />
            </div>
          </div>
        </article>
      ))}
      <button
        className="btn btn-outline-primary onboarding-add-button"
        disabled={isFresher}
        onClick={() =>
          append({
            company_name: '',
            job_title: '',
            employment_type: '',
            location: '',
            start_date: '',
            end_date: '',
            currently_working: false,
            description: '',
            technologies_text: '',
          })
        }
        type="button"
      >
        <i className="bi bi-plus-lg me-2" aria-hidden="true" />
        Add experience
      </button>
    </div>
  )
}

function CertificationFields({ fields, register, errors, append, remove, noneYet }) {
  return (
    <div className="onboarding-record-list">
      <CheckboxField
        errors={errors}
        help="You can add a certification later. This choice does not reduce your progress."
        label="I do not have certifications yet"
        name="no_certifications_yet"
        register={register}
      />
      {fields.length === 0 && <EmptyRecords noun="certifications" />}
      {fields.map((field, index) => (
        <article className="onboarding-record" key={field.fieldKey}>
          <RecordHeader
            index={index}
            onRemove={() => remove(index)}
            title="Certification"
          />
          <div className="row g-3">
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Certification name"
                name={`certifications.${index}.name`}
                register={register}
              />
            </div>
            <div className="col-md-6">
              <Field
                errors={errors}
                label="Issuing organization"
                name={`certifications.${index}.issuing_organization`}
                register={register}
              />
            </div>
            <div className="col-md-4">
              <Field
                errors={errors}
                label="Issue date"
                name={`certifications.${index}.issue_date`}
                register={register}
                type="date"
              />
            </div>
            <div className="col-md-4">
              <Field
                errors={errors}
                label="Expiry date"
                name={`certifications.${index}.expiry_date`}
                optional
                register={register}
                type="date"
              />
            </div>
            <div className="col-md-4">
              <Field
                errors={errors}
                label="Credential URL"
                name={`certifications.${index}.credential_url`}
                optional
                register={register}
                type="url"
              />
            </div>
          </div>
        </article>
      ))}
      <button
        className="btn btn-outline-primary onboarding-add-button"
        disabled={noneYet}
        onClick={() =>
          append({
            name: '',
            issuing_organization: '',
            issue_date: '',
            expiry_date: '',
            credential_url: '',
          })
        }
        type="button"
      >
        <i className="bi bi-plus-lg me-2" aria-hidden="true" />
        Add certification
      </button>
    </div>
  )
}

function OnboardingPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [stepIndex, setStepIndex] = useState(0)
  const [savedData, setSavedData] = useState(null)
  const savedDataRef = useRef(null)
  const [progress, setProgress] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saveNotice, setSaveNotice] = useState('')
  const [hasIncompleteDraft, setHasIncompleteDraft] = useState(false)
  const [isSavingStep, setIsSavingStep] = useState(false)
  const [isSavingDraft, setIsSavingDraft] = useState(false)
  const saveInProgress = useRef(false)
  const activeSchema = useMemo(
    () => zodResolver(onboardingStepSchemas[stepIndex]),
    [stepIndex],
  )
  const {
    control,
    formState: { errors },
    getValues,
    register,
    reset,
    setValue,
    trigger,
  } = useForm({
    defaultValues: initialFormValues,
    mode: 'onTouched',
    resolver: activeSchema,
  })
  const isFresher = useWatch({ control, name: 'is_fresher' })
  const noCertificationsYet = useWatch({
    control,
    name: 'no_certifications_yet',
  })

  const educationFields = useFieldArray({
    control,
    name: 'education',
    keyName: 'fieldKey',
  })
  const skillFields = useFieldArray({
    control,
    name: 'skills',
    keyName: 'fieldKey',
  })
  const projectFields = useFieldArray({
    control,
    name: 'projects',
    keyName: 'fieldKey',
  })
  const experienceFields = useFieldArray({
    control,
    name: 'experience',
    keyName: 'fieldKey',
  })
  const certificationFields = useFieldArray({
    control,
    name: 'certifications',
    keyName: 'fieldKey',
  })

  async function loadData() {
    setLoadError('')
    setIsLoading(true)
    try {
      const data = await loadOnboardingData()
      savedDataRef.current = data
      setSavedData(data)
      setProgress(data.progress)
      reset(toFormValues(data))
    } catch (error) {
      setLoadError(getErrorMessage(error))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    loadOnboardingData()
      .then((data) => {
        if (active) {
          savedDataRef.current = data
          setSavedData(data)
          setProgress(data.progress)
          reset(toFormValues(data))
        }
      })
      .catch((error) => {
        if (active) {
          setLoadError(getErrorMessage(error))
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [reset])

  function publishCollection(collection, records) {
    const updated = { ...savedDataRef.current, [collection]: records }
    savedDataRef.current = updated
    setSavedData(updated)
  }

  function publishProfile(profile) {
    const updated = { ...savedDataRef.current, profile }
    savedDataRef.current = updated
    setSavedData(updated)
  }

  function isRecordComplete(collection, record) {
    return recordRequiredFields[collection].every((field) => {
      const value = record[field]
      return value !== undefined && value !== null && String(value).trim() !== ''
    })
  }

  function toRecordPayload(collection, record) {
    const payload = { ...record }
    delete payload.serverId
    delete payload.id

    if (collection === 'skills') {
      payload.years_of_experience =
        payload.years_of_experience === '' ? null : payload.years_of_experience
    }
    if (collection === 'projects' || collection === 'experience') {
      payload.technologies_used = splitLines(payload.technologies_text ?? '')
      delete payload.technologies_text
    }

    for (const field of [
      'end_date',
      'expiry_date',
      'start_date',
      'issue_date',
      'credential_url',
      'project_url',
      'github_url',
    ]) {
      if (payload[field] === '') {
        payload[field] = null
      }
    }
    return payload
  }

  async function saveCollection(collection, submittedRecords) {
    const currentRecords = submittedRecords ?? []
    const originalRecords = savedDataRef.current[collection] ?? []
    const retainedIds = new Set(
      currentRecords.map((record) => record.serverId).filter(Boolean),
    )
    let latestRecords = [...originalRecords]

    for (const record of originalRecords) {
      if (!retainedIds.has(record.id)) {
        await deleteProfileRecord(collection, record.id)
        latestRecords = latestRecords.filter((saved) => saved.id !== record.id)
        publishCollection(collection, latestRecords)
      }
    }

    for (const [index, record] of currentRecords.entries()) {
      if (!isRecordComplete(collection, record)) {
        continue
      }
      const payload = toRecordPayload(collection, record)
      if (record.serverId) {
        const updatedRecord = await updateProfileRecord(
          collection,
          record.serverId,
          payload,
        )
        latestRecords = latestRecords.map((saved) =>
          saved.id === record.serverId ? updatedRecord : saved,
        )
        publishCollection(collection, latestRecords)
      } else {
        const createdRecord = await createProfileRecord(collection, payload)
        setValue(`${collection}.${index}.serverId`, createdRecord.id, {
          shouldDirty: false,
        })
        latestRecords = [...latestRecords, createdRecord]
        publishCollection(collection, latestRecords)
      }
    }
  }

  async function saveCurrentStep(values) {
    if (stepIndex === 0) {
      const updatedProfile = await updateProfile({
        full_name: values.full_name,
        phone_number: values.phone_number,
        date_of_birth: values.date_of_birth || null,
        current_location: values.current_location,
      })
      publishProfile(updatedProfile)
    } else if (stepIndex === 1) {
      const updatedProfile = await updateProfile({
        headline: values.headline,
        professional_summary: values.professional_summary,
        linkedin_url: values.linkedin_url,
        github_url: values.github_url,
        portfolio_url: values.portfolio_url,
      })
      publishProfile(updatedProfile)
    } else if (stepIndex === 2) {
      await saveCollection('education', values.education)
    } else if (stepIndex === 3) {
      await saveCollection('skills', values.skills)
    } else if (stepIndex === 4) {
      await saveCollection('projects', values.projects)
    } else if (stepIndex === 5) {
      await saveCollection('experience', values.experience)
      const updatedProfile = await updateProfile({
        is_fresher: values.is_fresher,
      })
      publishProfile(updatedProfile)
    } else if (stepIndex === 6) {
      await saveCollection(
        'certifications',
        values.certifications,
      )
      const updatedProfile = await updateProfile({
        no_certifications_yet: values.no_certifications_yet,
      })
      publishProfile(updatedProfile)
    } else {
      const updatedPreferences = await updatePreferences({
        preferred_job_roles: splitLines(values.preferred_job_roles_text),
        preferred_locations: splitLines(values.preferred_locations_text),
        preferred_work_mode: values.preferred_work_mode,
        preferred_employment_type: values.preferred_employment_type,
        expected_salary_min:
          values.expected_salary_min === '' ? null : values.expected_salary_min,
        expected_salary_max:
          values.expected_salary_max === '' ? null : values.expected_salary_max,
      })
      const updatedGoals = await updateGoals({
        short_term_goal: values.short_term_goal,
        long_term_goal: values.long_term_goal,
        target_role: values.target_role,
        target_industry: values.target_industry,
        target_completion_date: values.target_completion_date || null,
      })
      const updatedData = {
        ...savedDataRef.current,
        preferences: updatedPreferences,
        goals: updatedGoals,
      }
      savedDataRef.current = updatedData
      setSavedData(updatedData)
    }

    const latestProgress = await getOnboardingProgress()
    setProgress(latestProgress)
  }

  async function handleContinue(values) {
    setSaveError('')
    setSaveNotice('')
    try {
      await saveCurrentStep(values)
      setSaveNotice('Your changes have been saved.')
      if (stepIndex === steps.length - 1) {
        navigate('/dashboard')
      } else {
        setStepIndex((current) => current + 1)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    } catch (error) {
      setSaveError(getErrorMessage(error))
    }
  }

  async function handleFormSubmit(event) {
    event.preventDefault()
    if (saveInProgress.current) {
      return
    }
    saveInProgress.current = true
    setIsSavingStep(true)
    setSaveError('')
    setSaveNotice('')
    try {
      if (await trigger()) {
        await handleContinue(getValues())
      }
    } finally {
      saveInProgress.current = false
      setIsSavingStep(false)
    }
  }

  async function handleSaveAndExit() {
    if (saveInProgress.current) {
      return
    }
    saveInProgress.current = true
    setIsSavingDraft(true)
    setSaveError('')
    setSaveNotice('')
    setHasIncompleteDraft(false)
    try {
      const currentValues = getValues()
      await saveCurrentStep(currentValues)
      const collection = collectionAtStep[stepIndex]
      const hasIncompleteRecords =
        collection &&
        currentValues[collection].some(
          (record) => !isRecordComplete(collection, record),
        )
      if (hasIncompleteRecords) {
        setHasIncompleteDraft(true)
        setSaveNotice(
          'Completed information was saved. Incomplete records are not stored yet.',
        )
      } else {
        navigate('/dashboard', {
          state: { notice: 'Your profile progress was saved.' },
        })
      }
    } catch (error) {
      setSaveError(getErrorMessage(error))
    } finally {
      saveInProgress.current = false
      setIsSavingDraft(false)
    }
  }

  function renderStep() {
    if (stepIndex === 0) {
      return (
        <div className="row g-3">
          <div className="col-12">
            <div className="onboarding-account-email">
              <span>Account email</span>
              <strong>{user?.email || 'Email on your CareerPilot account'}</strong>
              <small>This is managed by your account and is not editable here.</small>
            </div>
          </div>
          <div className="col-md-6">
            <Field
              errors={errors}
              label="Full name"
              name="full_name"
              register={register}
            />
          </div>
          <div className="col-md-6">
            <Field
              errors={errors}
              label="Current location"
              name="current_location"
              register={register}
            />
          </div>
          <div className="col-md-6">
            <Field
              errors={errors}
              label="Phone number"
              name="phone_number"
              optional
              register={register}
              type="tel"
            />
          </div>
          <div className="col-md-6">
            <Field
              errors={errors}
              label="Date of birth"
              name="date_of_birth"
              optional
              register={register}
              type="date"
            />
          </div>
        </div>
      )
    }
    if (stepIndex === 1) {
      return (
        <div className="row g-3">
          <div className="col-12">
            <Field
              errors={errors}
              label="Professional headline"
              name="headline"
              register={register}
              hint="A concise description of your professional focus."
            />
          </div>
          <div className="col-12">
            <Field
              errors={errors}
              label="Professional summary"
              name="professional_summary"
              register={register}
              rows={5}
              hint="Use your own words. CareerPilot will not invent qualifications."
            />
          </div>
          <div className="col-md-4">
            <Field
              errors={errors}
              label="LinkedIn URL"
              name="linkedin_url"
              optional
              register={register}
              type="url"
            />
          </div>
          <div className="col-md-4">
            <Field
              errors={errors}
              label="GitHub URL"
              name="github_url"
              optional
              register={register}
              type="url"
            />
          </div>
          <div className="col-md-4">
            <Field
              errors={errors}
              label="Portfolio URL"
              name="portfolio_url"
              optional
              register={register}
              type="url"
            />
          </div>
        </div>
      )
    }
    if (stepIndex === 2) {
      return (
        <EducationFields
          append={educationFields.append}
          errors={errors}
          fields={educationFields.fields}
          register={register}
          remove={educationFields.remove}
        />
      )
    }
    if (stepIndex === 3) {
      return (
        <SkillFields
          append={skillFields.append}
          errors={errors}
          fields={skillFields.fields}
          register={register}
          remove={skillFields.remove}
        />
      )
    }
    if (stepIndex === 4) {
      return (
        <ProjectFields
          append={projectFields.append}
          errors={errors}
          fields={projectFields.fields}
          register={register}
          remove={projectFields.remove}
        />
      )
    }
    if (stepIndex === 5) {
      return (
        <ExperienceFields
          append={experienceFields.append}
          errors={errors}
          fields={experienceFields.fields}
          isFresher={isFresher}
          register={register}
          remove={experienceFields.remove}
        />
      )
    }
    if (stepIndex === 6) {
      return (
        <CertificationFields
          append={certificationFields.append}
          errors={errors}
          fields={certificationFields.fields}
          noneYet={noCertificationsYet}
          register={register}
          remove={certificationFields.remove}
        />
      )
    }
    return (
      <div className="row g-3">
        <div className="col-md-6">
          <Field
            errors={errors}
            label="Preferred job roles"
            name="preferred_job_roles_text"
            optional
            register={register}
            rows={3}
            hint="Enter one role per line."
          />
        </div>
        <div className="col-md-6">
          <Field
            errors={errors}
            label="Preferred locations"
            name="preferred_locations_text"
            optional
            register={register}
            rows={3}
            hint="Enter one location per line."
          />
        </div>
        <div className="col-md-6">
          <SelectField
            errors={errors}
            label="Preferred work mode"
            name="preferred_work_mode"
            options={workModes}
            optional
            register={register}
          />
        </div>
        <div className="col-md-6">
          <SelectField
            errors={errors}
            label="Preferred employment type"
            name="preferred_employment_type"
            options={employmentPreferences}
            optional
            register={register}
          />
        </div>
        <div className="col-md-6">
          <Field
            errors={errors}
            inputMode="decimal"
            label="Minimum expected salary"
            name="expected_salary_min"
            optional
            register={register}
            setValueAs={(value) => (value === '' ? '' : Number(value))}
            step="0.01"
            type="number"
          />
        </div>
        <div className="col-md-6">
          <Field
            errors={errors}
            inputMode="decimal"
            label="Maximum expected salary"
            name="expected_salary_max"
            optional
            register={register}
            setValueAs={(value) => (value === '' ? '' : Number(value))}
            step="0.01"
            type="number"
          />
        </div>
        <div className="col-12">
          <Field
            errors={errors}
            label="Target role"
            name="target_role"
            optional
            register={register}
          />
        </div>
        <div className="col-md-6">
          <Field
            errors={errors}
            label="Short-term goal"
            name="short_term_goal"
            optional
            register={register}
            rows={3}
          />
        </div>
        <div className="col-md-6">
          <Field
            errors={errors}
            label="Long-term goal"
            name="long_term_goal"
            optional
            register={register}
            rows={3}
          />
        </div>
        <div className="col-md-6">
          <Field
            errors={errors}
            label="Target industry"
            name="target_industry"
            optional
            register={register}
          />
        </div>
        <div className="col-md-6">
          <Field
            errors={errors}
            label="Target completion date"
            name="target_completion_date"
            optional
            register={register}
            type="date"
          />
        </div>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="workspace-panel onboarding-loading" role="status">
        <span className="spinner-border spinner-border-sm" aria-hidden="true" />
        Loading your saved profile…
      </div>
    )
  }

  if (loadError || !savedData || !progress) {
    return (
      <section className="workspace-panel onboarding-load-error">
        <PageHeader
          eyebrow="Your profile"
          title="Onboarding"
          description="We could not load your saved profile data."
        />
        <div className="alert alert-danger" role="alert">
          {loadError || 'Profile data is unavailable. Please try again.'}
        </div>
        <button className="btn btn-primary" onClick={loadData} type="button">
          Try again
        </button>
      </section>
    )
  }

  const currentStep = steps[stepIndex]
  const completedKeys = new Set(
    progress.sections.filter((section) => section.completed).map((section) => section.key),
  )
  const saving = isSavingStep || isSavingDraft

  return (
    <section className="onboarding-page">
      <PageHeader
        eyebrow="Your profile"
        title="Build your professional profile"
        description="Move at your own pace. Your saved information will be here when you return."
        action={
          <Link className="btn btn-outline-secondary" to="/dashboard">
            <i className="bi bi-arrow-left me-2" aria-hidden="true" />
            Dashboard
          </Link>
        }
      />

      <div className="onboarding-progress-overview workspace-panel">
        <div className="onboarding-progress-overview__labels">
          <div>
            <span className="onboarding-progress-overview__eyebrow">
              Backend profile completion
            </span>
            <strong>{progress.completion_percentage}% complete</strong>
          </div>
          <span className="onboarding-step-count">
            Step {stepIndex + 1} of {steps.length}
          </span>
        </div>
        <div
          aria-label={`Profile ${progress.completion_percentage}% complete`}
          aria-valuemax="100"
          aria-valuemin="0"
          aria-valuenow={progress.completion_percentage}
          className="progress onboarding-progress-bar"
          role="progressbar"
        >
          <div
            className="progress-bar"
            style={{ width: `${progress.completion_percentage}%` }}
          />
        </div>
      </div>

      <div className="onboarding-layout">
        <aside className="onboarding-steps workspace-panel">
          <p className="page-header__eyebrow">Onboarding sections</p>
          <ol>
            {steps.map((step, index) => (
              <li
                className={[
                  'onboarding-steps__item',
                  index === stepIndex ? 'is-current' : '',
                  completedKeys.has(step.key) ? 'is-complete' : '',
                ].filter(Boolean).join(' ')}
                key={step.key}
              >
                <span className="onboarding-steps__marker">
                  {completedKeys.has(step.key) ? (
                    <i className="bi bi-check-lg" aria-hidden="true" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="onboarding-steps__copy">
                  <strong>{step.title}</strong>
                  <small>
                    {completedKeys.has(step.key)
                      ? 'Completed'
                      : index === stepIndex
                        ? 'Current step'
                        : 'Not completed'}
                  </small>
                </span>
              </li>
            ))}
          </ol>
          <p className="onboarding-steps__note">
            <i className="bi bi-shield-check me-2" aria-hidden="true" />
            Only information you save is added to your profile.
          </p>
        </aside>

        <div className="workspace-panel onboarding-form-panel">
          <div className="onboarding-step-heading">
            <span className="onboarding-step-heading__icon" aria-hidden="true">
              <i className={`bi ${currentStep.icon}`} />
            </span>
            <div>
              <p className="page-header__eyebrow">Step {stepIndex + 1}</p>
              <h2>{currentStep.title}</h2>
              <p>{currentStep.description}</p>
            </div>
          </div>

          {saveError && (
            <div className="alert alert-danger onboarding-alert" role="alert">
              {saveError}
            </div>
          )}
          {saveNotice && (
            <div
              className={`alert ${hasIncompleteDraft ? 'alert-warning' : 'alert-success'} onboarding-alert`}
              role="status"
            >
              {saveNotice}
              {hasIncompleteDraft && (
                <button
                  className="btn btn-link btn-sm ms-2 p-0 align-baseline"
                  onClick={() =>
                    navigate('/dashboard', {
                      state: {
                        notice:
                          'Completed information was saved; incomplete records were not stored.',
                      },
                    })
                  }
                  type="button"
                >
                  Leave without those entries
                </button>
              )}
            </div>
          )}

          <form
            className="onboarding-form"
            noValidate
            onSubmit={handleFormSubmit}
          >
            {renderStep()}
            <div className="onboarding-actions">
              <div className="onboarding-actions__secondary">
                <button
                  className="btn btn-outline-secondary"
                  disabled={stepIndex === 0 || saving}
                  onClick={() => {
                    setSaveError('')
                    setSaveNotice('')
                    setStepIndex((current) => Math.max(0, current - 1))
                  }}
                  type="button"
                >
                  <i className="bi bi-arrow-left me-2" aria-hidden="true" />
                  Back
                </button>
                <button
                  className="btn btn-link onboarding-save-later"
                  disabled={saving}
                  onClick={handleSaveAndExit}
                  type="button"
                >
                  {isSavingDraft ? 'Saving…' : 'Save and return later'}
                </button>
              </div>
              <button
                className="btn btn-primary onboarding-continue"
                disabled={saving}
                type="submit"
              >
                {isSavingStep ? (
                  <>
                    <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                    Saving…
                  </>
                ) : stepIndex === steps.length - 1 ? (
                  <>
                    Save and finish
                    <i className="bi bi-check2 ms-2" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    Save and continue
                    <i className="bi bi-arrow-right ms-2" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  )
}

export default OnboardingPage
