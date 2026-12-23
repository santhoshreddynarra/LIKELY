# Likely — n8n + SerpApi Automated Job Ingestion

This directory contains the production-ready importable n8n workflow for **Likely - Automated Job Ingestion**.

## Strict Source Policy

- **Discovery**: SerpApi Google Jobs (`engine=google_jobs`, `gl=in`).
- **Accepted Final Sources Only**:
  1. Official company career portals (including company-hosted Greenhouse, Workday, Lever, Ashby, or direct company career domains).
  2. LinkedIn Jobs (`linkedin.com/jobs/...`).
- **Rejected**: Indeed, Wellfound, Naukri, Internshala, Glassdoor, Cutshort, Instahyre, Foundit, Google/SerpApi links, and all other third-party job boards/aggregators.

## Required Environment Variables in n8n

Configure these environment variables in your n8n instance (never commit secrets):

- `LIKELY_API_URL` — `https://likely-backend-2bhl.onrender.com/api` (or `http://localhost:4000/api` for local testing)
- `INGESTION_API_KEY` — Must match `INGESTION_API_KEY` on the Likely Node.js backend
- `SERPAPI_API_KEY` — Your SerpApi API key for Google Jobs discovery

## How to Import & Activate in n8n

1. Open your n8n workspace (**Workflows → Import from File**).
2. Select `automation/n8n/likely-automated-job-ingestion.json`.
3. Confirm the workflow name is **Likely - Automated Job Ingestion**.
4. Ensure `LIKELY_API_URL`, `INGESTION_API_KEY`, and `SERPAPI_API_KEY` are set in n8n's environment.
5. Click **Execute Workflow** (via **Manual Execution**) to verify the first run:
   - `Sync Approved Source` registers `serpapi-google-jobs-india`.
   - `SerpApi Google Jobs Search` queries India-wide internship & fresher software roles.
   - `Validate Sources & Normalize` filters out disallowed job boards, classifies `INTERNSHIP` vs `FRESHER_JOB`, deduplicates, and computes `contentHash`.
   - `Batch Ingest to Likely API` persists verified jobs to PostgreSQL via `POST /api/v1/ingestion/ingest`.
   - `Heartbeat Complete` reports status to `POST /api/v1/ingestion/heartbeat`.
6. Toggle **Active** on the workflow to enable the **Every 6 Hours** schedule.
