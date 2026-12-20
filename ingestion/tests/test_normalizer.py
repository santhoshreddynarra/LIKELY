from datetime import datetime, timedelta, timezone

from ingestion.normalizers import normalize_opportunity
from ingestion.sources import RawOpportunity


def test_normalize_internship_extracts_indian_eligibility_and_stipend():
    raw = RawOpportunity(
        external_id="job-101",
        source_slug="company-careers",
        title="Backend Engineering <b>Intern</b>",
        company_name="Acme India",
        apply_url="https://careers.acme.in/apply/101",
        canonical_url="https://careers.acme.in/jobs/101/?utm_source=linkedin",
        source_url="https://careers.acme.in/jobs/101/?utm_source=linkedin",
        source_platform="Company Website",
        location="Bengaluru (Hybrid)",
        description=(
            "<p>Build Python and PostgreSQL APIs for 2026 and 2027 B.Tech "
            "CSE and ECE students. No active backlogs.</p>"
        ),
        compensation_text="₹35,000 - ₹45,000 per month",
        eligibility_text="Minimum CGPA: 7.5 required. Open to CSE, IT, ECE.",
        raw_skills=["Python", "PostgreSQL", "python"],
    )

    normalized = normalize_opportunity(raw)
    assert normalized is not None

    assert normalized.opportunity_type == "INTERNSHIP"
    assert normalized.work_mode == "HYBRID"
    assert normalized.is_india_remote is False
    assert normalized.stipend_min == 35000
    assert normalized.stipend_max == 45000
    assert normalized.min_cgpa == 7.5
    assert normalized.max_active_backlogs == 0
    assert normalized.eligible_degrees == ["B.Tech"]
    assert normalized.eligible_grad_years == [2026, 2027]
    assert normalized.eligible_branches == ["CSE", "IT", "ECE"]
    assert normalized.skills == ["Python", "PostgreSQL"]
    assert normalized.canonical_url == "https://careers.acme.in/jobs/101"
    assert normalized.apply_url == "https://careers.acme.in/apply/101"
    assert normalized.source_url == "https://careers.acme.in/jobs/101"
    assert normalized.source_platform == "Company Website"
    assert len(normalized.content_hash) == 64


def test_normalize_fresher_remote_role_extracts_lpa_and_filters_senior():
    raw = RawOpportunity(
        external_id="job-202",
        source_slug="ats-feed",
        title="Software Engineer - Fresher",
        company_name="Cloud India",
        apply_url="https://careers.cloudindia.in/apply/202",
        canonical_url="https://careers.cloudindia.in/jobs/202",
        location="Remote, India",
        description="Entry-level backend role for 2025 graduates using TypeScript and Node.js.",
        compensation_text="8.5 - 12 LPA",
        raw_skills=["TypeScript", "Node.js"],
    )

    normalized = normalize_opportunity(raw)
    assert normalized is not None

    assert normalized.opportunity_type == "FRESHER_JOB"
    assert normalized.work_mode == "REMOTE"
    assert normalized.is_india_remote is True
    assert normalized.ctc_min_lpa == 8.5
    assert normalized.ctc_max_lpa == 12.0
    assert normalized.eligible_grad_years == [2025]

    senior_raw = RawOpportunity(
        external_id="job-999",
        source_slug="ats-feed",
        title="Senior Staff Engineer",
        company_name="Cloud India",
        apply_url="https://careers.cloudindia.in/apply/999",
        canonical_url="https://careers.cloudindia.in/jobs/999",
        location="Bengaluru, India",
        description="7+ years experience building distributed systems.",
    )
    assert normalize_opportunity(senior_raw) is None


def test_normalize_rejects_placeholder_urls_closed_and_expired_jobs():
    placeholder = RawOpportunity(
        external_id="job-bad-url",
        source_slug="greenhouse",
        title="Software Engineer Intern",
        company_name="Razorpay",
        apply_url="https://example.invalid/apply/bad",
        canonical_url="https://example.invalid/jobs/bad",
        location="Bengaluru, India",
        description="Python and SQL internship.",
    )
    assert normalize_opportunity(placeholder) is None

    closed = RawOpportunity(
        external_id="job-closed",
        source_slug="greenhouse",
        title="Software Engineer Intern",
        company_name="Razorpay",
        apply_url="https://boards.greenhouse.io/razorpay/jobs/1",
        canonical_url="https://boards.greenhouse.io/razorpay/jobs/1",
        location="Bengaluru, India",
        description="Python and SQL internship.",
        is_accepting_applications=False,
    )
    assert normalize_opportunity(closed) is None

    expired = RawOpportunity(
        external_id="job-expired",
        source_slug="greenhouse",
        title="Software Engineer Intern",
        company_name="Razorpay",
        apply_url="https://boards.greenhouse.io/razorpay/jobs/2",
        canonical_url="https://boards.greenhouse.io/razorpay/jobs/2",
        location="Bengaluru, India",
        description="Python and SQL internship.",
        deadline_at_iso=(datetime.now(timezone.utc) - timedelta(days=1)).isoformat(),
    )
    assert normalize_opportunity(expired) is None


def test_normalize_extracts_qa_sdet_and_devops_skills():
    raw = RawOpportunity(
        external_id="job-sdet-1",
        source_slug="razorpay-greenhouse",
        title="SDET - Automation QA Engineer (Fresher)",
        company_name="Razorpay",
        apply_url="https://boards.greenhouse.io/razorpay/jobs/303",
        canonical_url="https://boards.greenhouse.io/razorpay/jobs/303",
        source_platform="Greenhouse",
        location="Bengaluru, India",
        description=(
            "Build automated tests using Playwright, Selenium, and Cypress, "
            "and manage CI/CD pipelines with Terraform and Docker."
        ),
    )
    normalized = normalize_opportunity(raw)
    assert normalized is not None
    assert normalized.opportunity_type == "FRESHER_JOB"
    assert set(normalized.skills) >= {"Playwright", "Selenium", "Cypress", "CI/CD", "Terraform", "Docker"}
