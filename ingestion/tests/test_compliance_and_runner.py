from __future__ import annotations

import httpx
import pytest

from ingestion.runner import IngestionRunner
from ingestion.sources import SourceConfig, load_source_registry
from ingestion.utils.http_client import RespectfulHttpClient, SourceAccessError


def test_source_registry_loads_verified_indian_company_sources():
    from ingestion.sources.registry import APPROVED_SOURCE_ADAPTERS

    sources = load_source_registry()
    slugs = {src.slug for src in sources}
    adapters = {src.adapter_type for src in sources}

    assert {
        "razorpay-greenhouse",
        "groww-greenhouse",
        "zerodha-careers",
        "nvidia-workday",
        "linkedin-india",
    }.issubset(slugs)
    assert "wellfound-india" not in slugs
    assert "wellfound" not in APPROVED_SOURCE_ADAPTERS
    assert adapters.issubset(APPROVED_SOURCE_ADAPTERS)
    assert {"greenhouse", "workday", "linkedin", "generic_careers"} == adapters


def test_http_client_respects_robots_txt_and_refuses_access_bypass():
    def handler(request: httpx.Request) -> httpx.Response:
        if str(request.url).endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nDisallow: /private/\n")
        return httpx.Response(200, text="ok")

    with RespectfulHttpClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(SourceAccessError, match="robots.txt"):
            client.get(
                "https://company.example.in/private/jobs",
                rate_limit_ms=0,
                respect_robots_txt=True,
            )


def test_http_client_retries_transient_503_but_not_403():
    attempts = {"transient": 0, "forbidden": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/robots.txt"):
            return httpx.Response(404)
        if "flaky" in url:
            attempts["transient"] += 1
            if attempts["transient"] < 3:
                return httpx.Response(503, text="Upstream busy")
            return httpx.Response(200, json={"jobs": []})
        if "blocked" in url:
            attempts["forbidden"] += 1
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(404)

    with RespectfulHttpClient(
        transport=httpx.MockTransport(handler),
        max_attempts=3,
    ) as client:
        ok_resp = client.get(
            "https://flaky.example.in/jobs",
            rate_limit_ms=0,
            respect_robots_txt=True,
        )
        assert ok_resp.status_code == 200
        assert attempts["transient"] == 3

        with pytest.raises(SourceAccessError, match="Access restricted"):
            client.get(
                "https://blocked.example.in/jobs",
                rate_limit_ms=0,
                respect_robots_txt=True,
            )
        assert attempts["forbidden"] == 1


def test_runner_isolates_failing_source_and_reports_to_node_client():
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        if "failing.example.in" in url:
            return httpx.Response(403, text="Access denied")
        if "healthy.example.in" in url:
            return httpx.Response(
                200,
                json={
                    "jobs": [
                        {
                            "id": "g-1",
                            "title": "Software Engineering Intern",
                            "location": {"name": "Bengaluru, India"},
                            "absolute_url": "https://boards.greenhouse.io/healthy/jobs/g-1?utm_source=feed",
                            "content": "<p>Python and FastAPI intern for 2027 batch.</p>",
                        },
                        {
                            "id": "g-1-dup",
                            "title": "Software Engineering Intern",
                            "location": {"name": "Bengaluru, India"},
                            "absolute_url": "https://boards.greenhouse.io/healthy/jobs/g-1/",
                            "content": "<p>Duplicate canonical URL</p>",
                        },
                    ]
                },
            )
        return httpx.Response(404)

    recorded_runs: list[dict] = []

    class FakeNodeClient:
        def sync_sources(self, sources):
            return []

        def ingest_source_run(self, **kwargs):
            recorded_runs.append(kwargs)
            return {"ok": True}

    sources = [
        SourceConfig(
            name="Failing Source",
            slug="failing-src",
            source_type="ATS_FEED",
            adapter_type="greenhouse",
            base_url="https://failing.example.in/jobs",
            company_name="FailCo",
            company_slug="failco",
            rate_limit_ms=0,
        ),
        SourceConfig(
            name="Healthy Source",
            slug="healthy-src",
            source_type="ATS_FEED",
            adapter_type="greenhouse",
            base_url="https://healthy.example.in/jobs",
            company_name="HealthyCo",
            company_slug="healthyco",
            rate_limit_ms=0,
        ),
    ]

    with RespectfulHttpClient(transport=httpx.MockTransport(handler)) as http_client:
        runner = IngestionRunner(
            sources=sources,
            http_client=http_client,
            node_client=FakeNodeClient(),  # type: ignore[arg-type]
        )
        summaries = runner.run()

    assert len(summaries) == 2
    assert summaries[0].source_slug == "failing-src"
    assert summaries[0].status == "FAILED"
    assert summaries[1].source_slug == "healthy-src"
    assert summaries[1].status == "COMPLETED"
    assert summaries[1].normalized_count == 1  # deduplicated canonical URL

    assert recorded_runs[0]["status"] == "FAILED"
    assert recorded_runs[1]["status"] == "COMPLETED"
    assert len(recorded_runs[1]["items"]) == 1


def test_node_client_send_heartbeat_posts_authenticated_payload():
    from ingestion.clients.node_api import NodeIngestionClient

    captured_requests: list[tuple[str, str, dict]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        import json

        captured_requests.append(
            (
                request.method,
                str(request.url),
                json.loads(request.content.decode("utf-8")),
            )
        )
        return httpx.Response(200, json={"success": True, "data": {"status": "idle"}})

    with NodeIngestionClient(
        "http://localhost:4000/api",
        "token-for-heartbeat-tests",
        transport=httpx.MockTransport(handler),
    ) as client:
        res = client.send_heartbeat(
            worker_id="render-worker-1",
            status="idle",
            sources_checked=4,
            last_run_status="COMPLETED",
            message="Processed 4 sources",
        )

    assert res["status"] == "idle"
    assert len(captured_requests) == 1
    method, url, payload = captured_requests[0]
    assert method == "POST"
    assert url == "http://localhost:4000/api/v1/ingestion/heartbeat"
    assert payload["workerId"] == "render-worker-1"
    assert payload["status"] == "idle"
    assert payload["sourcesChecked"] == 4


def test_worker_cycle_emits_running_and_idle_heartbeats(monkeypatch):
    from ingestion import worker

    heartbeats: list[dict] = []

    class FakeClient:
        def __init__(self, *_args, **_kwargs):
            pass

        def send_heartbeat(self, **kwargs):
            heartbeats.append(kwargs)
            return kwargs

        def close(self):
            return None

    class FakeRunner:
        def __init__(self, **_kwargs):
            pass

        def run(self, **_kwargs):
            from ingestion.runner import SourceExecutionSummary

            return [
                SourceExecutionSummary(
                    source_slug="test-src",
                    status="COMPLETED",
                    raw_count=1,
                    normalized_count=1,
                    duration_ms=25,
                )
            ]

    monkeypatch.setattr(
        worker,
        "load_source_registry",
        lambda: [
            SourceConfig(
                name="TestSrc",
                slug="test-src",
                source_type="ATS_FEED",
                adapter_type="greenhouse",
                base_url="https://healthy.example.in/jobs",
                company_name="HealthyCo",
                company_slug="healthyco",
                is_active=True,
                rate_limit_ms=0,
            )
        ],
    )
    monkeypatch.setattr(worker, "NodeIngestionClient", FakeClient)
    monkeypatch.setattr(worker, "IngestionRunner", FakeRunner)

    summaries = worker.run_worker_cycle(
        worker_id="worker-test",
        api_url="http://localhost:4000/api",
        ingestion_token="token-value",
        dry_run=False,
    )

    assert len(summaries) == 1
    assert [hb["status"] for hb in heartbeats] == ["running", "idle"]
    assert heartbeats[-1]["last_run_status"] == "COMPLETED"

