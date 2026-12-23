from __future__ import annotations

import json
import httpx
import pytest

from ingestion.normalizers import normalize_opportunity
from ingestion.sources import (
    AshbyAdapter,
    GenericCareersAdapter,
    GreenhouseAdapter,
    LeverAdapter,
    LinkedInAdapter,
    SerpApiGoogleJobsAdapter,
    SourceConfig,
    WorkdayAdapter,
)
from ingestion.utils.http_client import RespectfulHttpClient, SourceAccessError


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


def test_workday_adapter_paginates_all_pages_and_fetches_details():
    def workday_handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        if url == "https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/Careers/jobs":
            payload = json.loads(request.content.decode("utf-8"))
            offset = payload.get("offset", 0)
            if offset == 0:
                return httpx.Response(
                    200,
                    json={
                        "total": 2,
                        "jobPostings": [
                            {
                                "title": "Software Engineering Intern",
                                "externalPath": "/job/Bengaluru/SWE-Intern_R1",
                                "locationsText": "Bengaluru, India",
                                "postedOn": "Posted Today",
                            }
                        ],
                    },
                )
            return httpx.Response(
                200,
                json={
                    "total": 2,
                    "jobPostings": [
                        {
                            "title": "Cloud DevOps Engineer (Fresher)",
                            "externalPath": "/job/Hyderabad/DevOps_R2",
                            "locationsText": "Hyderabad, India",
                            "postedOn": "Posted 2 Days Ago",
                        }
                    ],
                },
            )
        if url.endswith("/job/Bengaluru/SWE-Intern_R1"):
            return httpx.Response(
                200,
                json={
                    "jobPostingInfo": {
                        "id": "R1",
                        "title": "Software Engineering Intern",
                        "externalUrl": "https://acme.wd5.myworkdayjobs.com/en-US/Careers/job/Bengaluru/SWE-Intern_R1",
                        "jobDescription": "<p>Python and TypeScript internship for 2026 B.Tech.</p>",
                        "location": "Bengaluru, India",
                    }
                },
            )
        if url.endswith("/job/Hyderabad/DevOps_R2"):
            return httpx.Response(
                200,
                json={
                    "jobPostingInfo": {
                        "id": "R2",
                        "title": "Cloud DevOps Engineer (Fresher)",
                        "externalUrl": "https://acme.wd5.myworkdayjobs.com/en-US/Careers/job/Hyderabad/DevOps_R2",
                        "jobDescription": "<p>Docker, Kubernetes, and Terraform.</p>",
                        "location": "Hyderabad, India",
                    }
                },
            )
        return httpx.Response(404, json={"error": "Not found"})

    source = SourceConfig(
        name="Acme Workday",
        slug="acme-workday",
        source_type="ATS_FEED",
        adapter_type="workday",
        base_url="https://acme.wd5.myworkdayjobs.com/Careers",
        company_name="Acme India",
        company_slug="acme-india",
        rate_limit_ms=0,
        config={"tenant": "acme", "site": "Careers", "page_size": 1, "india_only": True},
    )

    with RespectfulHttpClient(transport=httpx.MockTransport(workday_handler)) as client:
        items = WorkdayAdapter(client).fetch_listings(source)

    assert len(items) == 2
    assert items[0].external_id == "/job/Bengaluru/SWE-Intern_R1"
    assert items[0].source_platform == "Workday"
    assert items[1].external_id == "/job/Hyderabad/DevOps_R2"
    assert "Terraform" in items[1].description


def test_serpapi_google_jobs_discovery_selects_company_or_linkedin_and_rejects_aggregators():
    routes = {
        "https://serpapi.com/search.json?engine=google_jobs&q=Software+Intern+India&location=India&gl=in&hl=en&api_key=test-key": (
            200,
            {
                "jobs_results": [
                    {
                        "job_id": "serp-1",
                        "title": "Software Engineering Intern",
                        "company_name": "Razorpay",
                        "location": "Bengaluru, India",
                        "description": "Python and TypeScript backend internship.",
                        "detected_extensions": {"schedule_type": "Internship"},
                        "apply_options": [
                            {"title": "Indeed", "link": "https://in.indeed.com/viewjob?jk=1"},
                            {"title": "Razorpay Careers", "link": "https://boards.greenhouse.io/razorpay/jobs/123"},
                        ],
                    },
                    {
                        "job_id": "serp-2",
                        "title": "Graduate Software Engineer (Fresher)",
                        "company_name": "Cloud India",
                        "location": "Hyderabad, India",
                        "description": "Full-time entry-level role.",
                        "apply_options": [
                            {"title": "Naukri", "link": "https://www.naukri.com/job-listings-1"},
                            {"title": "LinkedIn", "link": "https://www.linkedin.com/jobs/view/999001/"},
                        ],
                    },
                    {
                        "job_id": "serp-3",
                        "title": "Frontend Intern (Rejected Aggregator Only)",
                        "company_name": "Some Startup",
                        "location": "Remote, India",
                        "description": "React internship.",
                        "apply_options": [
                            {"title": "Wellfound", "link": "https://wellfound.com/jobs/123"},
                            {"title": "Internshala", "link": "https://internshala.com/internship/detail/123"},
                            {"title": "Glassdoor", "link": "https://www.glassdoor.co.in/job-listing/123"},
                        ],
                    },
                ]
            },
        )
    }

    source = SourceConfig(
        name="SerpApi Google Jobs Discovery",
        slug="serpapi-india",
        source_type="COMPANY_CAREERS",
        adapter_type="serpapi_google_jobs",
        base_url="https://serpapi.com/search.json",
        company_name="Various",
        company_slug="various",
        rate_limit_ms=0,
        respect_robots_txt=False,
        config={"api_key": "test-key", "query": "Software Intern India"},
    )

    with RespectfulHttpClient(transport=_mock_transport(routes)) as client:
        items = SerpApiGoogleJobsAdapter(client).fetch_listings(source)

    assert len(items) == 2
    assert items[0].external_id == "serp-1"
    assert items[0].apply_url == "https://boards.greenhouse.io/razorpay/jobs/123"
    assert items[0].source_name == "Greenhouse"
    assert items[1].external_id == "serp-2"
    assert items[1].apply_url == "https://www.linkedin.com/jobs/view/999001/"
    assert items[1].source_name == "LinkedIn Jobs"


def test_linkedin_adapter_paginates_and_fails_closed_on_authwall():
    routes = {
        "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?start=0": (
            200,
            """
            <li>
              <div class="base-card" data-entity-urn="urn:li:jobPosting:1001">
                <a class="base-card__full-link" href="https://www.linkedin.com/jobs/view/1001/">View</a>
                <h3 class="base-search-card__title">AI/ML Intern</h3>
                <h4 class="base-search-card__subtitle">DataCorp India</h4>
                <span class="job-search-card__location">Bengaluru, India</span>
              </div>
            </li>
            """,
        ),
        "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?start=1": (
            200,
            "",
        ),
    }

    source = SourceConfig(
        name="LinkedIn India",
        slug="linkedin-india",
        source_type="JOB_BOARD",
        adapter_type="linkedin",
        base_url="https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search",
        company_name="LinkedIn",
        company_slug="linkedin",
        rate_limit_ms=0,
        respect_robots_txt=False,
        config={"keywords": "software", "location": "India", "page_size": 1},
    )

    with RespectfulHttpClient(transport=_mock_transport(routes)) as client:
        items = LinkedInAdapter(client).fetch_listings(source)

    assert len(items) == 1
    assert items[0].external_id == "1001"
    assert items[0].source_platform == "LinkedIn"

    authwall_routes = {
        "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?start=0": (
            200,
            "<html><form action='/uas/login'>Sign in to view</form></html>",
        )
    }
    with RespectfulHttpClient(transport=_mock_transport(authwall_routes)) as client:
        with pytest.raises(SourceAccessError):
            LinkedInAdapter(client).fetch_listings(source)


def test_generic_careers_adapter_follows_rel_next_pagination():
    routes = {
        "https://careers.acme.in/jobs": (
            200,
            """
            <div class="job-card">
              <h3 class="job-title">QA Engineer Intern</h3>
              <span class="location">Pune, India</span>
              <a href="/jobs/qa-1">Apply</a>
            </div>
            <a rel="next" href="/jobs?page=2">Next</a>
            """,
        ),
        "https://careers.acme.in/jobs?page=2": (
            200,
            """
            <div class="job-card">
              <h3 class="job-title">Full Stack Engineer (Fresher)</h3>
              <span class="location">Bengaluru, India</span>
              <a href="/jobs/fs-2">Apply</a>
            </div>
            """,
        ),
    }

    source = SourceConfig(
        name="Acme Careers",
        slug="acme-careers",
        source_type="COMPANY_CAREERS",
        adapter_type="generic_careers",
        base_url="https://careers.acme.in/jobs",
        company_name="Acme India",
        company_slug="acme-india",
        rate_limit_ms=0,
        config={
            "item_selector": ".job-card",
            "title_selector": ".job-title",
            "location_selector": ".location",
            "url_selector": "a[href]",
        },
    )

    with RespectfulHttpClient(transport=_mock_transport(routes)) as client:
        items = GenericCareersAdapter(client).fetch_listings(source)

    assert len(items) == 2
    assert items[0].source_platform == "Company Website"
    assert items[1].canonical_url == "https://careers.acme.in/jobs/fs-2"
