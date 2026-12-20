from __future__ import annotations

from typing import Any
from urllib.parse import urlparse

from ingestion.parsers.base import is_india_location, strip_html_tags
from ingestion.sources.base import RawOpportunity, SourceConfig
from ingestion.utils.http_client import RespectfulHttpClient


def _build_cxs_endpoints(source: SourceConfig) -> tuple[str, str]:
    """Derive Workday CXS jobs API URL and public site root from base_url or config."""
    explicit_api = str(source.config.get("cxs_api_url") or "").strip()
    if explicit_api:
        parsed = urlparse(explicit_api)
        site_root = f"{parsed.scheme}://{parsed.netloc}"
        return explicit_api, site_root

    parsed = urlparse(source.base_url.strip())
    if "/wday/cxs/" in parsed.path:
        site_root = f"{parsed.scheme}://{parsed.netloc}"
        return source.base_url.strip(), site_root

    tenant = str(source.config.get("tenant") or "").strip()
    site_id = str(source.config.get("site_id") or "").strip()
    if not tenant:
        tenant = parsed.netloc.split(".")[0]
    if not site_id:
        path_parts = [p for p in parsed.path.split("/") if p]
        # Skip locale prefixes like en-US
        non_locale = [p for p in path_parts if "-" not in p or len(p) > 5]
        site_id = non_locale[0] if non_locale else "External"

    site_root = f"{parsed.scheme}://{parsed.netloc}"
    return f"{site_root}/wday/cxs/{tenant}/{site_id}/jobs", site_root


class WorkdayAdapter:
    """Adapter for Workday public CXS job-board JSON API with full offset pagination."""

    adapter_type = "workday"

    def __init__(self, http_client: RespectfulHttpClient) -> None:
        self.http_client = http_client

    def _fetch_detail(
        self,
        detail_api_url: str,
        source: SourceConfig,
    ) -> dict[str, Any]:
        resp = self.http_client.get(
            detail_api_url,
            rate_limit_ms=source.rate_limit_ms,
            respect_robots_txt=source.respect_robots_txt,
        )
        data = resp.json()
        return data if isinstance(data, dict) else {}

    def fetch_listings(self, source: SourceConfig) -> list[RawOpportunity]:
        api_url, site_root = _build_cxs_endpoints(source)
        page_size = int(source.config.get("page_size") or 20)
        search_text = str(source.config.get("search_text") or "")
        fetch_details = bool(source.config.get("fetch_details", True))

        offset = 0
        total: int | None = None
        results: list[RawOpportunity] = []
        seen_ids: set[str] = set()

        while True:
            payload = {
                "appliedFacets": source.config.get("applied_facets") or {},
                "limit": page_size,
                "offset": offset,
                "searchText": search_text,
            }
            response = self.http_client.post(
                api_url,
                json_body=payload,
                rate_limit_ms=source.rate_limit_ms,
                respect_robots_txt=source.respect_robots_txt,
                headers={"Accept": "application/json"},
            )
            data = response.json()
            if not isinstance(data, dict):
                break

            if total is None and isinstance(data.get("total"), int):
                total = data["total"]

            postings = data.get("jobPostings") or []
            if not isinstance(postings, list) or not postings:
                break

            for item in postings:
                title = str(item.get("title") or "").strip()
                external_path = str(item.get("externalPath") or "").strip()
                bullet_fields = item.get("bulletFields") or []
                req_id = str(bullet_fields[0]).strip() if bullet_fields else ""
                external_id = req_id or external_path
                if not title or not external_id or external_id in seen_ids:
                    continue
                seen_ids.add(external_id)

                location = str(item.get("locationsText") or "").strip() or "India"
                listing_url = (
                    f"{site_root}{external_path}"
                    if external_path.startswith("/")
                    else source.base_url
                )
                apply_url = listing_url
                description = title
                posted_at_iso: str | None = None

                if fetch_details and external_path.startswith("/"):
                    # Convert /job/... -> CXS detail endpoint
                    cxs_base = api_url.removesuffix("/jobs")
                    detail_url = f"{cxs_base}{external_path}"
                    try:
                        detail = self._fetch_detail(detail_url, source)
                        info = detail.get("jobPostingInfo") or {}
                        if isinstance(info, dict):
                            if info.get("externalUrl"):
                                apply_url = str(info["externalUrl"]).strip()
                            if info.get("jobDescription"):
                                description = (
                                    strip_html_tags(str(info["jobDescription"])) or title
                                )
                            if info.get("startDate"):
                                posted_at_iso = str(info["startDate"])
                            if info.get("location"):
                                location = str(info["location"]).strip() or location
                    except Exception:
                        # Preserve listing with summary metadata if detail fetch fails
                        pass

                if source.india_only and not is_india_location(location, description):
                    continue

                results.append(
                    RawOpportunity(
                        external_id=external_id,
                        source_slug=source.slug,
                        title=title,
                        company_name=source.company_name,
                        company_slug=source.company_slug,
                        company_website_url=source.company_website_url,
                        apply_url=apply_url,
                        canonical_url=listing_url,
                        source_url=listing_url,
                        source_platform="Workday",
                        location=location,
                        description=description,
                        employment_type=str(item.get("timeType") or "").strip() or None,
                        early_career_only=source.early_career_only,
                        posted_at_iso=posted_at_iso,
                    )
                )

            offset += len(postings)
            if total is not None and offset >= total:
                break
            if len(postings) < page_size:
                break

        return results
