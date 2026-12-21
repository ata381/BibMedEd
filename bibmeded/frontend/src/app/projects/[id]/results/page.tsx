"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { publicationsApi, exportApi, Publication, FlowSummary, ScreeningStage, DecisionFilter } from "@/lib/api";
import { Badge, Button, Card, EmptyState, Icon, LoadingState, PageHeader, Skeleton, Stat } from "@/components/ui";
import { ExcludeButton, type ExclusionToggleHandler } from "./exclude-button";
import { BulkExcludeDialog } from "./bulk-exclude-dialog";
import { useReadOnly } from "@/lib/read-only";

const PAGE_SIZE = 20;
const PAGE_WINDOW = 5;
const HIGH_IMPACT_THRESHOLD = 50;

const PAGE_BUTTON = (active: boolean) =>
  [
    "min-w-10 h-10 px-3 rounded-[var(--radius-md)] text-sm font-semibold tabular-nums cursor-pointer transition-colors",
    "focus-visible:outline-2 focus-visible:outline-[color:var(--color-focus-ring)] focus-visible:outline-offset-2",
    active ? "bg-ink text-on-ink" : "text-on-surface-muted hover:bg-surface-hover hover:text-on-surface",
  ].join(" ");

function pageWindowFor(page: number, totalPages: number) {
  if (totalPages <= PAGE_WINDOW) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const half = Math.floor(PAGE_WINDOW / 2);
  const end = Math.min(totalPages, Math.max(1, page - half) + PAGE_WINDOW - 1);
  const start = Math.max(1, end - PAGE_WINDOW + 1);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

export default function ResultsReview() {
  const params = useParams<{ id: string }>();
  return <ProjectResults key={params.id} projectId={Number(params.id)} />;
}

function ProjectResults({ projectId }: { projectId: number }) {
  const router = useRouter();
  const readOnly = useReadOnly() !== false;
  const [publications, setPublications] = useState<Publication[]>([]);
  const [total, setTotal] = useState(0);
  const [excludedCount, setExcludedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [decision, setDecision] = useState<DecisionFilter>("all");
  const [matches, setMatches] = useState(0);
  const [reviewed, setReviewed] = useState(0);
  const [failed, setFailed] = useState(false);
  const focusIndex = useRef<number | null>(null);
  const filtered = Boolean(query) || decision !== "all";

  function filter(term: string, value: DecisionFilter) {
    setPage(1);
    setDraft(term);
    setQuery(term.trim());
    setDecision(value);
  }
  const [flow, setFlow] = useState<FlowSummary | null>();
  const [refreshTick, setRefreshTick] = useState(0);
  // Shared across rows so a reviewer in the full-text phase picks the stage once.
  const [screeningStage, setScreeningStage] = useState<ScreeningStage>("title_abstract");

  const includedCount = total - excludedCount;
  const refresh = () => setRefreshTick((t) => t + 1);

  const handleToggleExclude: ExclusionToggleHandler = (pubId) => {
    const index = publications.findIndex((p) => p.id === pubId);
    focusIndex.current = decision === "all" ? index + 1 : index;
    refresh();
  };

  useEffect(() => {
    if (loading || focusIndex.current === null) return;
    const pub = publications[Math.min(focusIndex.current, publications.length - 1)];
    document.getElementById(pub ? `pub-title-${pub.id}` : "publications-heading")?.focus();
    focusIndex.current = null;
  }, [loading, publications]);

  useEffect(() => {
    let active = true;
    exportApi.flow(projectId).then(({ data }) => {
      if (active) setFlow(data);
    }).catch(() => {
      if (active) setFlow(null);
    });
    return () => { active = false; };
  }, [projectId, refreshTick]);

  useEffect(() => {
    // One-shot loading flag per fetch; the abort controller keeps a fast
    // pagination click from clobbering excludedCount with stale data.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setFailed(false);
    const ctrl = new AbortController();
    publicationsApi
      .list(projectId, { sort_by: "citation_count", order: "desc", limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, q: query || undefined, decision }, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        const count = res.data.matching_count ?? res.data.total;
        const last = Math.max(1, Math.ceil(count / PAGE_SIZE));
        if (page > last) {
          setPage(last);
          return;
        }
        setMatches(count);
        setReviewed(res.data.reviewed_count ?? 0);
        setPublications(res.data.items);
        setTotal(res.data.total);
        setExcludedCount(res.data.excluded_count ?? 0);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [projectId, page, refreshTick, query, decision]);

  const [bulkExcludeOpen, setBulkExcludeOpen] = useState(false);

  const goToAnalysis = () => {
    if (includedCount > 0) router.push(`/projects/${projectId}/dashboard`);
    else toast.error("No publications to analyze. Run a search first.");
  };

  const totalPages = Math.max(1, Math.ceil(matches / PAGE_SIZE));
  const pageWindow = pageWindowFor(page, totalPages);
  const identified = flow?.identified?.toLocaleString() ?? "—";
  const duplicates = flow?.duplicates;
  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Step 2 · Screening"
        title="Results review"
        lede={
          <>
            <span className="numeral text-on-surface text-xl">{total.toLocaleString()}</span> publications after
            deduplication. {readOnly
              ? "See which records were screened out and which were included in the analysis."
              : "Exclude records with a PRISMA reason — every decision is counted in the flow diagram and the methodology log."}
          </>
        }
        aside={
          <Button onClick={goToAnalysis} disabled={loading || failed || includedCount === 0} trailingIcon="arrowRight">
            {readOnly ? "View analysis" : "Run Bibliometric Analysis"}
          </Button>
        }
      />

      <section aria-label="PRISMA flow" hidden={failed || flow === undefined || (loading && !total)}>
        <h2 className="text-2xl text-on-surface mb-4">PRISMA flow</h2>
        {(!flow || flow.incomplete) && !loading && (
          <p role="status" className="mb-4 text-sm text-on-surface-muted">
            Project history is incomplete. Check saved counts against the methodology log before reporting.
          </p>
        )}
        {flow?.capped && (
          <p role="status" className="mb-4 p-4 bg-warning-container text-on-surface">
            A search reached its retrieval limit. Some matches were never fetched. Narrow the query or raise the limit before reporting.
          </p>
        )}
        <div role="region" aria-label="PRISMA screening counts"
          className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] rule-t rule-b py-6">
          <FlowStep>
            <Stat label="Records identified" value={identified} note="across all project sources" />
          </FlowStep>
          <FlowStep>
            <Stat label="Duplicates removed" tone="danger" value={duplicates == null ? "—" : duplicates ? `−${duplicates.toLocaleString()}` : "0"}
              note="recorded during deduplication" />
          </FlowStep>
          {!!flow?.other_removed && (
            <FlowStep>
              <Stat label="Other removals" tone="warning" value={`−${flow.other_removed.toLocaleString()}`} note="before screening" />
            </FlowStep>
          )}
          {excludedCount > 0 && (
            <FlowStep>
              <Stat label="Manually excluded" tone="warning" value={`−${excludedCount.toLocaleString()}`} note="during screening" />
            </FlowStep>
          )}
          <FlowStep emphasis>
            <Stat label="Records included" tone="primary" value={(total ? includedCount : flow?.included ?? 0).toLocaleString()} note="carried into analysis" />
          </FlowStep>
        </div>
      </section>

      <section aria-labelledby="publications-heading">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <h2 id="publications-heading" tabIndex={-1} className="text-2xl text-on-surface">
            Publications
            <span className="ml-3 text-sm font-sans font-normal text-on-surface-subtle tabular-nums">
              sorted by citations · page {page} of {totalPages}
            </span>
          </h2>
          {!readOnly && !filtered && <Button variant="outline" size="sm" leadingIcon="filter" onClick={() => setBulkExcludeOpen(true)} disabled={failed || loading || total === 0}>
            Exclude 0-citation papers
          </Button>}
        </div>

        {!readOnly && total > 0 && !failed && (
          <div className="flex flex-wrap gap-3 justify-between items-center py-4 rule-t">
            <div>
              <p className="font-semibold tabular-nums" role="status">{reviewed} of {total} reviewed</p>
              <p className="text-sm text-on-surface-muted">Undecided records stay in analysis and exports until excluded.</p>
            </div>
            {reviewed < total && (
              <Button variant="outline" size="sm" onClick={() => {
                focusIndex.current = 0;
                filter("", "undecided");
                refresh();
              }}>Resume screening</Button>
            )}
          </div>
        )}
        <form className="flex flex-wrap items-end gap-3 mb-4" role="search" onSubmit={(event) => {
          event.preventDefault();
          filter(draft, decision);
        }}>
          <label className="min-w-0 flex-auto text-sm font-semibold">Search publications
            <input type="search" className="field mt-1" maxLength={250} value={draft}
              placeholder="Title, abstract, author, DOI or PMID" onChange={(e) => setDraft(e.target.value)} />
          </label>
          <label className="text-sm font-semibold">Decision
            <select className="field mt-1" value={decision}
              onChange={(e) => filter(draft, e.target.value as DecisionFilter)}>
              <option value="all">All records</option>
              {readOnly ? <option value="in_analysis">In analysis</option> : (
                <>
                  <option value="undecided">Undecided</option>
                  <option value="included">Confirmed inclusions</option>
                </>
              )}
              <option value="excluded">Excluded</option>
            </select>
          </label>
          <Button type="submit">Find</Button>
          {(filtered || draft) && <Button type="button" variant="outline" onClick={() => filter("", "all")}>Clear filters</Button>}
        </form>
        {filtered && !loading && !failed && <p role="status" className="mb-3 text-sm">{matches} matching records</p>}
        <div className="min-h-[24rem]">
          {loading ? (
            <LoadingState label="Loading publications" className="space-y-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-28" />
              ))}
            </LoadingState>
          ) : failed ? (
            <div role="alert">Could not load publications. <Button onClick={refresh}>Try again</Button></div>
          ) : filtered && publications.length === 0 ? (
            <p className="py-6">No publications match these filters.</p>
          ) : publications.length === 0 ? (
            <Card>
              <EmptyState
                icon="searchOff"
                title="No publications found"
                description="Run a search first to populate results for this project."
                action={<Button onClick={() => router.push(`/projects/${projectId}/search`)}>Go to Search</Button>}
              />
            </Card>
          ) : (
            <ol className="rule-t">
              {publications.map((pub, i) => (
                <PublicationRow
                  key={pub.id}
                  pub={pub}
                  index={(page - 1) * PAGE_SIZE + i + 1}
                  projectId={projectId}
                  screeningStage={screeningStage}
                  onScreeningStageChange={setScreeningStage}
                  onToggle={handleToggleExclude}
                />
              ))}
            </ol>
          )}
        </div>
        <BulkExcludeDialog
          open={bulkExcludeOpen}
          projectId={projectId}
          onCancel={() => setBulkExcludeOpen(false)}
          onExcluded={() => {
            setBulkExcludeOpen(false);
            refresh();
          }}
        />
      </section>

      {totalPages > 1 && (
        <nav aria-label="Pagination" className="flex justify-center">
          <div className="inline-flex flex-wrap justify-center items-center gap-1 rounded-[var(--radius-lg)] border border-divider bg-surface-raised p-1">
            <button
              type="button"
              onClick={() => setPage(Math.max(1, page - 1))}
              aria-label="Previous page"
              disabled={page === 1}
              className={`${PAGE_BUTTON(false)} disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              <Icon name="chevronLeft" size={16} />
            </button>
            {pageWindow[0] > 1 && (
              <>
                <button type="button" onClick={() => setPage(1)} aria-label="Page 1" className={PAGE_BUTTON(false)}>
                  1
                </button>
                {pageWindow[0] > 2 && <span aria-hidden="true" className="px-1 text-on-surface-subtle">…</span>}
              </>
            )}
            {pageWindow.map((p) => (
              <button key={p} type="button" onClick={() => setPage(p)} aria-label={`Page ${p}`} aria-current={page === p ? "page" : undefined} className={PAGE_BUTTON(page === p)}>
                {p}
              </button>
            ))}
            {pageWindow[pageWindow.length - 1] < totalPages && (
              <>
                {pageWindow[pageWindow.length - 1] < totalPages - 1 && <span aria-hidden="true" className="px-1 text-on-surface-subtle">…</span>}
                <button type="button" onClick={() => setPage(totalPages)} aria-label={`Page ${totalPages}`} className={PAGE_BUTTON(false)}>
                  {totalPages}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setPage(Math.min(totalPages, page + 1))}
              aria-label="Next page"
              disabled={page === totalPages}
              className={`${PAGE_BUTTON(false)} disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              <Icon name="chevronRight" size={16} />
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}

function FlowStep({ children, emphasis = false }: { children: React.ReactNode; emphasis?: boolean }) {
  return (
    <div
      className={`min-w-0 rounded-[var(--radius-md)] px-5 py-4 ${
        emphasis ? "bg-surface-raised border border-primary/40" : "bg-surface-raised border border-divider"
      }`}
    >
      {children}
    </div>
  );
}

const SOURCE_NAMES: Record<string, string> = {
  pubmed: "PubMed", openalex: "OpenAlex", crossref: "Crossref", europepmc: "Europe PMC",
  lens: "Lens.org", semanticscholar: "Semantic Scholar", sample: "Synthetic sample",
  ris: "RIS import", bibtex: "BibTeX import",
  pubmed_nbib: "PubMed import", scopus_csv: "Scopus import", wos_txt: "Web of Science import",
};

function PublicationRow({
  pub,
  index,
  projectId,
  screeningStage,
  onScreeningStageChange,
  onToggle,
}: {
  pub: Publication;
  index: number;
  projectId: number;
  screeningStage: ScreeningStage;
  onScreeningStageChange: (stage: ScreeningStage) => void;
  onToggle: ExclusionToggleHandler;
}) {
  const readOnly = useReadOnly() !== false;
  const doi = pub.doi?.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "");
  const authors = pub.authors.slice(0, 3).map((a) => a.name).join(", ") + (pub.authors.length > 3 ? " et al." : "");
  return (
    <li>
      <article
        aria-labelledby={`pub-title-${pub.id}`}
        className="grid grid-cols-[2rem_minmax(0,1fr)] lg:grid-cols-[2.5rem_minmax(0,1fr)_auto] gap-x-3 gap-y-3 py-6 rule-b"
      >
        <span className="numeral text-lg text-on-surface-subtle pt-1">{String(index).padStart(2, "0")}</span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <Badge>{SOURCE_NAMES[pub.source_database] ?? pub.source_database}</Badge>
            {pub.publication_type && <Badge>{pub.publication_type}</Badge>}
            {(pub.citation_count ?? 0) > HIGH_IMPACT_THRESHOLD && <Badge tone="primary">High impact</Badge>}
            {!readOnly && !pub.excluded && <Badge>{pub.reviewed ? "Included" : "Undecided"}</Badge>}
            {pub.excluded && <Badge tone="danger">Excluded</Badge>}
          </div>
          <h3 tabIndex={-1} id={`pub-title-${pub.id}`} className={`text-xl leading-snug [overflow-wrap:anywhere] ${pub.excluded ? "text-on-surface-muted line-through" : "text-on-surface"}`}>
            {pub.title}
          </h3>
          <p className="mt-2 text-sm text-on-surface-muted leading-relaxed">
            {authors && <><span className="text-on-surface font-semibold">{authors}</span>
              <span aria-hidden="true"> · </span></>}
            <span className="font-display italic text-base">{pub.journal_name || "Unknown journal"}</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{pub.year ?? "n.d."}</span>
          </p>
          <div className="flex flex-wrap gap-x-4 mt-2 text-sm text-primary [overflow-wrap:anywhere]">
            {pub.source_database !== "sample" && doi && /^10\.\d{4,9}\/\S+$/i.test(doi) && (
              <a className="underline min-h-6" href={`https://doi.org/${encodeURIComponent(doi).replaceAll("%2F", "/")}`}
                target="_blank" rel="noopener noreferrer">DOI {doi}</a>
            )}
            {pub.source_database !== "sample" && /^\d+$/.test(pub.pmid) && (
              <a className="underline min-h-6" href={`https://pubmed.ncbi.nlm.nih.gov/${pub.pmid}/`}
                target="_blank" rel="noopener noreferrer">PMID {pub.pmid}</a>
            )}
          </div>
          {pub.abstract?.trim() ? (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-semibold min-h-7 text-primary">Abstract</summary>
              <p className="leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{pub.abstract}</p>
            </details>
          ) : <p className="text-sm text-on-surface-muted">No abstract available</p>}
        </div>
        <div className="col-start-2 lg:col-start-3 flex flex-wrap lg:flex-col items-center lg:items-end justify-between lg:justify-start gap-3 lg:min-w-[9rem]">
          <p className="text-right">
            <span className="numeral text-2xl text-on-surface tabular-nums">{pub.citation_count ?? "Unknown"}</span>
            <span className="block eyebrow">citations</span>
          </p>
          <ExcludeButton
            pub={pub}
            projectId={projectId}
            screeningStage={screeningStage}
            onScreeningStageChange={onScreeningStageChange}
            onToggle={onToggle}
          />
        </div>
      </article>
    </li>
  );
}
