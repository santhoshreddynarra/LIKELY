from __future__ import annotations

import pytest

from ingestion.normalizers import normalize_opportunity
from ingestion.sources.base import RawOpportunity
from ingestion.sources.policy import (
    is_disallowed_job_board_url,
    is_permitted_final_job_url,
)
from ingestion.sources.registry import APPROVED_SOURCE_ADAPTERS


@pytest.mark.parametrize(
    "disallowed_url",
    [
        "https://in.indeed.com/viewjob?jk=abc123",
        "https://www.indeed.com/jobs?q=sde",
        "https://wellfound.com/jobs/12345",
        "https://angel.co/company/acme/jobs/1",
        "https://internshala.com/internship/detail/backend-intern",
        "https://www.naukri.com/job-listings-software-engineer-123",
        "https://www.glassdoor.co.in/job-listing/software-engineer-123",
        "https://cutshort.io/job/software-engineer",
        "https://www.instahyre.com/job-123",
        "https://www.foundit.in/job/123",
        "https://www.google.com/search?q=jobs",
        "https://serpapi.com/search.json?engine=google_jobs",
    ],
)
def test_disallowed_job_boards_and_aggregators_are_rejected(disallowed_url: str):
    assert is_disallowed_job_board_url(disallowed_url) is True
    assert is_permitted_final_job_url(disallowed_url) is False

    raw = RawOpportunity(
        external_id="ext-blocked-1",
        source_slug="test-source",
        title="Software Engineer Intern",
        company_name="Acme India",
        apply_url=disallowed_url,
        canonical_url=disallowed_url,
        location="Bengaluru, India",
        description="Python and SQL internship.",
    )
    assert normalize_opportunity(raw) is None


@pytest.mark.parametrize(
    "permitted_url",
    [
        "https://www.linkedin.com/jobs/view/40123456/",
        "https://boards.greenhouse.io/razorpay/jobs/123",
        "https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/Bengaluru/SWE_R1",
        "https://careers.zerodha.com/jobs/backend-intern",
    ],
)
def test_permitted_company_career_portals_and_linkedin_are_accepted(permitted_url: str):
    assert is_disallowed_job_board_url(permitted_url) is False
    assert is_permitted_final_job_url(permitted_url) is True

    raw = RawOpportunity(
        external_id="ext-ok-1",
        source_slug="test-source",
        title="Software Engineer Intern",
        company_name="Razorpay",
        apply_url=permitted_url,
        canonical_url=permitted_url,
        location="Bengaluru, India",
        description="Python and SQL internship.",
    )
    normalized = normalize_opportunity(raw)
    assert normalized is not None
    payload = normalized.to_api_dict()
    assert payload["sourceType"] in {"JOB_BOARD", "ATS_FEED", "COMPANY_CAREERS"}
    assert payload["sourceName"]
    assert payload["sourceUrl"]
    assert payload["originalApplicationUrl"] == permitted_url
    assert payload["companyName"] == "Razorpay"
    assert payload["externalJobId"] == "ext-ok-1"


def test_wellfound_and_other_aggregators_are_not_in_approved_adapters():
    for disallowed in ("wellfound", "indeed", "internshala", "naukri", "glassdoor"):
        assert disallowed not in APPROVED_SOURCE_ADAPTERS
