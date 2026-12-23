from __future__ import annotations

import json
import os
from pathlib import Path

from ingestion.sources.ashby import AshbyAdapter
from ingestion.sources.base import SourceAdapter, SourceConfig
from ingestion.sources.generic_careers import GenericCareersAdapter
from ingestion.sources.greenhouse import GreenhouseAdapter
from ingestion.sources.lever import LeverAdapter
from ingestion.sources.linkedin import LinkedInAdapter
from ingestion.sources.serpapi_google_jobs import SerpApiGoogleJobsAdapter
from ingestion.sources.workday import WorkdayAdapter
from ingestion.utils.http_client import HtmlRenderer, RespectfulHttpClient

# Strict Final Job Source Policy: ONLY Official company career portals (direct or ATS)
# and LinkedIn Jobs. SerpApi Google Jobs is permitted strictly as a discovery mechanism
# whose outputs must resolve to LinkedIn Jobs or an official company career portal.
APPROVED_SOURCE_ADAPTERS: frozenset[str] = frozenset(
    {
        "greenhouse",
        "workday",
        "linkedin",
        "generic_careers",
        "company_careers",
        "serpapi_google_jobs",
    }
)

DEFAULT_REGISTRY_PATH = (
    Path(__file__).resolve().parent.parent / "config" / "sources.json"
)


def load_source_registry(
    registry_path: Path | None = None,
) -> list[SourceConfig]:
    """Load and parse configurable company career sources from JSON."""
    env_override = os.getenv("LIKELY_SOURCES_REGISTRY", "").strip()
    resolved_path = registry_path or (
        Path(env_override) if env_override else DEFAULT_REGISTRY_PATH
    )
    data = json.loads(resolved_path.read_text(encoding="utf-8"))
    raw_sources = data.get("sources", [])
    return [
        SourceConfig(
            name=item["name"],
            slug=item["slug"],
            source_type=item["source_type"],
            adapter_type=item["adapter_type"],
            base_url=item["base_url"],
            company_name=item["company_name"],
            company_slug=item["company_slug"],
            company_website_url=item.get("company_website_url"),
            is_active=bool(item.get("is_active", True)),
            rate_limit_ms=int(item.get("rate_limit_ms", 1000)),
            respect_robots_txt=bool(item.get("respect_robots_txt", True)),
            india_only=bool(item.get("india_only", True)),
            early_career_only=bool(item.get("early_career_only", True)),
            config=dict(item.get("config") or {}),
        )
        for item in raw_sources
    ]


def build_adapters(
    http_client: RespectfulHttpClient,
    renderer: HtmlRenderer | None = None,
) -> dict[str, SourceAdapter]:
    """Instantiate modular source adapters keyed by approved adapter_type."""
    company_careers = GenericCareersAdapter(http_client, renderer=renderer)
    return {
        "greenhouse": GreenhouseAdapter(http_client),
        "workday": WorkdayAdapter(http_client),
        "linkedin": LinkedInAdapter(http_client),
        "generic_careers": company_careers,
        "company_careers": company_careers,
        "serpapi_google_jobs": SerpApiGoogleJobsAdapter(http_client),
    }
