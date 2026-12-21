import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Query
from fastapi.exceptions import RequestValidationError
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload
from bibmeded.database import get_db
from bibmeded.models import Author, Publication, SearchProject
from bibmeded.models.screening import REVIEWER_LABEL_MAX_LENGTH
from bibmeded.schemas.publication import (
    REVIEWER_HEADER,
    REVIEWER_HEADER_DESCRIPTION,
    REVIEWER_LABEL_PATTERN,
    STAGE_CONTRADICTION_MESSAGE,
    BulkExcludeRequest,
    BulkExcludeResponse,
    PublicationListResponse,
    PublicationResponse,
    SetScreeningStateRequest,
    ToggleExcludeRequest,
    ToggleExcludeResponse,
)
from bibmeded.services.screening import (
    INCLUDED,
    TOGGLE_SOURCE,
    ScreeningState,
    apply_screening_state,
    exclude_by_citation_threshold,
    reviewed_expression,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/projects/{project_id}/publications", tags=["publications"])

ReviewerLabel = Annotated[
    str | None,
    Header(
        alias=REVIEWER_HEADER,
        pattern=REVIEWER_LABEL_PATTERN,
        max_length=REVIEWER_LABEL_MAX_LENGTH,
        description=REVIEWER_HEADER_DESCRIPTION,
    ),
]

@router.get("", response_model=PublicationListResponse)
def list_publications(
    project_id: int,
    sort_by: str = Query("year", json_schema_extra={"enum": ["year", "title", "citation_count"]}),
    order: str = Query("desc", json_schema_extra={"enum": ["asc", "desc"]}),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    q: str = Query("", max_length=250),
    decision: Literal["all", "included", "excluded", "undecided", "in_analysis"] = "all",
    db: Session = Depends(get_db),
):
    """Filter before pagination. All counters except matching_count cover the full project."""
    project = db.get(SearchProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    query_ids = [q.id for q in project.queries]
    if not query_ids:
        return PublicationListResponse(total=0, items=[])
    base = db.query(Publication).filter(Publication.query_id.in_(query_ids))
    reviewed = reviewed_expression()
    included = Publication.excluded.is_(False)
    total, excluded_count, reviewed_count, zero_citation_count, missing_citation_count = base.with_entities(
        func.count(Publication.id),
        func.count().filter(Publication.excluded.is_(True)),
        func.count().filter(reviewed),
        func.count().filter(included, Publication.citation_count == 0),
        func.count().filter(included, Publication.citation_count.is_(None)),
    ).one()

    term = q.strip()
    if term:
        base = base.filter(or_(
            *(column.icontains(term, autoescape=True) for column in (
                Publication.title, Publication.abstract, Publication.pmid, Publication.doi,
            )),
            Publication.authors.any(Author.name.icontains(term, autoescape=True)),
        ))
    if decision == "excluded":
        base = base.filter(Publication.excluded.is_(True))
    elif decision == "in_analysis":
        base = base.filter(included)
    elif decision == "included":
        base = base.filter(included, reviewed)
    elif decision == "undecided":
        base = base.filter(~reviewed)
    matched = base.count() if term or decision != "all" else total
    sort_col = {"title": Publication.title, "citation_count": Publication.citation_count}.get(sort_by, Publication.year)
    if order == "desc":
        sort_col = sort_col.desc()
        id_col = Publication.id.desc()
    else:
        sort_col = sort_col.asc()
        id_col = Publication.id.asc()
    publications = (
        base.add_columns(reviewed)
        .options(joinedload(Publication.authors), joinedload(Publication.journal))
        .order_by(sort_col.nulls_last(), id_col).offset(offset).limit(limit).all()
    )
    items = []
    skipped = 0
    for pub, is_reviewed in publications:
        try:
            item = PublicationResponse(
                source_database=pub.source_database, reviewed=is_reviewed,
                id=pub.id, pmid=pub.pmid or "", doi=pub.doi, title=pub.title or "Untitled",
                abstract=pub.abstract, year=pub.year, publication_type=pub.publication_type,
                citation_count=pub.citation_count, excluded=pub.excluded,
                exclusion_reason=pub.exclusion_reason, screening_stage=pub.screening_stage,
                journal_name=pub.journal.name if pub.journal else None,
                authors=[{"id": a.id, "name": a.name, "orcid": a.orcid} for a in pub.authors],
            )
            items.append(item)
        except Exception as exc:
            skipped += 1
            logger.warning("Skipping malformed publication id=%s: %s", pub.id, exc, exc_info=True)
    if skipped:
        logger.info("list_publications: %d malformed publications skipped out of %d returned", skipped, len(publications))
    return PublicationListResponse(total=total, excluded_count=excluded_count, items=items,
                                   matching_count=matched, reviewed_count=reviewed_count,
                                   zero_citation_count=zero_citation_count, missing_citation_count=missing_citation_count)


@router.post("/bulk-exclude", response_model=BulkExcludeResponse)
def bulk_exclude(
    project_id: int,
    body: BulkExcludeRequest,
    reviewer: ReviewerLabel = None,
    db: Session = Depends(get_db),
):
    """Exclude publications with a known citation_count at or below the threshold; stamps
    every affected row with the supplied PRISMA exclusion reason and screening stage
    (stage rule in ``schemas.publication._StagedExclusionRequest``) and logs one
    screening decision per excluded publication."""
    project = db.get(SearchProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    query_ids = [q.id for q in project.queries]
    if not query_ids:
        return BulkExcludeResponse(excluded_count=0, reason=body.reason, screening_stage=body.resolved_screening_stage)
    updated = exclude_by_citation_threshold(
        db,
        project_id=project.id,
        query_ids=query_ids,
        citation_threshold=body.citation_threshold,
        target=ScreeningState(True, body.reason, body.resolved_screening_stage),
        reviewer=reviewer,
    )
    db.commit()
    return BulkExcludeResponse(excluded_count=updated, reason=body.reason, screening_stage=body.resolved_screening_stage)


@router.put("/{publication_id}/screening", response_model=ToggleExcludeResponse)
def set_screening_state(
    project_id: int,
    publication_id: int,
    body: SetScreeningStateRequest,
    reviewer: ReviewerLabel = None,
    db: Session = Depends(get_db),
):
    """Set a publication's screening state explicitly and idempotently."""
    project = db.get(SearchProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    pub = db.get(Publication, publication_id, with_for_update={"key_share": True})
    if not pub:
        raise HTTPException(status_code=404, detail="Publication not found")
    project_query_ids = {q.id for q in project.queries}
    if pub.query_id not in project_query_ids:
        raise HTTPException(status_code=404, detail="Publication not found")
    target = (
        ScreeningState(True, body.reason or "other", body.resolved_screening_stage)
        if body.excluded
        else INCLUDED
    )
    apply_screening_state(db, pub, target, reviewer=reviewer, source=TOGGLE_SOURCE, reviewed=body.reviewed)
    db.commit()
    return ToggleExcludeResponse(
        id=pub.id,
        excluded=pub.excluded,
        exclusion_reason=pub.exclusion_reason,
        screening_stage=pub.screening_stage,
    )


@router.patch("/{publication_id}/exclude", response_model=ToggleExcludeResponse)
def toggle_exclude(
    project_id: int,
    publication_id: int,
    body: ToggleExcludeRequest | None = Body(default=None),
    reviewer: ReviewerLabel = None,
    db: Session = Depends(get_db),
):
    """Toggle a publication between included and excluded. Excluding records the
    PRISMA reason (default ``other``) and screening stage (``full_text`` for
    ``fulltext_unavailable``, else ``title_abstract``, unless given) and rejects
    ``fulltext_unavailable`` at ``title_abstract`` with 422; re-including clears
    both and ignores the body. Each toggle logs one screening decision."""
    project = db.get(SearchProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    # Locked on Postgres so two concurrent toggles log consecutive states rather
    # than two decisions that both start from the same snapshot. FOR NO KEY
    # UPDATE is enough because only non-key columns change, and it does not block
    # the worker's KEY SHARE locks from inserting author and keyword links.
    pub = db.get(Publication, publication_id, with_for_update={"key_share": True})
    if not pub:
        raise HTTPException(status_code=404, detail="Publication not found")
    project_query_ids = {q.id for q in project.queries}
    if pub.query_id not in project_query_ids:
        raise HTTPException(status_code=404, detail="Publication not found")
    body = body or ToggleExcludeRequest()
    if not pub.excluded and body.contradicts_stage_rule:
        # Same response shape as a Pydantic body error, which is what this check
        # returned while it was a model validator.
        raise RequestValidationError(
            [
                {
                    "type": "value_error",
                    "loc": ("body",),
                    "msg": f"Value error, {STAGE_CONTRADICTION_MESSAGE}",
                    "input": body.model_dump(exclude_unset=True),
                }
            ]
        )
    if pub.excluded:
        target = INCLUDED
    else:
        target = ScreeningState(True, body.reason or "other", body.resolved_screening_stage)
    apply_screening_state(db, pub, target, reviewer=reviewer, source=TOGGLE_SOURCE)
    db.commit()
    return ToggleExcludeResponse(
        id=pub.id,
        excluded=pub.excluded,
        exclusion_reason=pub.exclusion_reason,
        screening_stage=pub.screening_stage,
    )
