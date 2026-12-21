import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationInfo, field_validator

from bibmeded.services.cleaning import _normalize_doi


Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, pattern=r"^[^\x00]+$")]
Label = Annotated[Text, Field(max_length=255)]
ReferenceFormat = Literal["ris", "bibtex", "pubmed", "scopus", "wos"]

# File provenance must stay distinct from live sources, especially the PubMed adapter.
IMPORT_SOURCES: dict[ReferenceFormat, str] = {
    "ris": "ris", "bibtex": "bibtex", "pubmed": "pubmed_nbib",
    "scopus": "scopus_csv", "wos": "wos_txt",
}


class ImportedReference(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    format: ReferenceFormat
    title: Annotated[Text, Field(max_length=10_000)]
    authors: list[Label] = Field(default_factory=list, max_length=500)
    year: int | None = Field(default=None, ge=1000, le=9999)
    journal: Annotated[Text, Field(max_length=500)] | None = None
    doi: str | None = None
    pmid: str | None = None
    abstract: Annotated[Text, Field(max_length=100_000)] | None = None
    keywords: list[Label] = Field(default_factory=list, max_length=500)
    indexed_keywords: list[Annotated[int, Field(ge=0)]] = Field(
        alias="indexedKeywords", default_factory=list, max_length=500,
    )
    type: Annotated[Text, Field(max_length=100)] | None = None
    citations: int | None = Field(default=None, ge=0, le=2_147_483_647)

    @field_validator("indexed_keywords")
    @classmethod
    def valid_indexed_keywords(cls, indices: list[int], info: ValidationInfo) -> list[int]:
        if info.data.get("format") not in ("pubmed", "scopus", "wos"):
            raise ValueError("Only database files can identify indexed keywords")
        if indices != sorted(set(indices)) or (indices and indices[-1] >= len(info.data.get("keywords", []))):
            raise ValueError("Indexed keywords must be sorted, unique positions within keywords")
        return indices

    @field_validator("doi")
    @classmethod
    def normalized_doi(cls, value: str | None) -> str | None:
        if value is None:
            return None
        doi = _normalize_doi(re.sub(r"^https?://dx\.doi\.org/", "", value.strip(), flags=re.I))
        if not doi or len(doi) > 255 or not re.fullmatch(r"10\.[0-9]{4,9}/[^\s\x00]+", doi):
            raise ValueError("Invalid DOI")
        return doi

    @field_validator("pmid")
    @classmethod
    def normalized_pmid(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not re.fullmatch(r"[0-9]{1,10}", value) or not int(value):
            raise ValueError("Invalid PMID")
        return str(int(value))


class ReferenceImport(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    name: Label
    records: list[ImportedReference] = Field(min_length=1, max_length=10_000)
