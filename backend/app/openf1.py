"""Rate-limited OpenF1 historical client."""
import asyncio
from collections import deque
from datetime import datetime, timezone
import httpx

BASE = "https://api.openf1.org/v1"
_client: httpx.AsyncClient | None = None
_gate = asyncio.Lock()
_starts: deque[float] = deque()
_in_flight = asyncio.Semaphore(3)


async def _slot() -> None:
    """Leave a small margin under the free 30/minute and 3/second limits."""
    async with _gate:
        loop = asyncio.get_running_loop()
        while True:
            now = loop.time()
            while _starts and now - _starts[0] >= 60:
                _starts.popleft()
            one_second = [t for t in _starts if now - t < 1]
            wait = max(
                (_starts[0] + 60 - now) if len(_starts) >= 28 else 0,
                (one_second[0] + 1 - now) if len(one_second) >= 3 else 0,
            )
            if wait <= 0:
                _starts.append(now)
                return
            await asyncio.sleep(wait + 0.02)


async def get_rows(endpoint: str, params: dict | None = None) -> list[dict]:
    global _client
    last_status = None
    if _client is None:
        _client = httpx.AsyncClient(timeout=90, limits=httpx.Limits(max_connections=4))
    for attempt in range(4):
        await _slot()
        try:
            async with _in_flight:
                response = await _client.get(f"{BASE}/{endpoint}", params=params)
            if response.status_code == 404:
                return []
            if response.status_code == 429 or response.status_code >= 500:
                last_status = response.status_code
                delay = float(response.headers.get("Retry-After", 0) or 0)
                await asyncio.sleep(max(delay, 2 ** attempt))
                continue
            response.raise_for_status()
            rows = response.json()
            if not isinstance(rows, list):
                raise ValueError(f"Unexpected {endpoint} response")
            return rows
        except (httpx.TimeoutException, httpx.TransportError):
            if attempt == 3:
                raise
            await asyncio.sleep(2 ** attempt)
    raise RuntimeError(f"OpenF1 {endpoint} unavailable (HTTP {last_status})")


def parse_time(value: str | None) -> float:
    if not value:
        return 0.0
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def completed(session: dict) -> bool:
    end = parse_time(session.get("date_end"))
    return end > 0 and end < datetime.now(timezone.utc).timestamp() - 1800
