import logging
from datetime import date
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

logger = logging.getLogger(__name__)

from bibmeded.analysis.corpus import corpus_fingerprint
from bibmeded.analysis.authors import analyze_author_productivity
from bibmeded.database import get_db
from bibmeded.models import AnalysisRun, Author, Publication, SearchProject
from bibmeded.models.methodology import MethodologyStep
from bibmeded.services.export_generators import (
    generate_bibtex,
    generate_bundle,
    generate_csv,
    generate_json,
    generate_methodology,
    project_prisma_counts,
    generate_ris,
    generate_wos_plaintext,
    slugify,
)
from bibmeded.services.prisma import PrismaCounts, render_svg
from bibmeded.services.screening import ScreeningDecisionLog, load_decision_log
from bibmeded.services.reporting_checklist import generate_biblio, generate_prisma_s

router = APIRouter(prefix="/api/projects/{project_id}/export", tags=["export"])


def _get_project_and_pubs(
    project_id: int, db: Session, *, with_affiliations: bool = False
) -> tuple[SearchProject, list[Publication]]:
    project = db.get(SearchProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    query_ids = [q.id for q in project.queries]
    if not query_ids:
        return project, []
    authors = joinedload(Publication.authors)
    if with_affiliations:
        authors = authors.selectinload(Author.affiliations)
    pubs = (
        db.query(Publication)
        .options(authors, joinedload(Publication.journal), joinedload(Publication.keywords))
        .filter(Publication.query_id.in_(query_ids), Publication.excluded == False)
        .order_by(Publication.year.desc())
        .all()
    )
    return project, pubs


def _get_exclusion_summary(project_id: int, db: Session) -> dict[tuple[str | None, str | None], int]:
    """Counts of records excluded in this project, keyed by (screening_stage, reason)."""
    project = db.get(SearchProject, project_id)
    if not project:
        return {}
    query_ids = [q.id for q in project.queries]
    if not query_ids:
        return {}
    rows = (
        db.query(Publication.screening_stage, Publication.exclusion_reason, func.count(Publication.id))
        .filter(Publication.query_id.in_(query_ids), Publication.excluded == True)
        .group_by(Publication.screening_stage, Publication.exclusion_reason)
        .all()
    )
    return {(stage, reason): count for stage, reason, count in rows}


def _get_project_and_steps(project_id: int, db: Session) -> tuple[SearchProject, list[MethodologyStep]]:
    project = db.get(SearchProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    query_ids = [q.id for q in project.queries]
    if not query_ids:
        return project, []
    steps = (
        db.query(MethodologyStep)
        .filter(MethodologyStep.query_id.in_(query_ids))
        .order_by(MethodologyStep.query_id, MethodologyStep.step_order)
        .all()
    )
    return project, steps


def _get_decision_log(project: SearchProject, db: Session, *, with_publications: bool) -> ScreeningDecisionLog:
    return load_decision_log(
        db, project.id, [q.id for q in project.queries], with_publications=with_publications
    )


def _attachment(filename: str) -> dict[str, str]:
    if filename.isascii():
        return {"Content-Disposition": f'attachment; filename="{filename}"'}
    # Starlette encodes headers as Latin-1. RFC 6266 allows a UTF-8 name
    # alongside an ASCII fallback for clients that ignore filename*.
    fallback = filename.encode("ascii", "ignore").decode("ascii").lstrip("-")
    disposition = f'attachment; filename="bibmeded-{fallback}"; filename*=UTF-8\'\'{quote(filename, safe="")}'
    return {"Content-Disposition": disposition}


def _biblio_for_project(project: SearchProject, steps: list[MethodologyStep],
                        exclusions: dict[tuple[str | None, str | None], int],
                        included_count: int, db: Session) -> str:
    runs = (db.query(AnalysisRun.analysis_type, AnalysisRun.parameters)
            .filter_by(project_id=project.id).order_by(AnalysisRun.analysis_type, AnalysisRun.id).all())
    return generate_biblio(
        project.name, steps, queries=project.queries, date_start=project.date_range_start,
        date_end=project.date_range_end, exclusions=exclusions, included_count=included_count,
        analyses=[(kind, (params or {}).get("bibmeded_version")) for kind, params in runs],
    )


@router.get("/checklist")
def export_checklist(project_id: int, guideline: Literal["biblio", "prisma-s"] = "biblio",
                     db: Session = Depends(get_db)):
    project, steps = _get_project_and_steps(project_id, db)
    if guideline == "prisma-s":
        content = generate_prisma_s(project.name, steps, queries=project.queries)
        extension, media_type = "txt", "text/plain"
    else:
        included_count = db.query(Publication).filter_by(project_id=project.id, excluded=False).count()
        content = _biblio_for_project(project, steps, _get_exclusion_summary(project.id, db), included_count, db)
        extension, media_type = "md", "text/markdown"
    filename = f"{slugify(project.name)}-{guideline}-{date.today().isoformat()}.{extension}"
    return StreamingResponse(iter([content]), media_type=media_type, headers=_attachment(filename))


@router.get("/csv")
def export_csv(project_id: int, db: Session = Depends(get_db)):
    project, pubs = _get_project_and_pubs(project_id, db)
    filename = f"{slugify(project.name)}-{date.today().isoformat()}.csv"
    return StreamingResponse(
        iter([generate_csv(pubs)]),
        media_type="text/csv",
        headers=_attachment(filename),
    )


@router.get("/ris")
def export_ris(project_id: int, db: Session = Depends(get_db)):
    project, pubs = _get_project_and_pubs(project_id, db)
    filename = f"{slugify(project.name)}-{date.today().isoformat()}.ris"
    return StreamingResponse(
        iter([generate_ris(pubs)]),
        media_type="application/x-research-info-systems",
        headers=_attachment(filename),
    )


@router.get("/wos")
def export_wos(project_id: int, db: Session = Depends(get_db)):
    """Web of Science tagged plain text for VOSviewer and bibliometrix."""
    project, pubs = _get_project_and_pubs(project_id, db, with_affiliations=True)
    filename = f"{slugify(project.name)}-wos-{date.today().isoformat()}.txt"
    return StreamingResponse(
        iter([generate_wos_plaintext(pubs)]),
        media_type="text/plain; charset=utf-8",
        headers=_attachment(filename),
    )


@router.get("/bibtex")
def export_bibtex(project_id: int, db: Session = Depends(get_db)):
    project, pubs = _get_project_and_pubs(project_id, db)
    filename = f"{slugify(project.name)}-{date.today().isoformat()}.bib"
    return StreamingResponse(
        iter([generate_bibtex(pubs)]),
        media_type="application/x-bibtex",
        headers=_attachment(filename),
    )


@router.get("/json")
def export_json(project_id: int, db: Session = Depends(get_db)):
    """Versioned JSON export for programmatic / notebook consumers."""
    project, pubs = _get_project_and_pubs(project_id, db)
    filename = f"{slugify(project.name)}-{date.today().isoformat()}.json"
    return StreamingResponse(
        iter([generate_json(project.name, pubs)]),
        media_type="application/json",
        headers=_attachment(filename),
    )


class FlowSummary(BaseModel):
    identified: int | None
    duplicates: int | None
    other_removed: int | None
    included: int
    incomplete: bool
    capped: bool


def _included_count(project: SearchProject, db: Session) -> int | None:
    # Fall back to the methodology trace only when there are no publication rows.
    total, included = db.query(
        func.count(Publication.id), func.count().filter(Publication.excluded.is_(False)),
    ).filter(Publication.query_id.in_([q.id for q in project.queries])).one()
    return included if total else None


def _project_flow(project_id: int, db: Session) -> tuple[SearchProject, PrismaCounts]:
    project, steps = _get_project_and_steps(project_id, db)
    exclusion_summary = _get_exclusion_summary(project_id, db)
    included_count = _included_count(project, db)
    return project, project_prisma_counts(steps, exclusion_summary, included_count, project.queries)


@router.get("/prisma/counts")
def prisma_counts(project_id: int, db: Session = Depends(get_db)) -> FlowSummary:
    _, counts = _project_flow(project_id, db)
    return FlowSummary(
        identified=None if counts.unknown_identified else counts.total_identified,
        duplicates=None if counts.unknown_duplicates else counts.duplicates_removed,
        other_removed=counts.other_removed_before_screening,
        included=counts.included,
        incomplete=counts.incomplete,
        capped=counts.capped,
    )


@router.get("/prisma")
def export_prisma(project_id: int, db: Session = Depends(get_db)):
    project, counts = _project_flow(project_id, db)
    filename = f"{slugify(project.name)}-prisma-{date.today().isoformat()}.svg"
    return StreamingResponse(
        iter([render_svg(counts, project.name)]),
        media_type="image/svg+xml",
        headers=_attachment(filename),
    )


@router.get("/methodology")
def export_methodology(project_id: int, db: Session = Depends(get_db)):
    project, steps = _get_project_and_steps(project_id, db)
    exclusion_summary = _get_exclusion_summary(project_id, db)
    fingerprint = corpus_fingerprint(db, project_id)
    included = _included_count(project, db)
    author_productivity = analyze_author_productivity(db, project_id)
    if fingerprint != corpus_fingerprint(db, project_id):
        raise HTTPException(status_code=409, detail="Corpus changed during export. Please retry.")
    author_productivity["corpus_fingerprint"] = fingerprint
    decision_log = _get_decision_log(project, db, with_publications=False)
    filename = f"{slugify(project.name)}-methodology-{date.today().isoformat()}.txt"
    return StreamingResponse(
        iter([generate_methodology(project.name, steps, exclusion_summary, decision_log, author_productivity,
                                   included_count=included)]),
        media_type="text/plain",
        headers=_attachment(filename),
    )


@router.get("/bundle")
def export_bundle(project_id: int, db: Session = Depends(get_db)):
    """Single .zip with CSV + RIS + WoS plain text + JSON + methodology + PRISMA SVG + screening
    decision log CSV + manifest.

    Intended for journal submission: bundles everything a JOSS / systematic review reviewer
    needs to reproduce the methodology in one download.
    """
    project, pubs = _get_project_and_pubs(project_id, db, with_affiliations=True)
    _, steps = _get_project_and_steps(project_id, db)
    exclusion_summary = _get_exclusion_summary(project_id, db)
    fingerprint = corpus_fingerprint(db, project_id)
    author_productivity = analyze_author_productivity(db, project_id)
    if fingerprint != corpus_fingerprint(db, project_id):
        raise HTTPException(status_code=409, detail="Corpus changed during export. Please retry.")
    author_productivity["corpus_fingerprint"] = fingerprint
    decision_log = _get_decision_log(project, db, with_publications=True)
    included = len(pubs) if pubs or exclusion_summary else None
    flow = project_prisma_counts(steps, exclusion_summary, included, project.queries)
    filename = f"{slugify(project.name)}-bundle-{date.today().isoformat()}.zip"
    return StreamingResponse(
        iter([generate_bundle(
            project.name, pubs, steps, exclusion_summary, decision_log, author_productivity,
            biblio=_biblio_for_project(project, steps, exclusion_summary, len(pubs), db),
            prisma_s=generate_prisma_s(project.name, steps, queries=project.queries),
            prisma_svg=render_svg(flow, project.name),
        )]),
        media_type="application/zip",
        headers=_attachment(filename),
    )
