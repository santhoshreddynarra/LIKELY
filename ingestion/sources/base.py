from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass(slots=True)
class SourceConfig:
    """Configurable source registry entry."""

    name: str
    slug: str
    source_type: str
    adapter_type: str
    base_url: str
    company_name: str
    company_slug: str
    company_website_url: str | None = None
    is_active: bool = True
    rate_limit_ms: int = 1000
    respect_robots_txt: bool = True
    india_only: bool = True
    early_career_only: bool = True
    config: dict[str, Any] = field(default_factory=dict)

    def to_sync_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "slug": self.slug,
            "sourceType": self.source_type,
            "adapterType": self.adapter_type,
            "baseUrl": self.base_url,
            "isActive": self.is_active,
            "rateLimitMs": self.rate_limit_ms,
            "respectRobotsTxt": self.respect_robots_txt,
            "config": {
                **self.config,
                "indiaOnly": self.india_only,
                "earlyCareerOnly": self.early_career_only,
            },
        }


@dataclass(slots=True)
class RawOpportunity:
    """Raw opportunity payload emitted by any source adapter."""

    external_id: str
    source_slug: str
    title: str
    company_name: str
    apply_url: str
    canonical_url: str
    location: str
    description: str
    company_slug: str | None = None
    company_website_url: str | None = None
    source_url: str | None = None
    source_platform: str | None = None
    source_type: str | None = None
    source_name: str | None = None
    employment_type: str | None = None
    workplace_type: str | None = None
    is_remote: bool | None = None
    early_career_only: bool = True
    is_accepting_applications: bool = True
    compensation_text: str | None = None
    eligibility_text: str | None = None
    raw_skills: list[str] = field(default_factory=list)
    posted_at_iso: str | None = None
    deadline_at_iso: str | None = None


class SourceAdapter(Protocol):
    """Protocol implemented by every ATS / career-page source adapter."""

    adapter_type: str

    def fetch_listings(self, source: SourceConfig) -> list[RawOpportunity]:
        ...
