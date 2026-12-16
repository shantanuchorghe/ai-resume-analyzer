# AI Resume Analyzer & Job Description Optimizer (Next.js Backend)

Next.js App Router backend for resume parsing (PDF/DOCX/TXT), skill extraction, semantic job matching, weighted compatibility scoring, Groq LLM-powered section rewriting, and downloadable PDF/DOCX exports, backed by MongoDB.

> Frontend UI is intentionally minimal (`src/app/page.tsx`) so you can drop in your design template later.

## Environment Setup

Copy `.env.example` to `.env.local` and configure:

- `MONGODB_URI` — MongoDB connection string (optional for stateless runs; required for persistence endpoints)
- `GROQ_API_KEY` — Groq API key for LLM-based semantic matching and resume rewriting
- `GROQ_MODEL_FAST` (default: `llama-3.1-8b-instant`)
- `GROQ_MODEL_QUALITY` (default: `llama-3.3-70b-versatile`)

## API Endpoints

- `GET /api/health` — Service status, MongoDB connectivity, Groq configuration, cache stats
- `POST /api/resumes/parse` — Upload `multipart/form-data` (`file`) or JSON (`{ text, fileName }`), extracts sections, contact info, skills, and parsing accuracy
- `GET /api/resumes` & `GET / DELETE /api/resumes/[id]` — Manage saved resumes
- `POST /api/jobs` & `GET /api/jobs` & `GET / DELETE /api/jobs/[id]` — Parse and manage job descriptions
- `POST /api/analyze` — Run full pipeline (parallel resume + JD parse, skill extraction, semantic matching, weighted compatibility scoring, prioritized recommendations)
- `GET /api/analyses` & `GET / DELETE /api/analyses/[id]` — Manage saved analyses
- `POST /api/rewrite` — Generate section-level suggestions and structured tailored resume (`tone`: `impact` | `concise` | `executive` | `technical`)
- `GET / PATCH / DELETE /api/rewrites/[id]` — Inspect, accept/edit suggestions, or delete rewrites
- `POST /api/export` & `GET /api/export/[rewriteId]?format=pdf|docx` — Download ATS-friendly `.pdf` or `.docx` exports
- `GET /api/metrics` — Response-time averages, p95 latencies, cache hit rates, and parsing accuracy metrics

## Commands

```bash
npm run dev
npm run typecheck
npm test
npm run build
```

