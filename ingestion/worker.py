from __future__ import annotations

import argparse
import logging
import os
from pathlib import Path
import signal
import socket
import threading

from dotenv import load_dotenv

from ingestion.clients.node_api import NodeIngestionClient
from ingestion.runner import IngestionRunner, SourceExecutionSummary
from ingestion.sources.registry import load_source_registry
from ingestion.utils.http_client import PlaywrightHtmlRenderer, RespectfulHttpClient

logger = logging.getLogger(__name__)


def run_worker_cycle(
    *,
    worker_id: str,
    api_url: str,
    ingestion_token: str,
    only_slug: str | None = None,
    dry_run: bool = False,
) -> list[SourceExecutionSummary]:
    """Execute one full ingestion cycle and report worker heartbeat to Node API."""
    sources = load_source_registry()

    with RespectfulHttpClient() as http_client:
        renderer = PlaywrightHtmlRenderer(http_client=http_client)
        node_client = None if dry_run else NodeIngestionClient(api_url, ingestion_token)
        try:
            if node_client is not None:
                try:
                    node_client.send_heartbeat(
                        worker_id=worker_id,
                        status="running",
                        sources_checked=len([s for s in sources if s.is_active]),
                        message="Starting scheduled ingestion cycle",
                    )
                except Exception as exc:
                    logger.warning("Failed sending startup heartbeat: %s", exc)

            runner = IngestionRunner(
                sources=sources,
                http_client=http_client,
                node_client=node_client,
                renderer=renderer,
            )
            summaries = runner.run(only_slug=only_slug, dry_run=dry_run)

            failed_count = sum(1 for item in summaries if item.status == "FAILED")
            overall_status = "error" if (summaries and failed_count == len(summaries)) else "idle"
            run_label = "COMPLETED" if failed_count == 0 else f"PARTIAL ({failed_count} failed)"

            if node_client is not None:
                try:
                    node_client.send_heartbeat(
                        worker_id=worker_id,
                        status=overall_status,
                        sources_checked=len(summaries),
                        last_run_status=run_label,
                        message=f"Processed {len(summaries)} active sources ({failed_count} failed)",
                    )
                except Exception as exc:
                    logger.warning("Failed sending completion heartbeat: %s", exc)

            return summaries
        finally:
            if node_client is not None:
                node_client.close()


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    load_dotenv(Path.cwd() / ".env")
    load_dotenv(Path.cwd().parent / ".env")

    parser = argparse.ArgumentParser(
        description="Likely Render background worker for scheduled job discovery"
    )
    parser.add_argument(
        "--interval-minutes",
        type=int,
        default=int(os.getenv("INGESTION_INTERVAL_MINUTES", "360")),
        help="Polling interval between ingestion runs in minutes (default: 360)",
    )
    parser.add_argument(
        "--once",
        action="store_true",
        help="Run a single ingestion cycle and exit (for cron or smoke checks)",
    )
    parser.add_argument("--source", help="Run only a single configured source slug")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch and normalize without writing to the backend API",
    )
    args = parser.parse_args(argv)

    worker_id = os.getenv("RENDER_INSTANCE_ID") or f"worker-{socket.gethostname()}"
    api_url = os.getenv("LIKELY_API_URL", "http://localhost:4000/api")
    ingestion_token = os.getenv("INGESTION_API_KEY", "")

    if not args.dry_run and not ingestion_token:
        raise ValueError("INGESTION_API_KEY must be configured unless --dry-run is set")

    stop_event = threading.Event()

    def _handle_signal(signum: int, _frame: object) -> None:
        logger.info("Received signal %s; stopping ingestion worker after current cycle", signum)
        stop_event.set()

    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)

    while not stop_event.is_set():
        try:
            summaries = run_worker_cycle(
                worker_id=worker_id,
                api_url=api_url,
                ingestion_token=ingestion_token,
                only_slug=args.source,
                dry_run=args.dry_run,
            )
            logger.info("Worker cycle finished (%d sources processed)", len(summaries))
        except Exception as exc:
            logger.exception("Unhandled exception in ingestion worker cycle: %s", exc)

        if args.once:
            break

        wait_seconds = max(60, args.interval_minutes * 60)
        stop_event.wait(timeout=wait_seconds)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
