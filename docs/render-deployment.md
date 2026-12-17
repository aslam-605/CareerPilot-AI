# Render backend preparation

The Django backend is prepared for a Render Web Service, but it has not been
deployed. Do not configure production against the local MySQL database.

## Render service configuration

- Root directory: `backend`
- Runtime: Python 3.11
- Health check path: `/api/health/`
- Build command:

  ```sh
  pip install -r requirements.txt && python manage.py collectstatic --noinput --settings=config.production_settings
  ```

- Start command:

  ```sh
  gunicorn config.wsgi:application --bind 0.0.0.0:$PORT --workers 2 --timeout 120 --env DJANGO_SETTINGS_MODULE=config.production_settings
  ```

The existing WSGI callable is `config.wsgi:application`. Production settings
force `DEBUG=False`, enforce HTTPS behind Render's proxy, use secure cookies,
and serve collected static files through WhiteNoise.

The build command does not run migrations. Only run this after verifying the
production database identity, confirming a current backup, and reviewing the
migration plan:

```sh
python manage.py migrate --settings=config.production_settings
```

Do not run that command against a development database.

## Required Render environment variables

Set these in the Render service environment, not in source files:

- `DJANGO_SECRET_KEY` — unique generated production key
- `DJANGO_ALLOWED_HOSTS` — comma-separated Render backend hostname and any backend custom domain; hostnames only
- `CORS_ALLOWED_ORIGINS` — exact HTTPS frontend origin(s), such as the Vercel deployment and any frontend custom domain
- `CSRF_TRUSTED_ORIGINS` — exact HTTPS frontend origin(s), plus any origin used for Django admin
- `MYSQL_DATABASE` — separate managed production database name
- `MYSQL_USER` — dedicated production application account
- `MYSQL_PASSWORD` — production-only database password
- `MYSQL_HOST` — managed database host
- `MYSQL_PORT` — managed database port

Optional:

- `MYSQL_SSL_CA` — path to the managed provider's CA certificate file when required
- `MYSQL_CONNECT_TIMEOUT` — connection timeout in seconds; default `10`
- `MYSQL_CONN_MAX_AGE` — persistent connection lifetime in seconds; default `60`
- `SECURE_HSTS_SECONDS` — defaults to `0`; increase only after HTTPS is verified end-to-end
- `DJANGO_LOG_LEVEL` — console log threshold; defaults to `INFO`

Production settings reject missing required variables, wildcard hosts/origins,
and non-HTTPS CORS/CSRF origins. They do not load a local `.env` file.

## Database

Create a separate MySQL 8.4-compatible managed database and a dedicated
least-privilege application account. Configure provider-required TLS using its
CA file and confirm connection requirements from the provider. Keep a separate
administrator/migration account when supported. Enable managed backups and take
a backup before applying schema changes.

The application backend currently uses `mysqlclient`, `utf8mb4`, a configurable
connection timeout, health-checked persistent connections and optional CA
verification. Do not reuse the development database or development credentials.

## AI in production

Production settings force `AI_DEMO_MODE=True`. The deterministic sample
provider takes precedence over provider selection. LM Studio, Ollama, Gemini,
OpenAI-compatible and other cloud providers are not contacted. Sample outputs
are labelled in API responses and are not persisted as resume content, approved
profile facts, tailoring records, interview history, or learning progress.

Local development defaults to `AI_DEMO_MODE=False` and retains the existing
LM Studio provider default and Ollama option. Set `AI_DEMO_MODE=True` locally
only when you want to exercise the sample behavior.

Local development settings keep their existing provider selection; LM Studio
remains the default when no local provider override is configured.

## Static files, uploads, and resume exports

`collectstatic` writes to `backend/staticfiles`; WhiteNoise serves these files.
The existing application does not define Django `FileField`/`ImageField`
uploads or accept uploaded files through `request.FILES`. PDF and DOCX exports
are generated in memory from the caller's saved resume and returned as
downloads, so persistent media storage is not currently required.

## Health and API

The existing public health endpoint is `GET /api/health/`. It reports that the
web process is responding; it does not prove database availability. Existing
authentication, profile, resume, jobs, application and AI routes remain under
`/api/` and keep their current permissions.

After service creation, configure the frontend's `VITE_API_BASE_URL` to the
actual Render API origin ending in `/api`. This variable is public frontend
configuration; never put secrets in a `VITE_` variable.
