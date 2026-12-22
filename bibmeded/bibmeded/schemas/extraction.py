"""Wire models and evidence checks for a single source copy."""

import json
import math
import re
import unicodedata
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator


def _unique_keys(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return result


def _finite_number(token: str) -> float:
    number = float(token)
    if not math.isfinite(number):
        raise ValueError("Non-finite number")
    return number


def strict_loads(data: bytes | str) -> object:
    """Reject ambiguous JSON, including implicitly detected UTF-16 and UTF-32."""
    try:
        if isinstance(data, bytes):
            data = data.decode("utf-8")
        return json.loads(
            data, object_pairs_hook=_unique_keys, parse_float=_finite_number, parse_constant=_finite_number,
        )
    except (ValueError, RecursionError):
        raise ValueError("Invalid JSON") from None


_RECORD_ID = r"^(?:[1-9]|[1-4][0-9]|50)\.(?:[1-9][0-9]{0,3}|10000)$"
_RecordId = Annotated[str, Field(pattern=_RECORD_ID)]
_UNSAFE_TEXT = re.compile(
    r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]|<(?:[!?]|/?[a-zA-Z][^<>]*>)"
)


def _check_text(text: str, limit: int) -> str:
    # Browser offsets and lengths count UTF-16 code units, including surrogate pairs.
    if "\x00" in text or not re.search(r"[^\s\ufeff]", text) or len(text.encode("utf-16-le")) > 2 * limit:
        raise ValueError("Invalid text")
    return text


class _WireModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)


class ExtractionRequest(_WireModel):
    record_id: _RecordId = Field(alias="recordId", repr=False)
    abstract: str = Field(min_length=1, max_length=100_000, repr=False)

    @field_validator("abstract")
    @classmethod
    def valid_abstract(cls, text: str) -> str:
        return _check_text(text, 100_000)


class Suggestion(_WireModel):
    field: Literal["methods", "population", "outcome", "finding"]
    value: str = Field(min_length=1, max_length=1000, repr=False)
    passage: str = Field(min_length=1, max_length=1000, repr=False)

    @field_validator("value", "passage")
    @classmethod
    def plain_text(cls, text: str) -> str:
        if _UNSAFE_TEXT.search(text):
            raise ValueError("Expected plain text")
        return _check_text(text, 1000)


class ExtractionResponse(_WireModel):
    record_id: _RecordId = Field(alias="recordId", repr=False)
    suggestions: list[Suggestion] = Field(max_length=6)


def validate_candidates(request: ExtractionRequest, raw: object) -> ExtractionResponse:
    """Retain only extractive candidates. Source identity always comes from the caller."""
    if not isinstance(raw, dict) or raw.keys() != {"suggestions"}:
        raise ValueError("Invalid extraction envelope")
    entries = raw["suggestions"]
    if not isinstance(entries, list) or len(entries) > 6:
        raise ValueError("Invalid suggestions list")

    accepted: list[Suggestion] = []
    fields: set[str] = set()
    findings: set[str] = set()
    for entry in entries:
        try:
            item = Suggestion.model_validate(entry)
        except ValidationError:
            continue
        if item.passage not in request.abstract or item.value not in item.passage:
            continue
        if item.field == "finding":
            # A shortened value can drop a negation or denominator that is
            # present in the supporting excerpt. Show the complete excerpt.
            item = item.model_copy(update={"value": item.passage})
            key = " ".join(unicodedata.normalize("NFC", item.value).replace("\ufeff", " ").split()).casefold()
            if key in findings or len(findings) >= 3:
                continue
            findings.add(key)
        elif item.field in fields:
            continue
        else:
            fields.add(item.field)
        accepted.append(item)
    return ExtractionResponse(recordId=request.record_id, suggestions=accepted)
