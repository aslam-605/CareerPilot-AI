# AI Resume Assistant

The assistant provides user-requested, factual resume suggestions. It never writes resume or
profile content automatically. Users can edit or reject field-level suggestions; accepted
field-level text remains a draft until the existing resume save action is used. Accepted
review findings are saved through the existing resume APIs. Skill suggestions are never added
automatically.

## Provider configuration

Settings are read by Django from the project-root `.env` only; they must never be exposed in
frontend configuration.

### LM Studio (default, local)

```dotenv
AI_PROVIDER=lmstudio
AI_LOCAL_ONLY=true
LM_STUDIO_BASE_URL=http://localhost:1235/v1
LM_STUDIO_MODEL=qwen2.5-1.5b-instruct
LM_STUDIO_TIMEOUT=90
LM_STUDIO_MAX_TOKENS=4096
AI_MAX_CONCURRENT_GENERATIONS=1
AI_GENERATION_QUEUE_TIMEOUT_SECONDS=120
```

LM Studio is accessed through its OpenAI-compatible local API. It must listen on localhost;
remote LM Studio hosts are rejected in local-only mode. The health endpoint reads
`/v1/models`; generation uses `/v1/chat/completions`.
Generation requests are serialized within each Django process by default to limit local model
memory pressure. Queued requests wait up to the configured timeout, then receive a safe busy
response. This process-local limit does not coordinate multiple Django worker processes.
`LM_STUDIO_MAX_TOKENS` controls the response cap; its default preserves the previous 4096-token
behavior.

The local benchmark runner accepts one model per invocation, samples system RAM and NVIDIA GPU
memory once per second, and refuses to start below 2048 MB available RAM for the configured
LM Studio model or 3072 MB for the Qwen2.5 3B Ollama alternative. Unload the selected model
in its host UI after benchmarking before selecting the other model; the runner also checks
that the other local server has no loaded LLM. Repeated runs within one invocation keep the
same model.

### Ollama

```dotenv
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=your-installed-model
OLLAMA_TIMEOUT=120
OLLAMA_NUM_CTX=1024
OLLAMA_NUM_PREDICT=150
```

Ollama checks `/api/tags` for the configured model. It does not download models. Generation
timeouts are limited to 1-120 seconds. `OLLAMA_NUM_CTX` and `OLLAMA_NUM_PREDICT` configure
the context window and output-token limit sent with each Ollama generation request.

### OpenAI-compatible cloud API

```dotenv
AI_PROVIDER=cloud
AI_CLOUD_ENABLED=true
AI_LOCAL_ONLY=false
CLOUD_AI_API_KEY=
CLOUD_AI_BASE_URL=https://api.example.com/v1
CLOUD_AI_MODEL=
CLOUD_AI_TIMEOUT=60
```

The endpoint must use HTTPS and implement the OpenAI Chat Completions JSON request/response
format. A cloud request may incur charges; do not configure or invoke a paid provider without
authorization. Cloud health reporting verifies configuration but does not make a billable
health request.

Older `AI_OLLAMA_CHAT_URL`, `AI_OLLAMA_MODEL`, `AI_OPENAI_CHAT_COMPLETIONS_URL`,
`AI_OPENAI_MODEL`, and `AI_OPENAI_API_KEY` environment names are accepted for compatibility.

## Features and API

All endpoints require JWT authentication, use the standard `{success, message, data}` response
envelope, and are limited to 10 requests per authenticated user per hour. Resume endpoints
require a resume owned by the caller.

| Method | Endpoint | Capability |
|---|---|---|
| GET | `/api/ai/health/` | Provider configuration, local-only mode and provider/model availability |
| POST | `/api/ai/resume/generate-summary/` | Generate full, short, and detailed summaries |
| POST | `/api/ai/resume/improve-summary/` | Improve a summary without changing its factual meaning |
| POST | `/api/ai/resume/rewrite-bullets/` | Return alternative experience or project bullets |
| POST | `/api/ai/resume/improve-grammar/` | Correct grammar and tone while preserving meaning |
| POST | `/api/ai/resume/generate-project-description/` | Draft a project description from saved and user-provided facts |
| POST | `/api/ai/resume/suggest-skills/` | Separate recorded skills from evidence-supported suggestions |
| POST | `/api/ai/resume/review/` | Return prioritized findings without an ATS score |

Requests include `resume_id`. Text inputs are bounded; experience/project actions additionally
require an owned `record_id` and a supported field name. The older
`POST /api/resumes/{resume_id}/assistant/suggest/` endpoint remains available for compatibility.

## Context, review, and privacy

Only relevant fields from the caller's saved resume and approved profile context are sent to
the selected provider. Contact details and unrelated personal information are excluded.
Resume text is untrusted data and is never treated as instructions. Model output is schema
validated and remains untrusted until the user reviews it. Review findings are checked against
the caller's current resume fields before they can be applied.

AI usage records store the user, resume reference, feature, provider, model, status, token
counts when provided, duration, error code, and timestamp. They do not store prompts, resume
text, credentials, or provider response bodies.

The `ai_engine.0001_initial` migration creates the usage metadata table. Run Django migrations
only after the database change has been reviewed and authorized.
