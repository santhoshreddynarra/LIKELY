from __future__ import annotations

import logging
import time
from typing import Callable, Protocol
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import httpx
from tenacity import (
    Retrying,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

logger = logging.getLogger(__name__)

DEFAULT_USER_AGENT = "LikelyBot/0.1 (+https://likely.in; respectful-discovery)"


class SourceAccessError(RuntimeError):
    """Non-retryable error (robots disallow, 401/403 access denied, or 404)."""


class TransientFetchError(RuntimeError):
    """Retryable network, timeout, rate-limit (429), or 5xx upstream error."""


class RobotsPolicyChecker:
    """Fetches and caches per-origin robots.txt rules."""

    def __init__(self, user_agent: str = DEFAULT_USER_AGENT) -> None:
        self.user_agent = user_agent
        self._cache: dict[str, RobotFileParser | None] = {}

    def is_allowed(self, client: httpx.Client, url: str) -> bool:
        parsed = urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}"

        if origin not in self._cache:
            robots_url = f"{origin}/robots.txt"
            parser = RobotFileParser()
            parser.set_url(robots_url)
            try:
                resp = client.get(robots_url, timeout=5.0)
                if resp.status_code == 200:
                    parser.parse(resp.text.splitlines())
                    self._cache[origin] = parser
                elif resp.status_code in (401, 403):
                    # Restricted robots.txt -> fail closed
                    parser.disallow_all = True
                    self._cache[origin] = parser
                else:
                    # 404 / no robots policy
                    self._cache[origin] = None
            except httpx.HTTPError:
                # Network error checking robots.txt: fail open only for public ATS APIs
                # or let main fetch handle connectivity cleanly
                self._cache[origin] = None

        cached = self._cache[origin]
        if cached is None:
            return True
        if getattr(cached, "disallow_all", False):
            return False
        return cached.can_fetch(self.user_agent, url)


class RateLimiter:
    """Per-domain minimum interval rate limiter."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._last_request_at: dict[str, float] = {}

    def wait_if_needed(self, url: str, min_interval_ms: int) -> None:
        if min_interval_ms <= 0:
            return
        host = urlparse(url).netloc.lower()
        min_interval_sec = min_interval_ms / 1000.0
        now = self._clock()
        last = self._last_request_at.get(host)
        if last is not None:
            elapsed = now - last
            if elapsed < min_interval_sec:
                time.sleep(min_interval_sec - elapsed)
        self._last_request_at[host] = self._clock()


class RespectfulHttpClient:
    """HTTP client enforcing User-Agent, robots.txt, rate limits, and retries."""

    def __init__(
        self,
        *,
        user_agent: str = DEFAULT_USER_AGENT,
        timeout_seconds: float = 15.0,
        max_attempts: int = 3,
        transport: httpx.BaseTransport | None = None,
        robots_checker: RobotsPolicyChecker | None = None,
        rate_limiter: RateLimiter | None = None,
    ) -> None:
        self.user_agent = user_agent
        self.max_attempts = max(1, max_attempts)
        self.robots_checker = robots_checker or RobotsPolicyChecker(user_agent)
        self.rate_limiter = rate_limiter or RateLimiter()
        self._client = httpx.Client(
            timeout=timeout_seconds,
            follow_redirects=True,
            headers={"User-Agent": user_agent},
            transport=transport,
        )

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> RespectfulHttpClient:
        return self

    def __exit__(self, *_args: object) -> None:
        self.close()

    def get(
        self,
        url: str,
        *,
        rate_limit_ms: int = 1000,
        respect_robots_txt: bool = True,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        return self._request(
            "GET",
            url,
            rate_limit_ms=rate_limit_ms,
            respect_robots_txt=respect_robots_txt,
            headers=headers,
        )

    def post(
        self,
        url: str,
        *,
        json_body: dict[str, object] | None = None,
        rate_limit_ms: int = 1000,
        respect_robots_txt: bool = True,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        return self._request(
            "POST",
            url,
            json_body=json_body,
            rate_limit_ms=rate_limit_ms,
            respect_robots_txt=respect_robots_txt,
            headers=headers,
        )

    def _request(
        self,
        method: str,
        url: str,
        *,
        json_body: dict[str, object] | None = None,
        rate_limit_ms: int = 1000,
        respect_robots_txt: bool = True,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        if respect_robots_txt and not self.robots_checker.is_allowed(self._client, url):
            raise SourceAccessError(f"Blocked by robots.txt policy for {url}")

        retrying = Retrying(
            stop=stop_after_attempt(self.max_attempts),
            wait=wait_exponential(multiplier=0.5, min=0.5, max=4.0),
            retry=retry_if_exception_type(TransientFetchError),
            reraise=True,
        )

        for attempt in retrying:
            with attempt:
                self.rate_limiter.wait_if_needed(url, rate_limit_ms)
                try:
                    if method == "POST":
                        response = self._client.post(url, json=json_body, headers=headers)
                    else:
                        response = self._client.get(url, headers=headers)
                except (httpx.TimeoutException, httpx.NetworkError) as exc:
                    raise TransientFetchError(
                        f"Network/timeout error fetching {url}: {exc}"
                    ) from exc

                if response.status_code in (401, 403):
                    raise SourceAccessError(
                        f"Access restricted ({response.status_code}) for {url}; refusing to bypass"
                    )
                if response.status_code == 404:
                    raise SourceAccessError(f"Source endpoint not found (404): {url}")
                if response.status_code == 429 or response.status_code >= 500:
                    raise TransientFetchError(
                        f"Transient HTTP {response.status_code} fetching {url}"
                    )
                if response.status_code >= 400:
                    raise SourceAccessError(
                        f"Unexpected HTTP {response.status_code} fetching {url}"
                    )

                return response

        raise TransientFetchError(f"Failed fetching {url} after retries")


class HtmlRenderer(Protocol):
    """Protocol for JS-rendered HTML fetching (e.g., Playwright)."""

    def render_html(self, url: str, wait_selector: str | None = None) -> str:
        ...


class PlaywrightHtmlRenderer:
    """Renders JS-heavy career pages cleanly using Playwright when required."""

    def __init__(
        self,
        *,
        http_client: RespectfulHttpClient,
        user_agent: str = DEFAULT_USER_AGENT,
        timeout_ms: int = 20000,
    ) -> None:
        self.http_client = http_client
        self.user_agent = user_agent
        self.timeout_ms = timeout_ms

    def render_html(
        self,
        url: str,
        wait_selector: str | None = None,
        *,
        respect_robots_txt: bool = True,
        rate_limit_ms: int = 1000,
    ) -> str:
        if respect_robots_txt and not self.http_client.robots_checker.is_allowed(
            self.http_client._client, url
        ):
            raise SourceAccessError(f"Blocked by robots.txt policy for {url}")

        self.http_client.rate_limiter.wait_if_needed(url, rate_limit_ms)

        try:
            from playwright.sync_api import sync_playwright
        except ImportError as exc:
            raise SourceAccessError(
                "Playwright is required for JS-rendered sources (`pip install playwright`)"
            ) from exc

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                context = browser.new_context(user_agent=self.user_agent)
                page = context.new_page()
                response = page.goto(url, wait_until="domcontentloaded", timeout=self.timeout_ms)
                if response and response.status in (401, 403):
                    raise SourceAccessError(
                        f"Access restricted ({response.status}) for {url}"
                    )
                if wait_selector:
                    page.wait_for_selector(wait_selector, timeout=5000)
                return page.content()
            finally:
                browser.close()
