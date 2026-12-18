from __future__ import annotations

from typing import Any
import httpx

from ingestion.normalizers.opportunity import NormalizedOpportunity
from ingestion.sources.base import SourceConfig


class NodeIngestionClient:
    """HTTP client communicating with Likely's Node/Express ingestion endpoints."""

    def __init__(
        self,
        api_base_url: str,
        ingestion_token: str,
        *,
        transport: httpx.BaseTransport | None = None,
        timeout_seconds: float = 20.0,
    ) -> None:
        if not ingestion_token:
            raise ValueError("INGESTION_API_KEY must be configured")
        self.api_base_url = api_base_url.rstrip("/")
        self._client = httpx.Client(
            timeout=timeout_seconds,
            headers={
                "Content-Type": "application/json",
                "X-Ingestion-Token": ingestion_token,
            },
            transport=transport,
        )

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> NodeIngestionClient:
        return self

    def __exit__(self, *_args: object) -> None:
        self.close()

    def sync_sources(self, sources: list[SourceConfig]) -> list[dict[str, Any]]:
        payload = {"sources": [src.to_sync_dict() for src in sources]}
        response = self._client.post(
            f"{self.api_base_url}/v1/ingestion/sources/sync",
            json=payload,
        )
        response.raise_for_status()
        return response.json()["data"]

    def ingest_source_run(
        self,
        *,
        source_slug: str,
        status: str,
        items: list[NormalizedOpportunity],
        is_full_snapshot: bool = True,
        duration_ms: int | None = None,
        error_message: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "sourceSlug": source_slug,
            "status": status,
            "isFullSnapshot": is_full_snapshot,
            "items": [item.to_api_dict() for item in items],
        }
        if duration_ms is not None:
            payload["durationMs"] = duration_ms
        if error_message is not None:
            payload["errorMessage"] = error_message
        if metadata is not None:
            payload["metadata"] = metadata

        response = self._client.post(
            f"{self.api_base_url}/v1/ingestion/ingest",
            json=payload,
        )
        response.raise_for_status()
        return response.json()["data"]

    def send_heartbeat(
        self,
        *,
        worker_id: str,
        status: str,
        sources_checked: int | None = None,
        last_run_status: str | None = None,
        message: str | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "workerId": worker_id,
            "status": status,
        }
        if sources_checked is not None:
            payload["sourcesChecked"] = sources_checked
        if last_run_status is not None:
            payload["lastRunStatus"] = last_run_status
        if message is not None:
            payload["message"] = message

        response = self._client.post(
            f"{self.api_base_url}/v1/ingestion/heartbeat",
            json=payload,
        )
        response.raise_for_status()
        return response.json()["data"]
