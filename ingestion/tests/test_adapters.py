from __future__ import annotations

import json
import httpx

from ingestion.normalizers import normalize_opportunity
from ingestion.sources import (
    AshbyAdapter,
    GenericCareersAdapter,
    GreenhouseAdapter,
    LeverAdapter,
    SourceConfig,
)
from ingestion.utils.http_client import RespectfulHttpClient


def _mock_transport(routes: dict[str, tuple[int, object]]) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        if url in routes:
            status_code, body = routes[url]
            if isinstance(body, str):
                return httpx.Response(status_code, text=body)
            return httpx.Response(status_code, json=body)
        return httpx.Response(404, json={"error": "Not found"})

    return httpx.MockTransport(handler)


def test_greenhouse_adapter_filters_india_and_parses_html_fields():
    url = "https://boards-api.greenhouse.io/v1/boards/razorpay/jobs?content=true"
    payload = {
        "jobs": [
            {
                "id": 1001,
                "title": "Software Engineering Intern",
                "company_name": "Razorpay",
                "location": {"name": "Bengaluru"},
                "absolute_url": "https://job-boards.greenhouse.io/razorpay/jobs/1001",
                "first_published": "2026-12-10T10:00:00Z",
                "content": (
                    "&lt;p&gt;Open to 2027 batch B.Tech CSE/IT students. "
                    "Skills: Python, SQL, PostgreSQL. Stipend: ₹45,000/month. "
                    "CGPA &gt;= 7.5&lt;/p&gt;"
                ),
            },
            {
                "id": 1002,
                "title": "Software Engineer",
                "company_name": "Razorpay",
                "location": {"name": "Singapore"},
                "absolute_url": "https://job-boards.greenhouse.io/razorpay/jobs/1002",
                "content": "<p>Singapore office role</p>",
            },
            {
                "id": 1003,
                "title": "Senior Principal Engineer",
                "company_name": "Razorpay",
                "location": {"name": "Bengaluru"},
                "absolute_url": "https://job-boards.greenhouse.io/razorpay/jobs/1003",
                "content": "<p>8+ years experience</p>",
            },
        ]
    }
    source = SourceConfig(
        name="Razorpay",
        slug="razorpay-gh",
        source_type="ATS_FEED",
        adapter_type="greenhouse",
        base_url="https://boards-api.greenhouse.io/v1/boards/razorpay/jobs",
        company_name="Razorpay",
        company_slug="razorpay",
        rate_limit_ms=0,
    )

    with RespectfulHttpClient(transport=_mock_transport({url: (200, payload)})) as client:
        raw_items = GreenhouseAdapter(client).fetch_listings(source)

    assert len(raw_items) == 2  # Singapore filtered out at source level
    normalized = [n for item in raw_items if (n := normalize_opportunity(item)) is not None]
    assert len(normalized) == 1  # Senior role filtered out by early-career classifier
    job = normalized[0]
    assert job.external_id == "1001"
    assert job.opportunity_type == "INTERNSHIP"
    assert job.stipend_min == 45000
    assert job.min_cgpa == 7.5
    assert job.eligible_degrees == ["B.Tech"]
    assert job.eligible_grad_years == [2027]
    assert set(job.skills) >= {"Python", "SQL", "PostgreSQL"}


def test_lever_adapter_parses_categories_workplace_and_lists():
    url = "https://api.lever.co/v0/postings/cred?mode=json"
    payload = [
        {
            "id": "lever-uuid-1",
            "text": "Backend Engineer - Fresher (SDE-1)",
            "country": "IN",
            "workplaceType": "hybrid",
            "createdAt": 1765000000000,
            "hostedUrl": "https://jobs.lever.co/cred/lever-uuid-1",
            "applyUrl": "https://jobs.lever.co/cred/lever-uuid-1/apply",
            "categories": {
                "commitment": "Full-time",
                "location": "Bengaluru, India",
            },
            "descriptionPlain": "Entry-level graduate role for 2026 batch B.E./B.Tech.",
            "lists": [
                {
                    "text": "Requirements",
                    "content": "<li>Strong Java, Go, Kafka and Redis fundamentals.</li>",
                }
            ],
        }
    ]
    source = SourceConfig(
        name="CRED",
        slug="cred-lever",
        source_type="ATS_FEED",
        adapter_type="lever",
        base_url="https://api.lever.co/v0/postings/cred",
        company_name="CRED",
        company_slug="cred",
        rate_limit_ms=0,
    )

    with RespectfulHttpClient(transport=_mock_transport({url: (200, payload)})) as client:
        raw_items = LeverAdapter(client).fetch_listings(source)

    assert len(raw_items) == 1
    job = normalize_opportunity(raw_items[0])
    assert job is not None
    assert job.opportunity_type == "FRESHER_JOB"
    assert job.work_mode == "HYBRID"
    assert job.apply_url == "https://jobs.lever.co/cred/lever-uuid-1/apply"
    assert job.eligible_grad_years == [2026]
    assert set(job.skills) >= {"Java", "Go", "Kafka", "Redis"}


def test_ashby_adapter_parses_compensation_and_remote_india():
    url = "https://api.ashbyhq.com/posting-api/job-board/commure?includeCompensation=true"
    payload = {
        "jobs": [
            {
                "id": "ashby-1",
                "title": "Product Engineering Intern",
                "location": "Gurugram, India",
                "employmentType": "Intern",
                "workplaceType": "Remote",
                "isRemote": True,
                "isListed": True,
                "jobUrl": "https://jobs.ashbyhq.com/commure/ashby-1",
                "applyUrl": "https://jobs.ashbyhq.com/commure/ashby-1/application",
                "publishedAt": "2026-12-11T08:00:00Z",
                "shouldDisplayCompensationOnJobPostings": True,
                "compensation": {"compensationTierSummary": "₹50,000 - ₹60,000 / mo"},
                "descriptionPlain": "Work with React, TypeScript, and Node.js. Open to 2027 batch.",
            },
            {
                "id": "ashby-hidden",
                "title": "Unlisted Intern",
                "location": "Bengaluru, India",
                "isListed": False,
                "jobUrl": "https://jobs.ashbyhq.com/commure/ashby-hidden",
            },
        ]
    }
    source = SourceConfig(
        name="Commure",
        slug="commure-ashby",
        source_type="ATS_FEED",
        adapter_type="ashby",
        base_url="https://api.ashbyhq.com/posting-api/job-board/commure",
        company_name="Commure",
        company_slug="commure",
        rate_limit_ms=0,
    )

    with RespectfulHttpClient(transport=_mock_transport({url: (200, payload)})) as client:
        raw_items = AshbyAdapter(client).fetch_listings(source)

    assert len(raw_items) == 1
    job = normalize_opportunity(raw_items[0])
    assert job is not None
    assert job.work_mode == "REMOTE"
    assert job.is_india_remote is True
    assert job.stipend_min == 50000
    assert job.stipend_max == 60000
    assert set(job.skills) >= {"React", "TypeScript", "Node.js"}


def test_generic_careers_adapter_supports_json_ld_selectors_and_playwright_renderer():
    careers_url = "https://careers.example.in/openings"
    json_ld_html = f"""
    <html>
      <head>
        <script type="application/ld+json">
          {json.dumps({
              "@context": "https://schema.org/",
              "@type": "JobPosting",
              "title": "Data Science Intern",
              "url": "/jobs/ds-intern",
              "employmentType": "INTERN",
              "jobLocation": {
                  "@type": "Place",
                  "address": {"addressLocality": "Pune", "addressCountry": "India"}
              },
              "description": "Python and Pandas role for B.Tech 2027 batch."
          })}
        </script>
      </head>
      <body></body>
    </html>
    """
    source_jsonld = SourceConfig(
        name="Example Careers",
        slug="example-careers",
        source_type="COMPANY_CAREERS",
        adapter_type="generic_careers",
        base_url=careers_url,
        company_name="Example India",
        company_slug="example-india",
        rate_limit_ms=0,
    )

    with RespectfulHttpClient(
        transport=_mock_transport({careers_url: (200, json_ld_html)})
    ) as client:
        items = GenericCareersAdapter(client).fetch_listings(source_jsonld)

    assert len(items) == 1
    assert items[0].canonical_url == "https://careers.example.in/jobs/ds-intern"
    assert items[0].location == "Pune, India"

    # Selector-based JS-rendered career page using mocked Playwright renderer
    class FakePlaywrightRenderer:
        def render_html(self, url: str, wait_selector: str | None = None) -> str:
            return """
            <div class="job-card">
              <h3 class="job-title">Associate Software Engineer (Fresher)</h3>
              <span class="location">Hyderabad, India</span>
              <span class="type">Full-time</span>
              <p class="description">MCA and B.Tech 2026 graduates with Docker and SQL.</p>
              <a href="/apply/ase-2026">Apply</a>
            </div>
            """

    source_js = SourceConfig(
        name="JS Careers",
        slug="js-careers",
        source_type="COMPANY_CAREERS",
        adapter_type="generic_careers",
        base_url="https://js-careers.example.in/",
        company_name="JS India",
        company_slug="js-india",
        rate_limit_ms=0,
        config={
            "render_js": True,
            "item_selector": ".job-card",
            "title_selector": ".job-title",
            "location_selector": ".location",
            "url_selector": "a[href]",
            "description_selector": ".description",
            "commitment_selector": ".type",
        },
    )

    with RespectfulHttpClient(transport=_mock_transport({})) as client:
        js_items = GenericCareersAdapter(
            client, renderer=FakePlaywrightRenderer()
        ).fetch_listings(source_js)

    assert len(js_items) == 1
    norm = normalize_opportunity(js_items[0])
    assert norm is not None
    assert norm.canonical_url == "https://js-careers.example.in/apply/ase-2026"
    assert set(norm.eligible_degrees) >= {"MCA", "B.Tech"}
    assert set(norm.skills) >= {"Docker", "SQL"}
