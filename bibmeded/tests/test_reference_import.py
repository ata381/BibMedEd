from io import BytesIO
from urllib.parse import unquote
from zipfile import ZipFile

import pytest

from bibmeded.analysis import ANALYSIS_FUNCTIONS
from bibmeded.models import Author, Keyword, KeywordType, MethodologyStep, Publication, SearchProject, SearchQuery


URL = "/api/projects/import"
PAPER = {
    "format": "ris", "title": "Learning in clinics", "journal": "Curriculum", "year": 2020,
    "authors": ["Öz, Ali", "Jones, Jane"], "doi": "https://doi.org/10.1234/AB", "pmid": None,
    "type": "JOUR", "keywords": ["clinical skills", "simulation"], "abstract": "Study.", "citations": 8,
}


def _create(client, records):
    response = client.post(URL, json={"name": "  Clinical training  ", "records": records})
    assert response.status_code == 201, response.text
    assert response.json()["name"] == "Clinical training"
    return f"/api/projects/{response.json()['id']}"


def test_unicode_import_name_downloads_with_utf8_filename(client):
    project = client.post(URL, json={"name": "Eğitim 护理", "records": [PAPER]})
    assert project.status_code == 201
    response = client.get(f"/api/projects/{project.json()['id']}/export/bundle")
    assert response.status_code == 200
    header = response.headers["content-disposition"]
    assert header.isascii()
    fallback, encoded = header.split("; filename*=UTF-8''")
    assert fallback.startswith('attachment; filename="') and fallback.endswith('.zip"')
    assert unquote(encoded).startswith("eğitim-护理-bundle-")
    with ZipFile(BytesIO(response.content)) as bundle:
        assert any(name.startswith("eğitim-护理-methodology-") for name in bundle.namelist())


def test_import_mixed_collection_and_report_provenance(client):
    second = {"format": "bibtex", "title": "Other", "type": "book", "year": 2021}
    path = _create(client, [
        PAPER, {**second, "doi": "doi:10.1234/ab", "pmid": "000123"},
        {**second, "pmid": "123"}, second, {**second, "citations": 0},
    ])
    flow = client.get(path + "/export/prisma/counts").json()
    assert flow == {"identified": 5, "duplicates": 2, "included": 3, "other_removed": 0,
                    "incomplete": False, "capped": False}
    svg = client.get(path + "/export/prisma").text
    assert "RIS import: 1" in svg and "BibTeX import: 4" in svg
    search = client.get(path + "/search/latest").json()
    assert search["database"] == "import" and not search["query_string"]
    assert search["result_count"] == 3 and search["duplicate_count"] == 2
    data = client.get(path + "/export/json").json()
    paper = next(p for p in data["publications"] if p["doi"])
    assert paper["external_ids"] == {"doi": "10.1234/ab", "pmid": "123"}
    assert paper["title"] == PAPER["title"] and paper["abstract"] == "Study."
    assert paper["publication_type"] == "JOUR" and paper["journal_name"] == "Curriculum"
    assert [a["name"] for a in paper["authors"]] == PAPER["authors"]
    assert set(paper["keywords"]) == set(PAPER["keywords"])
    assert {p["citation_count"] for p in data["publications"]} == {0, 8, None}
    ris = client.get(path + "/export/ris").text
    assert "UR  - https://pubmed.ncbi.nlm.nih.gov/123/" in ris
    assert "TY  - BOOK" in ris and "N1  - Times cited: 0" in ris
    bibtex = client.get(path + "/export/bibtex").text
    assert "pmid = {123}" in bibtex and "keywords = {" in bibtex
    assert "@book{" in bibtex and "citations = {0}" in bibtex
    log = client.get(path + "/export/methodology").text
    assert "REFERENCE IMPORT" in log and "Studies included: 3" in log
    assert "Removed: 2 duplicates" in log and "Searched at" not in log
    appendix = client.get(path + "/export/checklist?guideline=prisma-s").text
    assert "No database search was run" in appendix and "Exact stored query" not in appendix
    assert "Search date:" not in appendix and "not recorded" in appendix
    checklist = client.get(path + "/export/checklist").text
    assert "Imported references" in checklist and "Included records: 3" in checklist
    with ZipFile(BytesIO(client.get(path + "/export/bundle").content)) as bundle:
        assert bundle.read(next(n for n in bundle.namelist() if n.endswith(".svg"))).decode() == svg

    analyses = {kind: client.post(f"{path}/analysis/{kind}").json()["results"] for kind in ANALYSIS_FUNCTIONS}
    assert analyses["authors"]["total_authors"] == 2
    assert analyses["citations"]["total_citations"] == 8
    assert [row["citation_count"] for row in analyses["citations"]["most_cited"]] == [8, 0]
    assert analyses["publications"]["total"] == 3
    assert analyses["journals"]["total_journals"] == 1
    assert len(analyses["keywords"]["top_keywords"]) == 2


def test_database_exports_keep_file_provenance_after_deduplication(client):
    path = _create(client, [
        {**PAPER, "format": "pubmed", "authors": ["Clinical Skills Group"],
         "type": "Randomized Controlled Trial", "citations": None},
        {"format": "scopus", "title": "Duplicate", "doi": "10.1234/ab", "pmid": "42", "citations": 20},
        {"format": "wos", "title": "Second copy", "pmid": "42"},
        {"format": "scopus", "title": "Conference", "type": "Conference Paper", "citations": 0,
         "authors": ["Jones J."]},
        {"format": "wos", "title": "Tutorial", "type": "Book Chapter; Early Access", "citations": 3,
         "authors": ["Medical Education Network"]},
    ])
    flow = client.get(path + "/export/prisma/counts").json()
    assert (flow["identified"], flow["duplicates"], flow["included"]) == (5, 2, 3)
    query = client.get(path + "/search/latest").json()
    assert query["database"] == "import" and not query["query_string"]
    svg = client.get(path + "/export/prisma").text
    log = client.get(path + "/export/methodology").text
    appendix = client.get(path + "/export/checklist?guideline=prisma-s").text
    checklist = client.get(path + "/export/checklist").text
    for label, count in (("PubMed", 1), ("Scopus", 2), ("Web of Science", 2)):
        assert f"{label} import: {count}" in svg
        assert f"Imported parsed {label} references. No database search was run." in log
        assert f"{label} import" in checklist
        assert f"{label} import\nParsed references: {count}" in appendix
    assert "Searched at" not in log and "Search date:" not in appendix
    assert "The source label identifies the file format." in appendix

    data = client.get(path + "/export/json").json()
    by_source = {pub["source_database"]: pub for pub in data["publications"]}
    assert {key: p["citation_count"] for key, p in by_source.items()} == {
        "pubmed_nbib": None, "scopus_csv": 0, "wos_txt": 3,
    }
    assert by_source["pubmed_nbib"]["external_ids"] == {"doi": "10.1234/ab", "pmid": "42"}
    assert by_source["wos_txt"]["publication_type"] == "Book Chapter; Early Access"
    ris = client.get(path + "/export/ris").text
    assert "UR  - https://pubmed.ncbi.nlm.nih.gov/42/" in ris
    assert "TY  - JOUR" in ris and "TY  - CPAPER" in ris and "TY  - CHAP" in ris
    assert ris.count("Times cited:") == 2 and "Times cited: 0" in ris
    bib = client.get(path + "/export/bibtex").text
    assert "@article{" in bib and "@inproceedings{" in bib and "@incollection{" in bib
    assert "keywords = {" in bib and "pmid = {42}" in bib
    assert bib.count("citations = {") == 2 and "citations = {0}" in bib
    wos = client.get(path + "/export/wos").text
    assert "PM 42\n" in wos and "TC 0\n" in wos
    assert all(f"AF {name}\n" in wos for name in ("Clinical Skills Group", "Jones J.", "Medical Education Network"))


def test_indexed_keywords_remain_distinct_from_author_keywords_and_mesh(client, db):
    term = "Clinical Education"
    records = [
        {"format": kind, "title": kind, "keywords": [term, term, term], "indexedKeywords": [1, 2]}
        for kind in ("pubmed", "scopus", "wos")
    ]
    path = _create(client, records)
    project_id = int(path.rsplit("/", 1)[1])
    by_title = {p.title: {k.type for k in p.keywords}
                for p in db.query(Publication).filter_by(project_id=project_id)}
    assert by_title == {
        "pubmed": {KeywordType.author_keyword, KeywordType.mesh_term},
        "scopus": {KeywordType.author_keyword, KeywordType.index_keyword},
        "wos": {KeywordType.author_keyword, KeywordType.index_keyword},
    }
    _create(client, records)
    assert db.query(Keyword).filter_by(term=term).count() == 3
    wos = client.get(path + "/export/wos").text
    assert wos.count(f"DE {term}\n") == 3
    assert wos.count(f"ID {term}\n") == 3
    top = client.post(path + "/analysis/keywords").json()["results"]["top_keywords"]
    assert top == [{"term": term, "count": 3}]


def test_pubmed_keywords_with_embedded_separators_in_bibtex(client):
    path = _create(client, [{"format": "pubmed", "title": "Learning",
                             "keywords": ["Education, Medical", "Skills; feedback", "teaching"],
                             "indexedKeywords": [0]}])
    bib = client.get(path + "/export/bibtex").text
    assert "{Education, Medical}" in bib and "{Skills; feedback}" in bib
    wos = client.get(path + "/export/wos").text
    assert "ID Education, Medical\n" in wos and "DE Education, Medical" not in wos


def test_import_unknown_document_type_preserved_and_exported_as_generic(client):
    path = _create(client, [{"format": "scopus", "title": "A", "type": "Unrecognized"}])
    assert client.get(path + "/publications").json()["items"][0]["publication_type"] == "Unrecognized"
    assert "TY  - GEN" in client.get(path + "/export/ris").text
    assert "@misc{" in client.get(path + "/export/bibtex").text


def test_import_project_isolation_batches_and_ambiguous_identifiers(client, db):
    other = Author(name=PAPER["authors"][0], name_normalized="öz ali", orcid="other")
    db.add(other)
    db.commit()
    first = _create(client, [PAPER])
    second = _create(client, [PAPER, {**PAPER, "doi": None, "pmid": "42"},
                              {**PAPER, "pmid": "42"}] + [{**PAPER, "doi": None}] * 250)
    data = client.get(second + "/publications?limit=500").json()
    assert data["total"] == 252
    ids = {p["authors"][0]["id"] for p in data["items"]}
    assert len(ids) == 1
    assert other.id not in ids
    assert client.get(first + "/publications").json()["items"][0]["authors"][0]["id"] not in ids
    assert db.query(Keyword).count() == 2
    assert sum(p["pmid"] == "42" for p in data["items"]) == 1


def test_import_reports_follow_later_screening(client):
    path = _create(client, [PAPER])
    pub = client.get(path + "/publications").json()["items"][0]
    client.put(f"{path}/publications/{pub['id']}/screening",
               json={"excluded": True, "reason": "wrong_population"}).raise_for_status()
    assert client.get(path + "/export/prisma/counts").json()["included"] == 0
    assert "Included records: 0" in client.get(path + "/export/checklist").text
    log = client.get(path + "/export/methodology").text
    assert "Studies included: 0" in log
    with ZipFile(BytesIO(client.get(path + "/export/bundle").content)) as bundle:
        assert bundle.read(next(n for n in bundle.namelist() if "-methodology-" in n)).decode() == log


def test_same_name_coauthors_are_preserved_in_order(client):
    authors = ["Jones J", "Stern A", "Jones J"]
    path = _create(client, [{**PAPER, "authors": authors}])
    byline = client.get(path + "/publications").json()["items"][0]["authors"]
    assert [a["name"] for a in byline] == authors
    assert len({a["id"] for a in byline}) == 3


def test_import_reuses_conflicting_keywords_without_overwriting_other_types(client, db):
    term = "İ" * 255
    db.add(Keyword(term=term, type=KeywordType.mesh_term))
    db.commit()
    for terms in ([term, "clinical", term], ["clinical", term]):
        _create(client, [{**PAPER, "keywords": terms}])
    assert db.query(Keyword).count() == 3
    shared = db.query(Keyword).filter_by(term=term, type=KeywordType.author_keyword).one()
    assert shared.term_normalized == "i" * 255
    assert len({pub.project_id for pub in shared.publications}) == 2


@pytest.mark.parametrize("override", [
    {"format": "ris", "indexedKeywords": [0]}, {"format": "bibtex", "indexedKeywords": [0]},
    {"format": "pubmed", "indexedKeywords": [-1]}, {"format": "wos", "indexedKeywords": [2]},
    {"format": "scopus", "indexedKeywords": [True]}, {"format": "pubmed", "indexedKeywords": [0, 0]},
    {"format": "scopus", "indexedKeywords": [1, 0]}, {"format": "wos", "indexedKeywords": ["1"]},
    {"format": "csv"}, {"title": " "}, {"authors": ["a" * 256]}, {"keywords": ["bad\x00term"]},
    {"year": 1}, {"year": 2020.5}, {"pmid": "0"}, {"doi": "example"}, {"journal": "j" * 501},
    {"type": "t" * 101}, {"citations": -2}, {"citations": True}, {"extra": "unsupported"},
])
def test_reject_invalid_records_before_writing(client, db, override):
    assert client.post(URL, json={"name": "Study", "records": [PAPER, {**PAPER, **override}]}).status_code == 422
    assert db.query(SearchProject).count() == 0


def test_import_requires_project_name_and_bounded_collection(client):
    for name, records in [(" ", [PAPER]), ("Study", []),
                          ("Study", [{"title": "A", "format": "ris"}] * 10_001)]:
        assert client.post(URL, json={"name": name, "records": records}).status_code == 422


def test_import_rolls_back_after_database_failure(client, db, monkeypatch):
    def fail_commit():
        assert db.query(Publication).count() == 1
        raise RuntimeError("interrupted import")

    monkeypatch.setattr(db, "commit", fail_commit)
    with pytest.raises(RuntimeError, match="interrupted import"):
        _create(client, [PAPER])
    for model in (Publication, Author, Keyword, SearchProject, SearchQuery, MethodologyStep):
        assert db.query(model).count() == 0
