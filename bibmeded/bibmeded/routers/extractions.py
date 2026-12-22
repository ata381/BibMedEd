"""Stateless, opt-in extraction from a single abstract on a private host."""

import asyncio
import hmac
import math
import re
import time
from collections import deque
from collections.abc import Iterator
from contextlib import contextmanager
from threading import Lock
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from starlette.requests import ClientDisconnect

from bibmeded.config import Settings
from bibmeded.schemas.extraction import ExtractionRequest, ExtractionResponse, strict_loads, validate_candidates
from bibmeded.services import abstract_model

PATH = "/api/extractions"
# A JSON string can encode each UTF-16 unit as six ASCII bytes.
MAX_BODY = 640 * 1024
MODEL_TIMEOUT = 75
_auth = HTTPBearer(auto_error=False, description="Extraction-only credential held by the authenticated proxy")


def _validate_config(config: Settings) -> None:
    origin = config.extraction_origin
    try:
        parts = urlsplit(origin)
        if (
            not origin.isascii() or not parts.hostname or parts.port == 0
            or origin != f"{parts.scheme}://{parts.netloc}"
            or re.search(r"[\s@\\%*]", origin)
            or origin != str(httpx.URL(origin)).rstrip("/")
            or not (parts.scheme == "https" or (
                parts.scheme == "http" and parts.hostname in ("localhost", "127.0.0.1", "::1")
            ))
        ):
            raise ValueError
    except ValueError:
        raise ValueError("Set an exact HTTPS extraction origin or a local development origin") from None
    if not re.fullmatch(r"[a-zA-Z0-9._~+/-]{32,256}={0,2}", config.extraction_token.get_secret_value()):
        raise ValueError("Set a dedicated extraction bearer token of at least 32 characters")
    if not config.extraction_model.strip() or len(config.extraction_model) > 256:
        raise ValueError("Set the name of the local extraction model")
    abstract_model.validate_endpoint(config.extraction_model_url)


class _Quota:
    """One inference at a time and a rolling per-minute budget per API worker."""

    def __init__(self, limit: int):
        self.limit = limit
        self.starts: deque[float] = deque()
        self.busy = Lock()

    @contextmanager
    def reserve(self) -> Iterator[None]:
        if not self.busy.acquire(blocking=False):
            raise HTTPException(429, "Extraction is busy", headers={"Retry-After": "1"})
        try:
            now = time.monotonic()
            while self.starts and self.starts[0] <= now - 60:
                self.starts.popleft()
            if len(self.starts) >= self.limit:
                retry = math.ceil(self.starts[0] + 60 - now)
                raise HTTPException(429, "Extraction limit reached", headers={"Retry-After": str(retry)})
            self.starts.append(now)
            yield
        finally:
            self.busy.release()


async def _read_input(request: Request, limit: int) -> ExtractionRequest:
    types = request.headers.getlist("content-type")
    if len(types) != 1 or not re.fullmatch(
        r'application/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?', types[0].strip(), re.I
    ) or "content-encoding" in request.headers or request.scope["query_string"]:
        raise HTTPException(400, "Send UTF-8 application/json without query parameters")

    # Read the body only after authorization. Default validation errors can echo inputs.
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BODY:
            raise HTTPException(400, "Extraction request too large")
        body.extend(chunk)
    try:
        data = strict_loads(bytes(body))
    except ValueError:
        raise HTTPException(400, "Invalid UTF-8 JSON") from None
    try:
        item = ExtractionRequest.model_validate(data)
    except ValueError:
        raise HTTPException(422, "Expected one valid recordId and a nonblank abstract up to 100000 UTF-16 units") from None
    if limit < 100_000 and len(item.abstract.encode("utf-16-le")) > limit * 2:
        raise HTTPException(422, f"This model accepts up to {limit} UTF-16 units per abstract")
    return item


async def _on_disconnect(request: Request) -> None:
    # The complete request body has already been consumed at this point.
    while (await request.receive())["type"] != "http.disconnect":
        pass


async def _extract(request: Request, item: ExtractionRequest, config: Settings) -> ExtractionResponse:
    inference = asyncio.create_task(abstract_model.extract(
        item.abstract, url=config.extraction_model_url, model=config.extraction_model,
    ))
    disconnect = asyncio.create_task(_on_disconnect(request))
    try:
        done, _ = await asyncio.wait(
            (inference, disconnect), timeout=MODEL_TIMEOUT, return_when=asyncio.FIRST_COMPLETED,
        )
        if disconnect in done:
            raise ClientDisconnect
        if not done:
            raise HTTPException(504, "Extraction timed out")
        try:
            return validate_candidates(item, inference.result())
        except (TimeoutError, httpx.TimeoutException):
            raise HTTPException(504, "Extraction timed out") from None
        except Exception:
            # Provider errors and invalid responses may contain the entire abstract.
            raise HTTPException(502, "Extraction failed") from None
    finally:
        disconnect.cancel()
        inference.cancel()
        await asyncio.gather(disconnect, inference, return_exceptions=True)


def create_router(config: Settings) -> APIRouter:
    _validate_config(config)
    router = APIRouter(tags=["extractions"])
    quota = _Quota(config.extraction_per_minute)

    @router.post(PATH, openapi_extra={"requestBody": {
        "required": True, "content": {"application/json": {"schema": ExtractionRequest.model_json_schema()}},
    }})
    async def extract_abstract(
        request: Request,
        auth: HTTPAuthorizationCredentials | None = Depends(_auth),
    ) -> ExtractionResponse:
        """Return source excerpts for review. Never write project data."""
        if not auth or len(request.headers.getlist("authorization")) != 1 or not hmac.compare_digest(
            auth.credentials.encode(), config.extraction_token.get_secret_value().encode(),
        ):
            raise HTTPException(401, "Extraction credentials required", headers={"WWW-Authenticate": "Bearer"})
        site = request.headers.getlist("sec-fetch-site")
        if request.headers.getlist("origin") != [config.extraction_origin] or site not in ([], ["same-origin"]):
            raise HTTPException(403, "Extraction requires the configured origin")
        try:
            item = await _read_input(request, config.extraction_max_units)
            with quota.reserve():
                return await _extract(request, item, config)
        except ClientDisconnect:
            raise HTTPException(400, "Client disconnected") from None

    return router
