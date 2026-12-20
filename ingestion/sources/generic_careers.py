from __future__ import annotations

import hashlib
import json
from typing import Any
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from ingestion.parsers.base import is_india_location, strip_html_tags
from ingestion.sources.base import RawOpportunity, SourceConfig
from ingestion.utils.http_client import HtmlRenderer, RespectfulHttpClient


def _stable_external_id(url: str, title: str) -> str:
    return hashlib.sha256(f"{url}|{title}".encode("utf-8")).hexdigest()[:24]


def _extract_json_ld_postings(soup: BeautifulSoup) -> list[dict[str, Any]]:
    postings: list[dict[str, Any]] = []

    def walk(node: Any) -> None:
        if isinstance(node, list):
            for entry in node:
                walk(entry)
        elif isinstance(node, dict):
            node_type = node.get("@type")
            if node_type == "JobPosting" or (
                isinstance(node_type, list) and "JobPosting" in node_type
            ):
                postings.append(node)
            if "@graph" in node:
                walk(node["@graph"])

    for script in soup.find_all("script", attrs={"type": "application/ld+json"}):
        raw_text = script.string or script.get_text()
        if not raw_text or not raw_text.strip():
            continue
        try:
            parsed = json.loads(raw_text)
            walk(parsed)
        except json.JSONDecodeError:
            continue

    return postings


def _format_json_ld_location(job_loc: Any) -> str:
    if isinstance(job_loc, list) and job_loc:
        return _format_json_ld_location(job_loc[0])
    if isinstance(job_loc, dict):
        addr = job_loc.get("address")
        if isinstance(addr, dict):
            parts = [
                str(addr.get(k) or "").strip()
                for k in ("addressLocality", "addressRegion", "addressCountry")
                if addr.get(k)
            ]
            if parts:
                return ", ".join(parts)
        if job_loc.get("name"):
            return str(job_loc["name"]).strip()
    if isinstance(job_loc, str) and job_loc.strip():
        return job_loc.strip()
    return "India"


class GenericCareersAdapter:
    """Adapter for company career pages using BeautifulSoup + optional Playwright."""

    adapter_type = "generic_careers"

    def __init__(
        self,
        http_client: RespectfulHttpClient,
        renderer: HtmlRenderer | None = None,
    ) -> None:
        self.http_client = http_client
        self.renderer = renderer

    def _fetch_html(self, url: str, source: SourceConfig) -> str:
        use_playwright = bool(source.config.get("render_js", False))
        if use_playwright:
            if self.renderer is None:
                raise RuntimeError(
                    f"Source '{source.slug}' requires Playwright renderer when render_js=True"
                )
            wait_selector = source.config.get("wait_selector")
            return self.renderer.render_html(url, wait_selector=wait_selector)

        response = self.http_client.get(
            url,
            rate_limit_ms=source.rate_limit_ms,
            respect_robots_txt=source.respect_robots_txt,
        )
        return response.text

    def fetch_listings(self, source: SourceConfig) -> list[RawOpportunity]:
        results: list[RawOpportunity] = []
        seen_ids: set[str] = set()
        visited_pages: set[str] = set()
        page_url: str | None = source.base_url
        next_page_selector = str(source.config.get("next_page_selector") or "").strip()

        while page_url and page_url not in visited_pages:
            visited_pages.add(page_url)
            html_text = self._fetch_html(page_url, source)
            soup = BeautifulSoup(html_text, "html.parser")
            page_results: list[RawOpportunity] = []

            # Strategy 1: schema.org JobPosting JSON-LD blocks
            for item in _extract_json_ld_postings(soup):
                title = str(item.get("title") or "").strip()
                raw_url = str(item.get("url") or page_url).strip()
                canonical_url = urljoin(page_url, raw_url)
                if not title:
                    continue

                description = strip_html_tags(str(item.get("description") or "")) or title
                is_telecommute = str(item.get("jobLocationType") or "").upper() == "TELECOMMUTE"
                location = (
                    "Remote (India)"
                    if is_telecommute
                    else _format_json_ld_location(item.get("jobLocation"))
                )

                if source.india_only and not is_india_location(location, description):
                    continue

                hiring_org = item.get("hiringOrganization")
                company_name = (
                    str(hiring_org.get("name")).strip()
                    if isinstance(hiring_org, dict) and hiring_org.get("name")
                    else source.company_name
                )

                employment_type = item.get("employmentType")
                if isinstance(employment_type, list):
                    employment_type = ", ".join(str(x) for x in employment_type)

                ext_id = _stable_external_id(canonical_url, title)
                if ext_id in seen_ids:
                    continue
                seen_ids.add(ext_id)

                page_results.append(
                    RawOpportunity(
                        external_id=ext_id,
                        source_slug=source.slug,
                        title=title,
                        company_name=company_name,
                        company_slug=source.company_slug,
                        company_website_url=source.company_website_url,
                        apply_url=canonical_url,
                        canonical_url=canonical_url,
                        source_url=canonical_url,
                        source_platform="Company Website",
                        location=location,
                        description=description,
                        employment_type=str(employment_type) if employment_type else None,
                        is_remote=is_telecommute or None,
                        early_career_only=source.early_career_only,
                        posted_at_iso=item.get("datePosted"),
                        deadline_at_iso=item.get("validThrough"),
                    )
                )

            if not page_results:
                # Strategy 2: Configurable CSS selectors via BeautifulSoup
                item_selector = str(source.config.get("item_selector") or "").strip()
                if item_selector:
                    title_selector = str(
                        source.config.get("title_selector") or "h2, h3, a"
                    ).strip()
                    location_selector = str(
                        source.config.get("location_selector") or ".location"
                    ).strip()
                    url_selector = str(
                        source.config.get("url_selector") or "a[href]"
                    ).strip()
                    desc_selector = str(
                        source.config.get("description_selector") or ".description, p"
                    ).strip()
                    commitment_selector = str(
                        source.config.get("commitment_selector") or ".type, .commitment"
                    ).strip()

                    for card in soup.select(item_selector):
                        title_el = card.select_one(title_selector)
                        if not title_el:
                            continue
                        title = title_el.get_text(" ", strip=True)
                        if not title:
                            continue

                        link_el = card.select_one(url_selector)
                        href = (
                            link_el.get("href")
                            if link_el and link_el.get("href")
                            else page_url
                        )
                        canonical_url = urljoin(page_url, str(href).strip())

                        loc_el = card.select_one(location_selector)
                        location = (
                            loc_el.get_text(" ", strip=True) if loc_el else "India"
                        )

                        desc_el = card.select_one(desc_selector)
                        description = (
                            desc_el.get_text(" ", strip=True)
                            if desc_el
                            else card.get_text(" ", strip=True)
                        )

                        commit_el = card.select_one(commitment_selector)
                        commitment = (
                            commit_el.get_text(" ", strip=True) if commit_el else None
                        )

                        if source.india_only and not is_india_location(
                            location, description
                        ):
                            continue

                        ext_id = _stable_external_id(canonical_url, title)
                        if ext_id in seen_ids:
                            continue
                        seen_ids.add(ext_id)

                        page_results.append(
                            RawOpportunity(
                                external_id=ext_id,
                                source_slug=source.slug,
                                title=title,
                                company_name=source.company_name,
                                company_slug=source.company_slug,
                                company_website_url=source.company_website_url,
                                apply_url=canonical_url,
                                canonical_url=canonical_url,
                                source_url=canonical_url,
                                source_platform="Company Website",
                                location=location,
                                description=description or title,
                                employment_type=commitment,
                                early_career_only=source.early_career_only,
                            )
                        )

            results.extend(page_results)

            next_el = (
                soup.select_one(next_page_selector)
                if next_page_selector
                else soup.find("a", attrs={"rel": "next"})
            )
            if next_el and next_el.get("href"):
                page_url = urljoin(page_url, str(next_el["href"]).strip())
            else:
                page_url = None

        return results
