from __future__ import annotations

import argparse
from dataclasses import dataclass
import logging
import os
from pathlib import Path
import time

from dotenv import load_dotenv

from ingestion.clients.node_api import NodeIngestionClient
from ingestion.normalizers.opportunity import (
    NormalizedOpportunity,
    normalize_canonical_url,
    normalize_opportunity,
)
from ingestion.sources.base import SourceConfig
from ingestion.sources.registry import (
    APPROVED_SOURCE_ADAPTERS,
    build_adapters,
    load_source_registry,
)
from ingestion.utils.http_client import PlaywrightHtmlRenderer, RespectfulHttpClient

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class SourceExecutionSummary:
    source_slug: str
    status: str
    raw_count: int
    normalized_count: int
    duration_ms: int
    error_message: str | None = None
    backend_result: dict | None = None


class IngestionRunner:
    """Orchestrates source registry sync, respectful fetching, normalization, and persistence."""

    def __init__(
        self,
        *,
        sources: list[SourceConfig],
        http_client: RespectfulHttpClient,
        node_client: NodeIngestionClient | None = None,
        renderer: PlaywrightHtmlRenderer | None = None,
    ) -> None:
        self.sources = sources
        self.http_client = http_client
        self.node_client = node_client
        self.adapters = build_adapters(http_client, renderer=renderer)

    def run(
        self,
        *,
        only_slug: str | None = None,
        sync_only: bool = False,
        dry_run: bool = False,
    ) -> list[SourceExecutionSummary]:
        approved_sources = [
            src for src in self.sources if src.adapter_type in APPROVED_SOURCE_ADAPTERS
        ]
        selected_sources = [
            src
            for src in approved_sources
            if src.is_active and (only_slug is None or src.slug == only_slug)
        ]

        if not dry_run and self.node_client is not None and approved_sources:
            self.node_client.sync_sources(approved_sources)

        if sync_only:
            return []

        summaries: list[SourceExecutionSummary] = []

        for source in selected_sources:
            started_at = time.monotonic()
            adapter = self.adapters.get(source.adapter_type)
            if adapter is None:
                err_msg = f"No adapter registered for type '{source.adapter_type}'"
                logger.error(err_msg)
                backend_res = None
                if not dry_run and self.node_client is not None:
                    backend_res = self.node_client.ingest_source_run(
                        source_slug=source.slug,
                        status="FAILED",
                        items=[],
                        duration_ms=0,
                        error_message=err_msg,
                    )
                summaries.append(
                    SourceExecutionSummary(
                        source_slug=source.slug,
                        status="FAILED",
                        raw_count=0,
                        normalized_count=0,
                        duration_ms=0,
                        error_message=err_msg,
                        backend_result=backend_res,
                    )
                )
                continue

            try:
                raw_items = adapter.fetch_listings(source)
                deduped: list[NormalizedOpportunity] = []
                seen_urls: set[str] = set()
                for raw in raw_items:
                    norm = normalize_opportunity(raw)
                    if norm is None:
                        continue
                    canonical = normalize_canonical_url(norm.canonical_url)
                    if canonical in seen_urls:
                        continue
                    seen_urls.add(canonical)
                    deduped.append(norm)

                duration_ms = int((time.monotonic() - started_at) * 1000)
                backend_res = None
                if not dry_run and self.node_client is not None:
                    backend_res = self.node_client.ingest_source_run(
                        source_slug=source.slug,
                        status="COMPLETED",
                        items=deduped,
                        is_full_snapshot=True,
                        duration_ms=duration_ms,
                        metadata={
                            "rawCount": len(raw_items),
                            "adapterType": source.adapter_type,
                        },
                    )

                summaries.append(
                    SourceExecutionSummary(
                        source_slug=source.slug,
                        status="COMPLETED",
                        raw_count=len(raw_items),
                        normalized_count=len(deduped),
                        duration_ms=duration_ms,
                        backend_result=backend_res,
                    )
                )
            except Exception as exc:
                # Failures are handled independently per source
                duration_ms = int((time.monotonic() - started_at) * 1000)
                err_msg = str(exc)
                logger.warning("Source '%s' failed: %s", source.slug, err_msg)

                backend_res = None
                if not dry_run and self.node_client is not None:
                    try:
                        backend_res = self.node_client.ingest_source_run(
                            source_slug=source.slug,
                            status="FAILED",
                            items=[],
                            is_full_snapshot=False,
                            duration_ms=duration_ms,
                            error_message=err_msg,
                        )
                    except Exception as report_exc:
                        logger.error(
                            "Failed reporting failure for '%s': %s",
                            source.slug,
                            report_exc,
                        )

                summaries.append(
                    SourceExecutionSummary(
                        source_slug=source.slug,
                        status="FAILED",
                        raw_count=0,
                        normalized_count=0,
                        duration_ms=duration_ms,
                        error_message=err_msg,
                        backend_result=backend_res,
                    )
                )

        return summaries


def main() -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    load_dotenv(Path.cwd() / ".env")
    load_dotenv(Path.cwd().parent / ".env")

    parser = argparse.ArgumentParser(
        description="Likely Python job ingestion runner"
    )
    parser.add_argument("--source", help="Run only the specified source slug")
    parser.add_argument(
        "--sync-only",
        action="store_true",
        help="Only sync source registry to the Node backend",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch and normalize without writing to the backend API",
    )
    args = parser.parse_args()

    sources = load_source_registry()
    api_url = os.getenv("LIKELY_API_URL", "http://localhost:4000/api")
    ingestion_token = os.getenv("INGESTION_API_KEY", "")

    with RespectfulHttpClient() as http_client:
        renderer = PlaywrightHtmlRenderer(http_client=http_client)
        node_client = (
            None
            if args.dry_run
            else NodeIngestionClient(api_url, ingestion_token)
        )
        try:
            runner = IngestionRunner(
                sources=sources,
                http_client=http_client,
                node_client=node_client,
                renderer=renderer,
            )
            summaries = runner.run(
                only_slug=args.source,
                sync_only=args.sync_only,
                dry_run=args.dry_run,
            )
            for summary in summaries:
                logger.info(
                    "source=%s status=%s raw=%d normalized=%d durationMs=%d",
                    summary.source_slug,
                    summary.status,
                    summary.raw_count,
                    summary.normalized_count,
                    summary.duration_ms,
                )
        finally:
            if node_client is not None:
                node_client.close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
