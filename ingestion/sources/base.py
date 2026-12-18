from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol


@dataclass(slots=True)
class RawOpportunity:
    """Raw opportunity payload emitted by a future ingestion source connector."""

    external_id: str
    source_slug: str
    title: str
    company_name: str
    apply_url: str
    canonical_url: str
    location: str
    description: str
    compensation_text: str | None = None
    eligibility_text: str | None = None
    raw_skills: list[str] = field(default_factory=list)
    posted_at_iso: str | None = None
    deadline_at_iso: str | None = None


class OpportunitySource(Protocol):
    """Protocol implemented by every future source connector."""

    slug: str

    def fetch_recent(self) -> list[RawOpportunity]:
        ...
