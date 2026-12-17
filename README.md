# CareerPilot AI

CareerPilot AI is a full-stack career management application for building resumes, tracking job applications, preparing for interviews and organizing profile information.

> Deployment status: **Not yet deployed.** Vercel, Render, managed MySQL and a public AI demo environment are planned; no public deployment links are available yet.

## Main features

- Email-based registration, login, refresh-token rotation and logout
- Multi-step profile and career onboarding
- Education, experience, skills, projects, certifications and career preferences
- Approved AI memory, profile change history and synchronization status
- Resume creation, editing, templates, version history, PDF export and DOCX export
- Job discovery, matching, saved jobs and external job links
- Application tracking, status updates, notes and activity history
- Career coaching, interview preparation and learning roadmaps
- Application-question assistance
- Manifest V3 Chrome extension for approved profile autofill and application drafts

## Technology stack

### Frontend

- React
- Vite
- JavaScript
- React Router
- Axios
- Bootstrap
- React Hook Form
- Zod
- Vitest and React Testing Library

### Backend

- Python
- Django
- Django REST Framework
- SimpleJWT
- MySQL 8.4
- ReportLab
- python-docx
- PyMuPDF

### AI

- Existing LM Studio and Ollama provider abstraction
- Centralized provider configuration
- Local-only development mode
- A safe public Portfolio Demo Mode is planned but not implemented yet

## Architecture

The React frontend communicates with the Django REST API through Axios. Django manages authentication, profile and application data, resume generation, job services and AI provider integration. The application uses MySQL as the structured source of truth.

Local development AI requests may use LM Studio or Ollama. Public deployment will not require a laptop-hosted model. Cloud AI is disabled unless explicitly configured and enabled.

## Project structure

```text
CareerPilot-AI/
├── backend/
│   ├── apps/
│   │   ├── accounts/
│   │   ├── ai_engine/
│   │   ├── applications/
│   │   ├── jobs/
│   │   ├── personalization/
│   │   ├── profiles/
│   │   └── resumes/
│   ├── config/
│   ├── manage.py
│   └── requirements.txt
├── frontend/
│   ├── public/
│   └── src/
├── chrome-extension/
├── docs/
└── README.md
```

## Local development setup

### Prerequisites

- Python 3.11
- Node.js and npm
- MySQL 8.4 for the normal local application database

### Backend

Create the project-root `.env` from `.env.example`, then configure local database credentials and development settings.

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

The existing Django API is available on `http://127.0.0.1:8000` during local development.

### Frontend

Create `frontend/.env` from `frontend/.env.example`, then configure the local API URL.

```powershell
cd frontend
npm install
npm run dev
```

The Vite development site normally runs on `http://localhost:5173`.

## Environment configuration

The repository includes safe example environment files:

- `.env.example`
- `frontend/.env.example`

Never commit `.env` files or credentials. Keep server secrets in Django environment variables and never place provider API keys or Django secrets in `VITE_*` variables.

Key Django variables include:

- `DJANGO_SECRET_KEY`
- `DJANGO_DEBUG`
- `DJANGO_ALLOWED_HOSTS`
- `CORS_ALLOWED_ORIGINS`
- `CSRF_TRUSTED_ORIGINS`
- `MYSQL_DATABASE`
- `MYSQL_USER`
- `MYSQL_PASSWORD`
- `MYSQL_HOST`
- `MYSQL_PORT`
- `AI_PROVIDER`
- `AI_LOCAL_ONLY`
- `AI_CLOUD_ENABLED`

The frontend requires:

- `VITE_API_BASE_URL`

## Test commands

### Backend

```powershell
cd backend
python manage.py test --settings=config.test_settings
python manage.py check --settings=config.test_settings
python manage.py makemigrations --check --dry-run --settings=config.test_settings
```

Backend tests use isolated SQLite test settings and do not require the normal application MySQL account to create MySQL test databases.

### Frontend

```powershell
cd frontend
npm test
npm run lint
npm run build
```

### Chrome extension

```powershell
node --check chrome-extension/background/service-worker.js
node --check chrome-extension/content/detect-form.js
node --check chrome-extension/popup/popup.js
```

## Current AI limitations

- LM Studio and Ollama are development/local providers and may not be reachable from a public hosting platform.
- Live local-model availability depends on the local computer running the provider.
- Cloud AI remains disabled unless explicitly enabled and configured.
- The public Portfolio Demo Mode is planned; it is not implemented in the current repository.
- Demo mode must use clearly labelled synthetic responses and must not mutate real user records.
- Live response quality and factual grounding require ongoing evaluation and manual review.

## Deployment status

Deployment configuration is not currently complete.

The intended target architecture is:

- Frontend: Vercel
- Backend: Render
- Database: Managed MySQL
- AI: Safe, clearly labelled Portfolio Demo Mode

No deployment has been performed, and no public URLs or screenshots are claimed.

## Future improvements

- Implement and test public Portfolio Demo Mode
- Add production-safe Django and static-file configuration
- Add managed MySQL and TLS configuration
- Add Vercel SPA routing configuration
- Add Render deployment configuration
- Improve public onboarding and portfolio presentation
- Expand ATS and job-matching evaluation
- Add safer and more extensible provider selection
- Expand Chrome extension support and public configuration
- Add object storage only when persistent user file uploads are introduced
