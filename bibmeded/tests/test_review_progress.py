from bibmeded.models import Author, Publication, ScreeningDecision, SearchProject, SearchQuery


def test_review_queue_and_filters_cover_all_pages(db, client):
    project = SearchProject(name="Nursing")
    db.add(project)
    db.flush()
    query = SearchQuery(project_id=project.id, query_string="nursing")
    db.add(query)
    db.flush()
    for i in range(25):
        db.add(Publication(query_id=query.id, project_id=project.id, title=f"Clinical {i}", citation_count=i))
    pub = Publication(query_id=query.id, project_id=project.id, title="Community practice",
                      abstract="Rural placements 50%_completed", doi="10.1000/test", pmid="123456",
                      source_database="openalex", authors=[Author(name="Jones")])
    db.add(pub)
    db.commit()
    url = f"/api/projects/{project.id}/publications"
    first = client.get(url, params={"sort_by": "citation_count", "order": "desc", "limit": 20}).json()
    assert len(first["items"]) == 20
    assert first["reviewed_count"] == 0
    assert first["zero_citation_count"] == first["missing_citation_count"] == 1
    for term in ["JONES", "rural", "practice", "50%_", "123456", "10.1000/test"]:
        data = client.get(url, params={"q": term, "limit": 1, "decision": "undecided"}).json()
        assert data["matching_count"] == 1 and data["total"] == 26
        assert data["items"][0]["source_database"] == "openalex"
        assert data["items"][0]["citation_count"] is None
    assert client.get(url, params={"q": "Clinical%"}).json()["matching_count"] == 0
    assert client.get(url, params={"decision": "bad"}).status_code == 422

    def decide(**body):
        for _ in range(2):
            client.put(f"{url}/{pub.id}/screening", json=body).raise_for_status()

    decide(excluded=False, reviewed=True)
    assert client.get(url + "?decision=included").json()["items"][0]["reviewed"]
    assert client.get(url + "?decision=undecided").json()["matching_count"] == 25
    decide(excluded=False, reviewed=False)
    assert client.get(url).json()["reviewed_count"] == 0
    decide(excluded=True, reason="wrong_population")
    assert client.get(url + "?decision=excluded").json()["matching_count"] == 1
    assert client.get(url).json()["reviewed_count"] == 1
    assert client.put(f"{url}/{pub.id}/screening", json={"excluded": True, "reviewed": False}).status_code == 422
    decide(excluded=False)
    assert client.get(url + "?decision=included").json()["matching_count"] == 1
    assert db.query(ScreeningDecision).filter_by(publication_id=pub.id).count() == 4
    log = client.get(f"/api/projects/{project.id}/export/methodology").text
    assert "Confirmed inclusions: 1" in log
    assert "Returned to undecided: 1" in log
