from datetime import datetime, timezone
from io import BytesIO
from zipfile import ZipFile

from bibmeded.models import MethodologyStep, Publication, QueryStatus, SearchProject, SearchQuery


def _search(db, project, source, size, *, duplicate=0, capped=0, logged=True):
    query = SearchQuery(project_id=project.id, database=source, status=QueryStatus.completed,
                        query_string="nursing", raw_result_count=size, duplicate_count=duplicate,
                        result_count=size - duplicate - capped)
    db.add(query)
    db.flush()
    if logged:
        for order, (phase, before, after, affected) in enumerate([
            ("search", 0, size, 0), ("fetch", size - capped, query.result_count, 0),
            ("dedup", size - capped, query.result_count, duplicate)
        ]):
            db.add(MethodologyStep(query_id=query.id, step_order=order, phase=phase, source=source,
                                   timestamp=datetime.now(timezone.utc), records_in=before, records_out=after,
                                   action=phase, records_affected=affected, parameters={"retrieved_ids": size - capped}))
    for i in range(query.result_count):
        db.add(Publication(query_id=query.id, project_id=project.id, title=f"{source} {i}"))
    db.commit()
    return query


def test_project_flow_matches_export_across_searches(db, client):
    project = SearchProject(name="Nursing")
    db.add(project)
    db.flush()
    first = _search(db, project, "pubmed", 3)
    db.add(MethodologyStep(query_id=first.id, step_order=4, phase="enrichment", source="icite",
                           timestamp=datetime.now(timezone.utc), records_in=3, records_out=0,
                           action="failed", records_affected=3, parameters={"status": "failed"}))
    _search(db, project, "openalex", 2)
    url = f"/api/projects/{project.id}/export/prisma"
    assert client.get(url + "/counts").json() == {
        "identified": 5, "duplicates": 0, "other_removed": 0, "included": 5, "incomplete": False, "capped": False,
    }
    assert "Records identified (5)" in client.get(url).text
    _search(db, project, "pubmed", 6, duplicate=1, capped=3)
    pub = db.query(Publication).filter_by(project_id=project.id).first()
    client.put(f"/api/projects/{project.id}/publications/{pub.id}/screening",
               json={"excluded": True, "reason": "wrong_population"}).raise_for_status()
    assert client.get(url + "/counts").json() == {
        "identified": 11, "duplicates": 1, "other_removed": 3, "included": 6, "incomplete": False, "capped": True,
    }
    assert "Records identified (11)" in client.get(url).text


def test_incomplete_flow_never_substitutes_last_search_or_silent_zero(db, client):
    project = SearchProject(name="Old records")
    db.add(project)
    db.flush()
    _search(db, project, "pubmed", 3, logged=False)
    second = _search(db, project, "openalex", 2, logged=False)
    url = f"/api/projects/{project.id}/export/prisma/counts"
    summary = client.get(url).json()
    assert summary["identified"] == summary["included"] == 5
    assert summary["incomplete"]
    svg = client.get(f"/api/projects/{project.id}/export/prisma").text
    assert "Records identified (5)" in svg and "Incomplete history" in svg
    with ZipFile(BytesIO(client.get(f"/api/projects/{project.id}/export/bundle").content)) as bundle:
        assert bundle.read(next(n for n in bundle.namelist() if n.endswith(".svg"))).decode() == svg
    second.status = QueryStatus.failed
    db.commit()
    assert client.get(url).json()["identified"] is None
    partial = client.get(f"/api/projects/{project.id}/export/prisma").text
    assert "Records screened (unknown)" in partial
    assert "Studies included in review (5)" in partial
    assert client.get("/api/projects/99999/export/prisma/counts").status_code == 404
