import { z } from 'zod'

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  )
}

const requiredText = (label, max = 5000) =>
  z.string().trim().min(1, `${label} is required.`).max(max)
const optionalText = (max = 5000) => z.string().trim().max(max)
const requiredDate = z
  .string()
  .refine(isValidDate, 'Enter a valid date.')
const optionalDate = z
  .string()
  .refine((value) => value === '' || isValidDate(value), 'Enter a valid date.')
const today = new Date()
const localToday = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, '0'),
  String(today.getDate()).padStart(2, '0'),
].join('-')
const dateOfBirth = optionalDate.refine(
  (value) => value === '' || value <= localToday,
  'Date of birth cannot be in the future.',
)
const optionalUrl = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || z.string().url().safeParse(value).success,
    'Enter a valid URL.',
  )
const optionalNumber = z.union([
  z.literal(''),
  z.number().finite().min(0, 'Enter zero or a positive number.'),
])

const educationRecordSchema = z
  .object({
    institution: requiredText('Institution', 180),
    degree: requiredText('Degree', 120),
    field_of_study: requiredText('Field of study', 120),
    start_date: requiredDate,
    end_date: optionalDate,
    currently_studying: z.boolean(),
    grade: optionalText(80),
    description: optionalText(),
  })
  .superRefine((record, context) => {
    if (record.end_date && record.end_date < record.start_date) {
      context.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: 'End date must be on or after the start date.',
      })
    }
    if (record.currently_studying && record.end_date) {
      context.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: 'Clear the end date while you are currently studying.',
      })
    }
  })

const skillRecordSchema = z.object({
  name: requiredText('Skill name', 100),
  category: z.enum([
    'programming_language',
    'framework',
    'database',
    'cloud',
    'ai_ml',
    'tool',
    'soft_skill',
    'other',
  ]),
  proficiency_level: z.enum(['beginner', 'intermediate', 'advanced', 'expert']),
  years_of_experience: z.union([
    z.literal(''),
    z.number().finite().min(0).max(80),
  ]),
})

const projectRecordSchema = z
  .object({
    title: requiredText('Project title', 200),
    description: requiredText('Project description'),
    technologies_text: optionalText(),
    project_url: optionalUrl,
    github_url: optionalUrl,
    start_date: optionalDate,
    end_date: optionalDate,
  })
  .superRefine((record, context) => {
    if (
      record.start_date &&
      record.end_date &&
      record.end_date < record.start_date
    ) {
      context.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: 'End date must be on or after the start date.',
      })
    }
  })

const experienceRecordSchema = z
  .object({
    company_name: requiredText('Company', 180),
    job_title: requiredText('Job title', 160),
    employment_type: z.enum([
      'full_time',
      'part_time',
      'contract',
      'internship',
      'freelance',
      'temporary',
      'other',
    ]),
    location: optionalText(160),
    start_date: requiredDate,
    end_date: optionalDate,
    currently_working: z.boolean(),
    description: requiredText('Description'),
    technologies_text: optionalText(),
  })
  .superRefine((record, context) => {
    if (record.end_date && record.end_date < record.start_date) {
      context.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: 'End date must be on or after the start date.',
      })
    }
    if (record.currently_working && record.end_date) {
      context.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: 'Clear the end date while you are currently working.',
      })
    }
  })

const certificationRecordSchema = z
  .object({
    name: requiredText('Certification name', 200),
    issuing_organization: requiredText('Issuing organization', 180),
    issue_date: requiredDate,
    expiry_date: optionalDate,
    credential_url: optionalUrl,
  })
  .superRefine((record, context) => {
    if (record.expiry_date && record.expiry_date < record.issue_date) {
      context.addIssue({
        code: 'custom',
        path: ['expiry_date'],
        message: 'Expiry date must be on or after the issue date.',
      })
    }
  })

export const onboardingStepSchemas = [
  z.object({
    full_name: requiredText('Full name', 180),
    phone_number: optionalText(32),
    date_of_birth: dateOfBirth,
    current_location: requiredText('Current location', 160),
  }),
  z.object({
    headline: requiredText('Professional headline', 240),
    professional_summary: requiredText('Professional summary'),
    linkedin_url: optionalUrl,
    github_url: optionalUrl,
    portfolio_url: optionalUrl,
  }),
  z.object({ education: z.array(educationRecordSchema) }),
  z.object({ skills: z.array(skillRecordSchema) }),
  z.object({ projects: z.array(projectRecordSchema) }),
  z
    .object({
      experience: z.array(experienceRecordSchema),
      is_fresher: z.boolean(),
    })
    .superRefine((values, context) => {
      if (values.is_fresher && values.experience.length > 0) {
        context.addIssue({
          code: 'custom',
          path: ['is_fresher'],
          message: 'Remove experience entries before selecting this option.',
        })
      }
    }),
  z
    .object({
      certifications: z.array(certificationRecordSchema),
      no_certifications_yet: z.boolean(),
    })
    .superRefine((values, context) => {
      if (values.no_certifications_yet && values.certifications.length > 0) {
        context.addIssue({
          code: 'custom',
          path: ['no_certifications_yet'],
          message: 'Remove certification entries before selecting this option.',
        })
      }
    }),
  z
    .object({
      preferred_job_roles_text: optionalText(),
      preferred_locations_text: optionalText(),
      preferred_work_mode: z.enum(['', 'onsite', 'hybrid', 'remote', 'flexible']),
      preferred_employment_type: z.enum([
        '',
        'full_time',
        'part_time',
        'contract',
        'internship',
        'freelance',
        'temporary',
        'other',
      ]),
      expected_salary_min: optionalNumber,
      expected_salary_max: optionalNumber,
      short_term_goal: optionalText(),
      long_term_goal: optionalText(),
      target_role: optionalText(160),
      target_industry: optionalText(160),
      target_completion_date: optionalDate,
    })
    .superRefine((values, context) => {
      if (
        typeof values.expected_salary_min === 'number' &&
        typeof values.expected_salary_max === 'number' &&
        values.expected_salary_max < values.expected_salary_min
      ) {
        context.addIssue({
          code: 'custom',
          path: ['expected_salary_max'],
          message: 'Maximum salary must be at least the minimum.',
        })
      }
    }),
]
