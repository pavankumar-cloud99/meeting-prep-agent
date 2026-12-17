# Meeting Prep Agent

A responsive meeting dashboard built with React and FastAPI. Meetings and follow-ups persist in SQLite. Hindsight provides long-term meeting memory through its official Python client, while Groq generates summaries and upcoming-meeting briefs using recalled context.

## How memory works

1. Saving notes retains the meeting record in the configured Hindsight memory bank.
2. Summarization recalls relevant past discussions, then gives those memories and the current notes to Groq.
3. Upcoming preparation runs Hindsight recall and reflect, then Groq turns that context and the agenda into a concise brief.
4. Generated summaries are saved with the meeting and retained back into Hindsight.

SQLite is the application record for notes and tasks; Hindsight is the cross-meeting memory system. Both are persisted in the Docker Compose setup. Each deployment should use a bank ID appropriate to its workspace. Add authentication and tenant-specific bank IDs before exposing the API to multiple customers.

## Security boundary

The API currently has no user authentication or per-user data isolation. Treat this as a trusted single-user hackathon demo. Do not expose it publicly without adding authentication and tenant-scoped storage (or placing it behind an authenticated access proxy). CORS is restricted to the configured frontend origin, but CORS is not authentication. Request fields have size limits, provider errors are sanitized in API responses, and credentials stay server-side.

## Requirements

- Python 3.11 or newer
- Node.js 20 or newer
- A Groq API key
- A running Hindsight server and its LLM provider key (needed by Hindsight's retain/reflect processing)

The frontend never receives provider credentials. Groq and Hindsight secrets are read by the backend or Hindsight service from environment variables.

## Local development

### 1. Configure the backend

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` and set `GROQ_API_KEY`, `HINDSIGHT_BASE_URL`, and `HINDSIGHT_BANK_ID`. Keep `.env` out of Git. Start the API:

```powershell
uvicorn app.main:app --reload --port 8000
```

The API docs are available at `http://localhost:8000/docs`.

### 2. Start Hindsight

Use the official Hindsight OSS Docker image. The local server needs an LLM key for its memory processing; this is separate from the Groq key used by this app to write summaries and briefings.

```powershell
docker run --rm -it -p 8888:8888 -p 9999:9999 `
  -e HINDSIGHT_API_LLM_API_KEY=your-provider-key `
  -e HINDSIGHT_API_LLM_MODEL=o3-mini `
  -v hindsight_data:/home/hindsight/.pg0 `
  images.hindsight.ai/hindsight:latest
```

Set `HINDSIGHT_API_KEY` in `backend/.env` only when your Hindsight endpoint requires bearer authentication. The Hindsight UI runs at `http://localhost:9999`.

### 3. Start the React frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to FastAPI on port 8000.

## Docker Compose

1. Copy `backend/.env.example` to `backend/.env` and set `GROQ_API_KEY`.
2. In the shell that will launch Compose, set `HINDSIGHT_API_LLM_API_KEY` to the key for the Hindsight server's configured LLM provider. Optionally set `HINDSIGHT_API_LLM_MODEL`.
3. Run:

```powershell
docker compose up --build
```

Open `http://localhost:8080`. Compose persists Hindsight data and the SQLite database in named volumes. For a server deployment, terminate TLS at a reverse proxy, configure a strong authentication layer, restrict network access to the Hindsight UI/API, and use managed secrets rather than committed environment files. Pin container images to reviewed versions for reproducible production releases.

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `GROQ_API_KEY` | Server-side key for Groq generation | — |
| `GROQ_MODEL` | Groq chat model | `llama-3.3-70b-versatile` |
| `HINDSIGHT_BASE_URL` | Hindsight API endpoint | `http://localhost:8888` |
| `HINDSIGHT_API_KEY` | Optional Hindsight bearer token | — |
| `HINDSIGHT_BANK_ID` | Durable memory bank for this deployment | `meeting-prep-agent` |
| `DATABASE_PATH` | SQLite file path | `./data/meetings.db` |
| `FRONTEND_ORIGIN` | Allowed browser origin for CORS | `http://localhost:5173` |

Hindsight's local container also reads `HINDSIGHT_API_LLM_API_KEY` and `HINDSIGHT_API_LLM_MODEL`; these configure Hindsight's own memory processing. They are not shipped to the browser.

## API overview

- `GET/POST /api/meetings`, `GET/PATCH/DELETE /api/meetings/{id}`
- `GET/POST /api/tasks`, `PATCH/DELETE /api/tasks/{id}`
- `POST /api/ai/summarize` — recall relevant history then generate and save a summary
- `POST /api/ai/briefing` — recall and reflect over memory then generate a meeting brief
- `POST /api/ai/ask` — answer a question grounded in recalled Hindsight memories
- `POST /api/memory/reflect` — ask Hindsight to synthesize across the memory bank
- `GET /api/memory/search?query=...` — retrieve actual Hindsight memories
- `GET /api/memory/status` — check the configured Hindsight service
- `GET /api/health`

## GitHub notes

Commit source, lockfiles, Dockerfiles, and `.env.example` files. Do not commit `.env`, provider keys, SQLite databases, `node_modules`, or generated build output. In GitHub Actions/deployment settings, inject `GROQ_API_KEY` and Hindsight credentials as repository or environment secrets.

## Official integration references

- [Hindsight Python client](https://hindsight.ai/oss/sdks/python)
- [Hindsight core operations](https://hindsight.ai/oss/developer/api/main-methods)
- [Hindsight Quickstart](https://hindsight.ai/oss/cookbook/recipes/quickstart)
- [Groq API Quickstart](https://console.groq.com/docs/quickstart)
