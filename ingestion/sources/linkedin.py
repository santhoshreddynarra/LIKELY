from __future__ import annotations

from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

from bs4 import BeautifulSoup

from ingestion.parsers.base import is_india_location, strip_html_tags
from ingestion.sources.base import RawOpportunity, SourceConfig
from ingestion.utils.http_client import RespectfulHttpClient, SourceAccessError

AUTH_WALL_MARKERS = (
    "/authwall",
    "sign in to view",
    "join linkedin",
    "security verification",
)


def _with_start_offset(base_url: str, start: int) -> str:
    parsed = urlparse(base_url)
    params = dict(parse_qsl(parsed.query, keep_blank_values=True))
    params["start"] = str(start)
    return urlunparse(
        (
            parsed.scheme,
            parsed.netloc,
            parsed.path,
            parsed.params,
            urlencode(params),
            "",
        )
    )


class LinkedInAdapter:
    """Adapter for permitted LinkedIn Jobs public endpoints/feeds with offset pagination."""

    adapter_type = "linkedin"

    def __init__(self, http_client: RespectfulHttpClient) -> None:
        self.http_client = http_client

    def fetch_listings(self, source: SourceConfig) -> list[RawOpportunity]:
        results: list[RawOpportunity] = []
        seen_ids: set[str] = set()
        page_size = int(source.config.get("page_size") or 25)
        start = 0

        while True:
            page_url = _with_start_offset(source.base_url, start)
            response = self.http_client.get(
                page_url,
                rate_limit_ms=source.rate_limit_ms,
                respect_robots_txt=source.respect_robots_txt,
            )

            lower_text = response.text.lower()
            if any(marker in lower_text for marker in AUTH_WALL_MARKERS):
                raise SourceAccessError(
                    f"LinkedIn returned an authwall/verification gate on '{page_url}'; refusing bypass"
                )

            soup = BeautifulSoup(response.text, "html.parser")
            cards = soup.select("li, .base-card, [data-entity-urn]")
            page_added = 0

            for card in cards:
                title_el = card.select_one(
                    ".base-search-card__title, h3, .job-card-list__title"
                )
                company_el = card.select_one(
                    ".base-search-card__subtitle, h4, .job-card-container__company-name"
                )
                loc_el = card.select_one(
                    ".job-search-card__location, .job-card-container__metadata-item"
                )
                link_el = card.select_one("a.base-card__full-link, a[href]")
                time_el = card.select_one("time[datetime]")

                title = strip_html_tags(title_el.get_text()) if title_el else ""
                company_name = (
                    strip_html_tags(company_el.get_text()) if company_el else ""
                )
                href = str(link_el.get("href") or "").strip() if link_el else ""
                if not title or not company_name or not href:
                    continue

                listing_url = urljoin("https://www.linkedin.com", href).split("?")[0]
                urn = str(card.get("data-entity-urn") or "").strip()
                external_id = urn.split(":")[-1] if urn else listing_url.rstrip("/").split("/")[-1]
                if not external_id or external_id in seen_ids:
                    continue

                location = (
                    strip_html_tags(loc_el.get_text()) if loc_el else "India"
                ) or "India"
                if source.india_only and not is_india_location(location, title):
                    continue

                seen_ids.add(external_id)
                page_added += 1
                results.append(
                    RawOpportunity(
                        external_id=external_id,
                        source_slug=source.slug,
                        title=title,
                        company_name=company_name,
                        apply_url=listing_url,
                        canonical_url=listing_url,
                        source_url=listing_url,
                        source_platform="LinkedIn",
                        location=location,
                        description=f"{title} at {company_name} ({location})",
                        early_career_only=source.early_career_only,
                        posted_at_iso=str(time_el["datetime"])
                        if time_el and time_el.get("datetime")
                        else None,
                    )
                )

            if page_added == 0:
                break
            start += page_size

        return results
