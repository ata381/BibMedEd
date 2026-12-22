import asyncio
import json
import logging
import secrets
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import Request
from fastapi.testclient import TestClient
from pydantic import SecretStr
from starlette.requests import ClientDisconnect

from bibmeded.config import settings
from bibmeded.main import create_app
from bibmeded.routers import extractions
from bibmeded.schemas.extraction import ExtractionRequest
from bibmeded.services import abstract_model

PATH = "/api/extractions"
ORIGIN = "https://review.example.org"
TOKEN = secrets.token_urlsafe(32)
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Origin": ORIGIN, "Sec-Fetch-Site": "same-origin"}
ITEM = {"recordId": "50.10000", "abstract": "Of 40 students, 32 reported greater confidence."}
URL = "http://127.0.0.1:8080/v1/chat/completions"


@pytest.fixture
def model(monkeypatch):
    provider = AsyncMock(return_value={"suggestions": []})
    monkeypatch.setattr(abstract_model, "extract", provider)
    monkeypatch.setattr(settings, "read_only", False)
    monkeypatch.setattr(settings, "extraction_enabled", True)
    monkeypatch.setattr(settings, "extraction_origin", ORIGIN)
    monkeypatch.setattr(settings, "extraction_token", SecretStr(TOKEN))
    monkeypatch.setattr(settings, "extraction_model_url", URL)
    monkeypatch.setattr(settings, "extraction_model", "local-model")
    return provider


@pytest.fixture
def api(model):
    return TestClient(create_app(), headers=HEADERS)


@pytest.mark.parametrize(("read_only", "enabled", "code"), [
    (False, False, 404), (True, False, 403), (True, True, 403),
])
def test_off_and_demo_never_register_the_route(monkeypatch, model, read_only, enabled, code):
    monkeypatch.setattr(settings, "read_only", read_only)
    monkeypatch.setattr(settings, "extraction_enabled", enabled)
    monkeypatch.setattr(settings, "extraction_token", SecretStr(""))
    app = create_app()
    assert PATH not in app.openapi()["paths"]
    response = TestClient(app, headers=HEADERS).post(PATH, json=ITEM)
    assert response.status_code == code
    assert response.headers["cache-control"] == "no-store"
    model.assert_not_awaited()


@pytest.mark.parametrize(("field", "value"), [
    ("token", SecretStr("too-short")), ("token", SecretStr(" " * 36)),
    ("origin", ""), ("origin", "*"), ("origin", "null"), ("origin", ORIGIN + "/"),
    ("origin", "https://user@example.com"), ("origin", "http://example.org"),
    ("origin", "https://*.example.org"), ("origin", "https://localhost:"),
    ("origin", "https://EXAMPLE.org:443"),
    ("origin", ORIGIN + "?x=1"), ("origin", "https://example.org:90000"),
    ("model_url", "https://example.org/v1/chat/completions"), ("model", "  "),
])
def test_misconfigured_opt_in_fails_closed(monkeypatch, model, field, value):
    monkeypatch.setattr(settings, "extraction_" + field, value)
    with pytest.raises(ValueError) as error:
        create_app()
    assert TOKEN not in str(error.value)


@pytest.mark.parametrize(("changes", "code"), [
    ({"Authorization": ""}, 401), ({"Authorization": "Basic wrong"}, 401),
    ({"Authorization": "Bearer invalid"}, 401), ({"Origin": ""}, 403),
    ({"Origin": "null"}, 403), ({"Origin": ORIGIN + ".other.org"}, 403),
    ({"Sec-Fetch-Site": "same-site"}, 403), ({"Sec-Fetch-Site": "cross-site"}, 403),
])
def test_access_checks_precede_body_parsing(api, model, changes, code):
    response = api.post(PATH, headers=changes, content=b"not JSON")
    assert response.status_code == code
    assert response.headers["cache-control"] == "no-store"
    if code == 401:
        assert response.headers["www-authenticate"] == "Bearer"
    model.assert_not_awaited()


@pytest.mark.parametrize("name", ["Origin", "Authorization", "Sec-Fetch-Site", "Content-Type"])
def test_ambiguous_headers_are_rejected(model, name):
    headers = {**HEADERS, "Content-Type": "application/json"}
    response = TestClient(create_app()).post(PATH, headers=[*headers.items(), (name, headers[name])], json=ITEM)
    assert response.status_code in {400, 401, 403}
    model.assert_not_awaited()


def test_exact_support_only_and_no_project_or_request_metadata(api, model, caplog):
    caplog.set_level(logging.INFO)
    finding = {"field": "finding", "passage": ITEM["abstract"], "value": ITEM["abstract"]}
    model.return_value = {"suggestions": [
        finding, {**finding, "value": "Clinical performance improved."},
        {**finding, "approved": True}, {**finding, "passage": "unrelated"},
    ]}
    headers = {"Content-Type": "application/json; charset=utf-8", "X-Request-ID": "private-file-name"}
    response = api.post(PATH, json=ITEM, headers=headers)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-request-id"] != "private-file-name"
    assert response.json() == {"recordId": ITEM["recordId"], "suggestions": [finding]}
    model.assert_awaited_once_with(ITEM["abstract"], url=URL, model="local-model")
    for private in (ITEM["recordId"], ITEM["abstract"], TOKEN, "private-file-name"):
        assert private not in caplog.text
        assert private not in json.dumps(api.app.openapi())


def test_status_and_conclusion_do_not_displace_measures_or_results(api, model):
    evidence = [
        ("methods", "We randomized students to two groups."),
        ("population", "Thirty students participated."),
        ("outcome", "We assessed knowledge at 2 weeks."),
        ("outcome", "We assessed skills at 4 weeks."),
        ("outcome", "We assessed confidence at 6 weeks."),
        ("reported", "All participants completed the assessments."),
        ("finding", "Mean knowledge scores were 5 and 6."),
        ("finding", "Mean skill scores were 7 and 8."),
        ("finding", "Mean confidence scores were 2 and 3."),
        ("conclusion", "We found no statistically significant differences between the groups."),
    ]
    suggestions = [{"field": field, "passage": sentence, "value": sentence} for field, sentence in evidence]
    model.return_value = {"suggestions": suggestions}
    abstract = " ".join(sentence for _, sentence in evidence)
    response = api.post(PATH, json={"recordId": "1.1", "abstract": abstract})
    assert response.status_code == 200
    assert response.json() == {"recordId": "1.1", "suggestions": suggestions}


def test_protocol_and_successive_requests_remain_independent(api, model):
    for record_id in ["1.1", "3.10", "1.1"]:
        response = api.post(PATH, json={"recordId": record_id, "abstract": "Study protocol. No results."})
        assert response.json() == {"recordId": record_id, "suggestions": []}
    assert model.await_count == 3


def test_proxy_prefix_keeps_private_request_handling(model):
    api = TestClient(create_app(), root_path="/review", headers=HEADERS)
    response = api.post("/review" + PATH, json=ITEM, headers={"X-Request-ID": "client-chosen"})
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-request-id"] != "client-chosen"


@pytest.mark.parametrize(("payload", "status"), [
    (b"\xff", 400), (b'{"recordId":"1.1","abstract":"A","abstract":"B"}', 400),
    (b"[]", 422), (b'{"recordId":"1.1","abstract":"\\ud800"}', 422),
    (b'{"abstract":"Reviewer private text"}', 422),
    (b'{"recordId":"1.1","abstract":"A","notes":"Reviewer private text"}', 422),
])
def test_bad_input_never_echoes_the_body(api, model, payload, status):
    response = api.post(PATH, content=payload, headers={"Content-Type": "application/json"})
    assert response.status_code == status
    assert response.headers["cache-control"] == "no-store"
    assert "Reviewer private text" not in response.text
    model.assert_not_awaited()


def test_streamed_body_has_a_limit_even_without_content_length(api, model):
    data = iter([b'{"recordId":"1.1","abstract":"', b"A" * extractions.MAX_BODY, b'"}'])
    response = api.post(PATH, content=data, headers={"Content-Type": "application/json"})
    assert response.status_code == 400
    model.assert_not_awaited()


def test_model_limit_uses_utf16_and_never_truncates(monkeypatch, model):
    monkeypatch.setattr(settings, "extraction_max_units", 4)
    api = TestClient(create_app(), headers=HEADERS)
    assert api.post(PATH, json={**ITEM, "abstract": "𝛼𝛽a"}).status_code == 422
    assert api.post(PATH, json={**ITEM, "abstract": "𝛼𝛽"}).status_code == 200
    model.assert_awaited_once_with("𝛼𝛽", url=URL, model="local-model")


def test_media_types_and_query_strings(api, model):
    for headers in [
        {"Content-Type": "text/plain"}, {"Content-Type": "application/json; charset=utf-16"},
        {"Content-Encoding": "gzip"},
    ]:
        assert api.post(PATH, headers=headers, json=ITEM).status_code == 400
    assert api.post(PATH + "?id=1", json=ITEM).status_code == 400
    model.assert_not_awaited()


@pytest.mark.parametrize(("failure", "status"), [
    (httpx.ReadTimeout("private provider details"), 504),
    (RuntimeError("private provider details"), 502),
    ({"recordId": "1.2", "suggestions": []}, 502),
    ({"suggestions": [None] * 11}, 502),
])
def test_failures_are_generic_and_release_capacity(api, model, failure, status, caplog):
    model.side_effect = [failure, {"suggestions": []}]
    response = api.post(PATH, json=ITEM)
    assert response.status_code == status
    assert response.headers["cache-control"] == "no-store"
    assert "private provider details" not in response.text + caplog.text
    assert ITEM["abstract"] not in response.text + caplog.text
    assert api.post(PATH, json=ITEM).status_code == 200


def test_unexpected_error_is_not_logged_or_cached(monkeypatch, api, caplog):
    monkeypatch.setattr(extractions, "_read_input", AsyncMock(side_effect=RuntimeError(ITEM["abstract"])))
    response = api.post(PATH + "?id=sensitive", json=ITEM)
    assert response.status_code == 500
    assert response.headers["cache-control"] == "no-store"
    assert ITEM["abstract"] not in caplog.text + response.text
    assert "sensitive" not in response.text
    assert not any("sensitive" in r.message for r in caplog.records if r.name.startswith("bibmeded"))


def test_per_worker_quota_cannot_be_reset_by_changing_ids(monkeypatch, model):
    monkeypatch.setattr(settings, "extraction_per_minute", 1)
    api = TestClient(create_app(), headers=HEADERS)
    assert api.post(PATH, json={}).status_code == 422
    assert api.post(PATH, json=ITEM).status_code == 200
    response = api.post(PATH, json={**ITEM, "recordId": "2.3"})
    assert response.status_code == 429
    assert 1 <= int(response.headers["retry-after"]) <= 60
    model.assert_awaited_once()


@pytest.fixture
def blocked_model(model):
    started, cancelled = asyncio.Event(), asyncio.Event()

    async def hang(*args, **kwargs):
        started.set()
        try:
            await asyncio.Event().wait()
        finally:
            cancelled.set()

    model.side_effect = hang
    return started, cancelled


async def test_busy_and_timeout_stop_the_model_and_return_capacity(model, monkeypatch, blocked_model):
    started, cancelled = blocked_model
    monkeypatch.setattr(extractions, "MODEL_TIMEOUT", 0.25)
    transport = httpx.ASGITransport(app=create_app())
    async with httpx.AsyncClient(transport=transport, base_url=ORIGIN, headers=HEADERS) as client:
        first = asyncio.create_task(client.post(PATH, json=ITEM))
        await asyncio.wait_for(started.wait(), timeout=2)
        busy = await client.post(PATH, json=ITEM)
        assert busy.status_code == 429
        assert (await first).status_code == 504
        assert cancelled.is_set()
        model.side_effect = None
        assert (await client.post(PATH, json=ITEM)).status_code == 200


async def test_disconnect_cancels_the_call(blocked_model):
    started, cancelled = blocked_model

    async def receive():
        await started.wait()
        return {"type": "http.disconnect"}

    scope = {"type": "http", "method": "POST", "path": PATH}
    with pytest.raises(ClientDisconnect):
        await asyncio.wait_for(extractions._extract(
            Request(scope, receive), ExtractionRequest.model_validate(ITEM), settings,
        ), timeout=2)
    assert cancelled.is_set()
