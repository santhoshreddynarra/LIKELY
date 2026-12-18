from ingestion.normalizers import normalize_opportunity
from ingestion.sources import RawOpportunity


def test_normalize_internship_extracts_indian_eligibility_and_stipend():
    raw = RawOpportunity(
        external_id="job-101",
        source_slug="company-careers",
        title="Backend Engineering <b>Intern</b>",
        company_name="Acme India",
        apply_url="https://example.invalid/apply/101",
        canonical_url="https://example.invalid/jobs/101",
        location="Bengaluru (Hybrid)",
        description="<p>Build APIs for 2026 and 2027 B.Tech CSE and ECE students.</p>",
        compensation_text="₹35,000 - ₹45,000 per month",
        eligibility_text="Minimum CGPA: 7.5 required. Open to CSE, IT, ECE.",
        raw_skills=["Python", "PostgreSQL", "python"],
    )

    normalized = normalize_opportunity(raw)

    assert normalized.opportunity_type == "INTERNSHIP"
    assert normalized.work_mode == "HYBRID"
    assert normalized.is_india_remote is False
    assert normalized.stipend_min == 35000
    assert normalized.stipend_max == 45000
    assert normalized.min_cgpa == 7.5
    assert normalized.eligible_grad_years == [2026, 2027]
    assert normalized.eligible_branches == ["CSE", "IT", "ECE"]
    assert normalized.skills == ["Python", "PostgreSQL"]


def test_normalize_fresher_remote_role_extracts_lpa():
    raw = RawOpportunity(
        external_id="job-202",
        source_slug="ats-feed",
        title="Software Engineer - Fresher",
        company_name="Cloud India",
        apply_url="https://example.invalid/apply/202",
        canonical_url="https://example.invalid/jobs/202",
        location="Remote, India",
        description="Entry-level backend role for 2025 graduates.",
        compensation_text="8.5 - 12 LPA",
        raw_skills=["TypeScript", "Node.js"],
    )

    normalized = normalize_opportunity(raw)

    assert normalized.opportunity_type == "FRESHER_JOB"
    assert normalized.work_mode == "REMOTE"
    assert normalized.is_india_remote is True
    assert normalized.ctc_min_lpa == 8.5
    assert normalized.ctc_max_lpa == 12.0
    assert normalized.eligible_grad_years == [2025]
