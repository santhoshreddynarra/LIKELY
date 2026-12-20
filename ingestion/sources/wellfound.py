from __future__ import annotations

import hashlib
import json
from typing import Any
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from ingestion.parsers.base import is_india_location, strip_html_tags
from ingestion.sources.base import RawOpportunity, SourceConfig
from ingestion.utils.http_client import RespectfulHttpClient, SourceAccessError

CHALLENGE_MARKERS = (
    "challenge-platform",
    "cf-turnstile",
    "just a moment",
    "enable javascript and cookies to continue",
)


def _extract_next_data_jobs(soup: BeautifulSoup) -> tuple[list[dict[str, Any]], str | None]:
    script = soup.find("script", id="__NEXT_DATA__")
    if not script:
        return [], None
    raw = script.string or script.get_text()
    if not raw or not raw.strip():
        return [], None
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return [], None

    jobs: list[dict[str, Any]] = []
    next_cursor: str | None = None

    def walk(node: Any) -> None:
        nonlocal next_cursor
        if isinstance(node, list):
            for entry in node:
                walk(entry)
        elif isinstance(node, dict):
            if (
                "title" in node
                and ("slug" in node or "id" in node)
                and ("company" in node or "startup" in node or "locationNames" in node)
            ):
                jobs.append(node)
            if isinstance(node.get("endCursor"), str) and node.get("hasNextPage") is True:
                next_cursor = node["endCursor"]
            for val in node.values():
                if isinstance(val, (dict, list)):
                    walk(val)

    walk(data)
    return jobs, next_cursor


class WellfoundAdapter:
    """Adapter for Wellfound public role listings with pagination and anti-bot guard."""

    adapter_type = "wellfound"

    def __init__(self, http_client: RespectfulHttpClient) -> None:
        self.http_client = http_client

    def fetch_listings(self, source: SourceConfig) -> list[RawOpportunity]:
        results: list[RawOpportunity] = []
        seen_ids: set[str] = set()
        page_url: str | None = source.base_url
        visited_pages: set[str] = set()

        while page_url and page_url not in visited_pages:
            visited_pages.add(page_url)
            response = self.http_client.get(
                page_url,
                rate_limit_ms=source.rate_limit_ms,
                respect_robots_txt=source.respect_robots_txt,
            )
            html_lower = response.text.lower()
            if any(marker in html_lower for marker in CHALLENGE_MARKERS):
                raise SourceAccessError(
                    f"Wellfound returned an anti-bot/Cloudflare challenge for '{page_url}'; refusing bypass"
                )

            soup = BeautifulSoup(response.text, "html.parser")
            jobs, _next_cursor = _extract_next_data_jobs(soup)

            for item in jobs:
                title = str(item.get("title") or "").strip()
                raw_id = str(item.get("id") or item.get("slug") or "").strip()
                if not title or not raw_id:
                    continue

                company_obj = item.get("company") or item.get("startup") or {}
                company_name = (
                    str(company_obj.get("name") or source.company_name).strip()
                    if isinstance(company_obj, dict)
                    else source.company_name
                )
                slug = str(item.get("slug") or raw_id).strip()
                rel_path = str(item.get("url") or f"/jobs/{slug}").strip()
                listing_url = urljoin("https://wellfound.com", rel_path)
                apply_url = str(item.get("applyUrl") or listing_url).strip()

                locs = item.get("locationNames") or item.get("locations") or []
                if isinstance(locs, list):
                    location = ", ".join(str(x).strip() for x in locs if x) or "India"
                else:
                    location = str(locs or "India").strip()

                description = (
                    strip_html_tags(str(item.get("description") or "")) or title
                )
                if source.india_only and not is_india_location(location, description):
                    continue

                ext_id = hashlib.sha256(f"wellfound|{raw_id}".encode("utf-8")).hexdigest()[:24]
                if ext_id in seen_ids:
                    continue
                seen_ids.add(ext_id)

                results.append(
                    RawOpportunity(
                        external_id=ext_id,
                        source_slug=source.slug,
                        title=title,
                        company_name=company_name,
                        apply_url=apply_url,
                        canonical_url=listing_url,
                        source_url=listing_url,
                        source_platform="Wellfound",
                        location=location,
                        description=description,
                        employment_type=str(item.get("jobType") or "").strip() or None,
                        is_remote=bool(item.get("remote"))
                        if item.get("remote") is not None
                        else None,
                        early_career_only=source.early_career_only,
                        compensation_text=str(item.get("compensation") or "").strip()
                        or None,
                    )
                )

            next_link = soup.find("a", attrs={"rel": "next"})
            if next_link and next_link.get("href"):
                page_url = urljoin(page_url, str(next_link["href"]).strip())
            else:
                page_url = None

        return results
