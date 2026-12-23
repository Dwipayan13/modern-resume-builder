# Modern Resume Builder 2.0 – AI Career Development Platform

A local-first SaaS resume builder and complete career development platform built to work both **100% client-side on static hosting (GitHub Pages)** and with an **optional Python Flask + SQLite backend** for cross-device cloud sync and server-side LLM integration.

## Core Capabilities

- **32 Curated A4 Templates & Layout Engine**: Real-time A4 auto-fit (`1-Page Fit` / `2-Page CV`), drag-and-drop section reordering, custom margins, font pairings, accent palettes, centered headers, icon toggles, and multi-language headings (**English, Hindi, Bengali**).
- **Multi-Format Import & Export**: Upload `.pdf`, `.docx`, `.txt`, or `.json` backups to auto-fill editor fields; export selectable **Vector PDF**, Canvas PDF, editable **Word (.docx)**, **PNG**, **Web Portfolio HTML**, and **QR / URL Hash Snapshots**.
- **AI Resume Doctor & Smart Bullet Rewriter**: Detects typos, weak/passive verbs, repeated opening verbs, and unquantified bullets with safe 1-click rewrites — **never fabricating unverified facts or metrics**.
- **Job Description Matcher & Transparent ATS Engine**: Extracts required vs. preferred skills, experience/education asks, and honest gap suggestions without inventing unowned skills.
- **Cover Letter Studio**: Resume-synced cover letter editor with PDF & `.docx` export plus saved letter archiving.
- **AI Mock Interview Studio (14 Categories)**: Timed, one-question-at-a-time practice with text/voice answers, STAR & technical depth evaluation, follow-up prompts, and reports.
- **Career Gap Analyzer & 14-Subject Skill Assessments**: Interactive learning roadmaps across 13 target roles plus verified multiple-choice practice assessments (`Java`, `Python`, `C`, `C++`, `JS`, `HTML`, `CSS`, `React`, `SQL`, `DSA`, `Algorithms`, `Networks`, `OS`, `DBMS`).
- **Job Application Tracker CRM, Portfolio Generator & Career Analytics**: Track applications across 9 statuses with Kanban, List, Calendar views & CSV export.

## Running Locally

### Option 1: Static / Browser Only
Open `index.html` or serve with any static file server. All resumes, job tracker cards, and quiz progress stay safely in IndexedDB / `localStorage`.

### Option 2: Full-Stack Flask + SQLite Mode (Cloud Auth, Sync & Optional AI Proxy)
1. Install Python dependencies (Flask 2.3+ / Werkzeug):
   ```bash
   pip install flask
   ```
2. Copy `.env.example` to `.env` (or export environment variables):
   - `FLASK_SECRET_KEY`: Strong random hex key for session cookies.
   - `CAREER_DB_PATH`: SQLite path (defaults to `career_platform.db`).
   - `ADMIN_EMAIL`: Optional email granted `/api/admin/overview` access on registration.
   - `OPENAI_API_KEY` / `OPENAI_MODEL`: Optional server-side LLM proxy key (**never** stored in client JS).
3. Start the server:
   ```bash
   python app.py
   ```
4. Open `http://localhost:5000`.

## Security & Architecture Notes
- PBKDF2 password hashing (`werkzeug.security`), `HttpOnly` session cookies, CSRF header tokens (`X-CSRF-Token`), per-IP rate limiting, strict HTML/XML escaping, and server-side env-only API keys.
- All automated assessments and ATS scores clearly disclose heuristic boundaries (never claiming guaranteed recruiter outcomes or formal certifications).

## License
MIT License — see [LICENSE](LICENSE).
