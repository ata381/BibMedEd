"""Persist a parsed reference collection without dispatching a live search."""

from collections import Counter
from datetime import datetime, timezone
from itertools import batched

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from bibmeded.models import (
    Author, Journal, Keyword, KeywordType, MethodologyStep, Publication, QueryStatus,
    SearchProject, SearchQuery, publication_authors,
)
from bibmeded.schemas.reference_import import ImportedReference, ReferenceImport
from bibmeded.services.cleaning import normalize_name


def _deduplicate(records: list[ImportedReference]) -> tuple[list[ImportedReference], Counter[str]]:
    # Match the browser preview. A later duplicate can supply a missing identifier,
    # but must not overwrite metadata or join two already distinct publications.
    by_doi: dict[str, ImportedReference] = {}
    by_pmid: dict[str, ImportedReference] = {}
    kept = []
    removed = Counter()
    for record in records:
        doi_match = by_doi.get(record.doi) if record.doi else None
        pmid_match = by_pmid.get(record.pmid) if record.pmid else None
        winner = doi_match or pmid_match
        if winner is None:
            winner = record.model_copy()
            kept.append(winner)
        else:
            removed["doi" if doi_match else "pmid"] += 1
        if record.doi and not doi_match:
            by_doi[record.doi] = winner
            winner.doi = winner.doi or record.doi
        if record.pmid and not pmid_match:
            by_pmid[record.pmid] = winner
            winner.pmid = winner.pmid or record.pmid
    return kept, removed


def _ensure_keywords(db: Session, records: list[ImportedReference]) -> None:
    # Take unique-key locks in one order across the entire import, even when
    # simultaneous imports encounter the same terms in opposite batches.
    insert = pg_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    statement = insert(Keyword.__table__).on_conflict_do_nothing(index_elements=["term", "type"])
    terms = sorted({term for record in records for term in record.keywords})
    for group in batched(terms, 500):
        db.execute(statement, [
            {"term": term, "type": KeywordType.author_keyword, "term_normalized": normalize_name(term)}
            for term in group
        ])


def _save_records(db: Session, query: SearchQuery, records: list[ImportedReference]) -> None:
    _ensure_keywords(db, records)
    # Leave name_normalized unset to keep unverified file authors out of the
    # live workers' global name cache. A file cannot establish ORCID or affiliation.
    authors: dict[tuple[str, int], Author] = {}
    journals: dict[str, Journal] = {}
    for batch in batched(records, 250):
        keywords = {}
        terms = {term for record in batch for term in record.keywords}
        for group in batched(sorted(terms), 500):
            existing = db.scalars(select(Keyword).where(
                Keyword.type == KeywordType.author_keyword, Keyword.term.in_(group),
            ))
            keywords.update((kw.term, kw) for kw in existing)
        publications = []
        bylines = []
        for record in batch:
            # Same-name coauthors need distinct links in the ordered byline.
            occurrences = Counter()
            byline = []
            for name in record.authors:
                key = (name, occurrences[name])
                occurrences[name] += 1
                if key not in authors:
                    authors[key] = Author(name=name)
                    db.add(authors[key])
                byline.append(authors[key])
            bylines.append(byline)
            if record.journal and record.journal not in journals:
                journals[record.journal] = Journal(name=record.journal)
            identifiers = {k: v for k, v in (("doi", record.doi), ("pmid", record.pmid)) if v}
            publications.append(Publication(
                project_id=query.project_id, query_id=query.id, source_database=record.format,
                doi=record.doi, pmid=record.pmid, external_ids=identifiers,
                title=record.title, abstract=record.abstract, year=record.year,
                publication_type=record.type, citation_count=record.citations,
                journal=journals.get(record.journal), keywords=[keywords[k] for k in dict.fromkeys(record.keywords)],
            ))
        db.add_all(publications)
        db.flush()
        links = [
            {"publication_id": pub.id, "author_id": author.id, "author_position": pos}
            for pub, byline in zip(publications, bylines, strict=True)
            for pos, author in enumerate(byline)
        ]
        if links:
            db.execute(publication_authors.insert(), links)


def import_project(db: Session, body: ReferenceImport) -> SearchProject:
    """Write all import data in the caller's transaction."""
    records, removed = _deduplicate(body.records)
    project = SearchProject(name=body.name)
    db.add(project)
    db.flush()
    query = SearchQuery(
        project_id=project.id, database="import", query_string="", status=QueryStatus.completed,
        raw_result_count=len(body.records), result_count=len(records), duplicate_count=removed.total(),
    )
    db.add(query)
    db.flush()
    _save_records(db, query, records)

    now = datetime.now(timezone.utc)
    formats = Counter(r.format for r in body.records)
    for order, (kind, count) in enumerate(formats.items(), start=1):
        source = "RIS" if kind == "ris" else "BibTeX"
        db.add(MethodologyStep(
            query_id=query.id, step_order=order, phase="import", source=f"{source} import",
            action=f"Imported parsed {source} references. No database search was run.",
            records_in=count, records_out=count, records_affected=0, timestamp=now,
            parameters={"format": kind, "imported_at": now.isoformat()},
        ))
    db.add(MethodologyStep(
        query_id=query.id, step_order=len(formats) + 1, phase="dedup", source="Reference import",
        action="Removed duplicate references from the import", records_in=len(body.records),
        records_out=len(records), records_affected=removed.total(), timestamp=now,
        parameters={"imported": True, "method": "Exact match, keep first and fill missing identifiers",
                    "fields": "normalized DOI or PMID", "removed_by": dict(removed)},
    ))
    db.flush()
    return project
