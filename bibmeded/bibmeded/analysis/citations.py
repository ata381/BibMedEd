"""Citation-driven analyses: most-cited table, intra-corpus citation graph,
bibliographic coupling, and co-citation networks.

Bibliographic coupling (Kessler, 1963): two publications are coupled if they
cite at least one reference in common. Coupling strength = number of shared
references. This reveals research that draws on the same intellectual base.

Co-citation (Small, 1973): two publications are co-cited if some third
publication cites both. Co-citation strength = number of citing papers.
Reveals the seminal works that newer papers ground themselves in together.

Both are computed against in-corpus publications only — the `external_references`
list on each Publication is matched against the corpus's DOIs and PMIDs (and
source-native IDs like OpenAlex `W...`). References to papers outside the
corpus are not used.
"""

from collections import Counter, defaultdict
from itertools import combinations

import networkx as nx
from sqlalchemy.orm import Session

from bibmeded.models import Citation, Publication, SearchProject
from bibmeded.analysis.utils import graph_to_d3


def _index_by_identifier(pubs: list[Publication]) -> dict[str, int]:
    """Build a {identifier → publication.id} lookup keyed on every ID a record
    might be referenced by (DOI lowercased, PMID / source_id raw)."""
    index: dict[str, int] = {}
    for pub in pubs:
        if pub.doi:
            index[pub.doi.lower()] = pub.id
        if pub.pmid:
            index[pub.pmid] = pub.id
            index[pub.pmid.lower()] = pub.id
        for identifier in (pub.external_ids or {}).values():
            if isinstance(identifier, str) and identifier:
                index[identifier] = pub.id
                index[identifier.lower()] = pub.id
    return index


def _resolve_refs_in_corpus(pubs: list[Publication]) -> dict[int, set[int]]:
    """For each in-corpus pub, return the set of OTHER in-corpus pub IDs it references."""
    index = _index_by_identifier(pubs)
    refs_by_pub: dict[int, set[int]] = {}
    for pub in pubs:
        # The DB column is JSON-typed but only iterable list values are meaningful;
        # guard against legacy/migrated rows where the field is a string or scalar.
        if not isinstance(pub.external_references, list) or not pub.external_references:
            refs_by_pub[pub.id] = set()
            continue
        targets: set[int] = set()
        for raw_ref in pub.external_references:
            if not raw_ref:
                continue
            target = index.get(str(raw_ref).lower()) or index.get(str(raw_ref))
            if target is not None and target != pub.id:
                targets.add(target)
        refs_by_pub[pub.id] = targets
    return refs_by_pub


# Hub papers cited by many in-corpus pubs (or that cite many in-corpus pubs) would
# produce O(N^2) pair updates for that single hub. Cap each hub's contribution so a
# handful of extreme hubs can't blow up runtime on large (~100k-edge) corpora.
#
# The subset kept per hub is NOT an arbitrary/noise-dropping slice: papers are ranked
# by their overall reference-degree (how many in-corpus papers they themselves cite),
# a proxy for how "connected" a paper already is in the network, and the highest-degree
# papers are kept. This is a degree-aware heuristic, not an ID-ordered slice -- it does
# not systematically favor low database IDs, and it biases toward retaining the papers
# most likely to also participate in other strong pairs. Any hub that exceeds the cap
# is still an incomplete/truncated view of the true pairwise graph for that hub, so
# callers must check the returned `truncated` flag rather than assume exact counts.
_HUB_DEGREE_CAP = 75


def _select_hub_subset(citers: set[int], degree_by_pub: dict[int, int]) -> tuple[list[int], bool]:
    """Return (subset, was_truncated) -- `citers` capped to `_HUB_DEGREE_CAP`,
    keeping the highest reference-degree publications first (ties broken by id
    for determinism)."""
    if len(citers) <= _HUB_DEGREE_CAP:
        return sorted(citers), False
    ranked = sorted(citers, key=lambda pid: (-degree_by_pub.get(pid, 0), pid))
    return sorted(ranked[:_HUB_DEGREE_CAP]), True


def _build_coupling_pairs(refs_by_pub: dict[int, set[int]]) -> tuple[Counter, dict]:
    """Pair count weighted by shared references — two pubs that both cite paper R
    accrue +1 for each shared R.

    Returns ``(pairs, truncation_info)`` where ``truncation_info`` reports whether
    any hub exceeded ``_HUB_DEGREE_CAP`` and had to be truncated, so the omission
    is surfaced to callers instead of silently dropping in-corpus publications."""
    degree_by_pub = {pub_id: len(targets) for pub_id, targets in refs_by_pub.items()}
    cited_to_citers: dict[int, set[int]] = defaultdict(set)
    for pub_id, targets in refs_by_pub.items():
        for t in targets:
            cited_to_citers[t].add(pub_id)
    pairs: Counter = Counter()
    truncated_hub_count = 0
    for citers in cited_to_citers.values():
        if len(citers) < 2:
            continue
        subset, was_truncated = _select_hub_subset(citers, degree_by_pub)
        if was_truncated:
            truncated_hub_count += 1
        pairs.update(combinations(subset, 2))
    truncation_info = {"truncated": truncated_hub_count > 0, "truncated_hub_count": truncated_hub_count}
    return pairs, truncation_info


def _build_cocitation_pairs(refs_by_pub: dict[int, set[int]]) -> tuple[Counter, dict]:
    """Pair count weighted by shared citing papers — two pubs co-cited by paper C
    accrue +1 for each such C.

    Returns ``(pairs, truncation_info)`` -- see ``_build_coupling_pairs``."""
    degree_by_pub = {pub_id: len(targets) for pub_id, targets in refs_by_pub.items()}
    pairs: Counter = Counter()
    truncated_hub_count = 0
    for targets in refs_by_pub.values():
        if len(targets) < 2:
            continue
        subset, was_truncated = _select_hub_subset(targets, degree_by_pub)
        if was_truncated:
            truncated_hub_count += 1
        pairs.update(combinations(subset, 2))
    truncation_info = {"truncated": truncated_hub_count > 0, "truncated_hub_count": truncated_hub_count}
    return pairs, truncation_info


def _pairs_to_d3(pubs: list[Publication], pairs: Counter, top_k: int = 100) -> dict:
    if not pairs:
        return {"nodes": [], "links": []}
    # Restrict to the top_k strongest pairs and the nodes that appear in them so the
    # network stays readable for D3 force layout.
    top_pairs = pairs.most_common(top_k)
    node_ids = {n for (a, b), _ in top_pairs for n in (a, b)}
    pub_by_id = {p.id: p for p in pubs}
    G = nx.Graph()
    for pid in node_ids:
        pub = pub_by_id.get(pid)
        if pub is None:
            continue
        G.add_node(
            pid,
            pmid=pub.pmid or "",
            title=(pub.title or "")[:80],
            year=pub.year,
            citations=pub.citation_count or 0,
        )
    for (a, b), weight in top_pairs:
        G.add_edge(a, b, weight=weight)
    return graph_to_d3(G)


def analyze_citations(db: Session, project_id: int) -> dict:
    empty = {
        "most_cited": [],
        "citation_network": {"nodes": [], "links": []},
        "coupling_network": {"nodes": [], "links": []},
        "coupling_truncated": False,
        "cocitation_network": {"nodes": [], "links": []},
        "cocitation_truncated": False,
        "total_citations": 0,
    }
    project = db.get(SearchProject, project_id)
    if not project:
        return empty
    query_ids = [q.id for q in project.queries]
    if not query_ids:
        return empty
    pubs = (
        db.query(Publication)
        .filter(Publication.query_id.in_(query_ids), Publication.excluded == False)
        .all()
    )
    if not pubs:
        return empty
    pub_ids = {p.id for p in pubs}
    most_cited = sorted(
        [
            {
                "pmid": p.pmid or "",
                "title": p.title,
                "year": p.year,
                "citation_count": p.citation_count,
            }
            for p in pubs if p.citation_count is not None
        ],
        key=lambda x: x["citation_count"],
        reverse=True,
    )[:20]
    total_citations = sum(p.citation_count or 0 for p in pubs)

    # Intra-corpus directed citation graph (populated only if explicit Citation rows
    # exist; left here for compatibility with future ingestion improvements).
    citations = (
        db.query(Citation)
        .filter(
            Citation.citing_publication_id.in_(pub_ids),
            Citation.cited_publication_id.in_(pub_ids),
        )
        .all()
    )
    citation_graph = nx.DiGraph()
    for p in pubs:
        citation_graph.add_node(
            p.id, pmid=p.pmid or "", title=(p.title or "")[:60], year=p.year, citations=p.citation_count or 0
        )
    for c in citations:
        citation_graph.add_edge(c.citing_publication_id, c.cited_publication_id)

    # Bibliographic coupling + co-citation, computed from external_references.
    refs_by_pub = _resolve_refs_in_corpus(pubs)
    coupling_pairs, coupling_truncation = _build_coupling_pairs(refs_by_pub)
    cocitation_pairs, cocitation_truncation = _build_cocitation_pairs(refs_by_pub)

    return {
        "most_cited": most_cited,
        "citation_network": graph_to_d3(citation_graph),
        "coupling_network": _pairs_to_d3(pubs, coupling_pairs),
        "coupling_truncated": coupling_truncation["truncated"],
        "cocitation_network": _pairs_to_d3(pubs, cocitation_pairs),
        "cocitation_truncated": cocitation_truncation["truncated"],
        "total_citations": total_citations,
    }
