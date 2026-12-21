"use client";

import { useState } from "react";
import Image from "next/image";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { exportApi, isPagesDemo } from "@/lib/api";
import { Button, buttonClasses, Card, CardHeader, EmptyState, Icon, LoadingState, PageHeader, Skeleton, Tabs, type IconName, type TabItem } from "@/components/ui";

type DataFormat = "csv" | "ris" | "wos" | "bibtex" | "json";
type Tab = "data" | "methodology";

const TABS: TabItem<Tab>[] = [
  { value: "data", label: "Data export", icon: "table" },
  { value: "methodology", label: "Reporting", icon: "rule" },
];

const FORMAT_DETAILS: Record<DataFormat, { title: string; subtitle: string; icon: IconName; bullets: string[]; url: (id: number) => string }> = {
  csv: {
    title: "CSV — spreadsheet",
    subtitle: "Excel · Google Sheets · pandas · R",
    icon: "table",
    bullets: ["Available metadata (PMID, DOI, authors, journal, year)", "Citation counts and keyword annotations", "Opens directly in Excel or Google Sheets"],
    url: exportApi.csvUrl,
  },
  ris: {
    title: "RIS — reference manager",
    subtitle: "Zotero · EndNote · Mendeley",
    icon: "book",
    bullets: ["Standard interchange format for reference managers", "Authors, abstract, keywords, DOI preserved", "Imports cleanly into Zotero, EndNote, Mendeley"],
    url: exportApi.risUrl,
  },
  wos: {
    title: "Web of Science plain text — bibliometric tools",
    subtitle: "VOSviewer · Bibliometrix (R)",
    icon: "network",
    bullets: ["Clarivate field-tagged format (AU, TI, SO, DE, C1, CR, TC, PY, DI)", "Field-tagged input for VOSviewer and bibliometrix::convert2df(dbsource = \"wos\")", "Cited references listed where a DOI is known"],
    url: exportApi.wosUrl,
  },
  bibtex: {
    title: "BibTeX — LaTeX bibliography",
    subtitle: "Overleaf · LaTeX · TeXstudio",
    icon: "quote",
    bullets: ["Standard @article entries formatted for LaTeX documents", "Deterministic, unique cite keys and escaped LaTeX characters", "Ready to drop into Overleaf, TeXstudio, or JabRef"],
    url: exportApi.bibtexUrl,
  },
  json: {
    title: "JSON — programmatic",
    subtitle: "Versioned schema · scripts · notebooks",
    icon: "terminal",
    bullets: ["Every record with a `schema_version` field for pinning", "Analysis results included alongside publications", "Ideal for R, Python, or downstream tooling"],
    url: exportApi.jsonUrl,
  },
};

const INDIVIDUAL: Array<{ label: string; url: (id: number) => string }> = [
  { label: "CSV", url: exportApi.csvUrl },
  { label: "RIS", url: exportApi.risUrl },
  { label: "WoS", url: exportApi.wosUrl },
  { label: "BibTeX", url: exportApi.bibtexUrl },
  { label: "JSON", url: exportApi.jsonUrl },
  { label: "Methodology", url: exportApi.methodologyUrl },
  { label: "PRISMA", url: exportApi.prismaUrl },
];

const REPORTING_FILES = [
  {
    guideline: "biblio",
    title: "BIBLIO checklist",
    label: "Download BIBLIO",
    description: "See what the project recorded for each checklist item. Add manuscript locations and complete the items that need author input.",
  },
  {
    guideline: "prisma-s",
    title: "PRISMA-S search appendix",
    label: "Download PRISMA-S",
    description: "Review the recorded sources and deduplication. For imported references, add the original database names, search strategies, dates and limits from your own records.",
  },
] as const;

export default function ExportManager() {
  const params = useParams<{ id: string }>();
  const projectId = Number(params.id);
  const [activeTab, setActiveTab] = useState<Tab>("data");
  const [dataFormat, setDataFormat] = useState<DataFormat>("csv");
  const [methodologyText, setMethodologyText] = useState<string | null>(null);
  const [methodologyError, setMethodologyError] = useState(false);
  const [loadingMethodology, setLoadingMethodology] = useState(false);

  const loadMethodology = async () => {
    if (methodologyText) return;
    setLoadingMethodology(true);
    setMethodologyError(false);
    try {
      const response = await fetch(exportApi.methodologyUrl(projectId));
      if (!response.ok) throw new Error(`Methodology fetch failed with status ${response.status}`);
      setMethodologyText(await response.text());
    } catch {
      setMethodologyError(true);
      toast.error("Failed to load methodology log.");
    } finally {
      setLoadingMethodology(false);
    }
  };

  const handleTabChange = (next: Tab) => {
    setActiveTab(next);
    if (next === "methodology") loadMethodology();
  };

  const openDownload = (url: string) => {
    if (isPagesDemo) {
      const link = document.createElement("a");
      link.href = url;
      link.download = "";
      link.click();
      return;
    }
    // noopener,noreferrer prevents the opened tab from navigating the parent
    // (tabnapping) and keeps the referrer out of the destination request.
    const newWindow = window.open(url, "_blank", "noopener,noreferrer");
    if (newWindow) newWindow.opener = null;
  };

  const handleDataExport = () => {
    openDownload(FORMAT_DETAILS[dataFormat].url(projectId));
    toast.success(`${dataFormat.toUpperCase()} download started`);
  };

  const details = FORMAT_DETAILS[dataFormat];

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={`Step 4 · Export · Project #${projectId}`}
        title="Export your dataset"
        lede="Download your references, screening decisions and reporting files. Check the methodology log against your study records before submission."
      >
        <Tabs items={TABS} value={activeTab} onChange={handleTabChange} ariaLabel="Export categories" />
      </PageHeader>

      {activeTab === "data" && (
        <section id="panel-data" role="tabpanel" aria-labelledby="tab-data" className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-4">
              <p className="eyebrow mb-3">Format</p>
              <div role="radiogroup" aria-label="Export format" className="rule-t">
                {(Object.keys(FORMAT_DETAILS) as DataFormat[]).map((fmt) => {
                  const f = FORMAT_DETAILS[fmt];
                  const active = dataFormat === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setDataFormat(fmt)}
                      className={[
                        "w-full flex items-center gap-4 py-4 pr-3 pl-4 -ml-px border-l-2 rule-b text-left cursor-pointer",
                        "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                        "focus-visible:outline-2 focus-visible:outline-[color:var(--color-focus-ring)] focus-visible:-outline-offset-2 focus-visible:rounded-[var(--radius-sm)]",
                        active ? "border-l-primary bg-surface-raised" : "border-l-transparent hover:bg-surface-raised/70",
                      ].join(" ")}
                    >
                      <Icon name={f.icon} size={20} className={active ? "text-primary" : "text-on-surface-subtle"} />
                      <span className="flex-1 min-w-0">
                        <span className="block font-display text-lg text-on-surface leading-tight">{fmt.toUpperCase()}</span>
                        <span className="block text-xs text-on-surface-muted truncate">{f.subtitle}</span>
                      </span>
                      <span aria-hidden="true" className={`w-4 h-4 rounded-full border-2 ${active ? "border-primary bg-primary" : "border-outline-strong"}`} />
                    </button>
                  );
                })}
              </div>
            </div>

            <Card padding="lg" className="lg:col-span-8">
              <div className="flex flex-col md:flex-row gap-8 items-start">
                <div className="flex-1 space-y-5">
                  <div>
                    <p className="eyebrow mb-2">Selected format</p>
                    <h2 className="text-3xl text-on-surface leading-tight">{details.title}</h2>
                    <p className="mt-1.5 text-sm text-on-surface-muted">{details.subtitle}</p>
                  </div>
                  <ul className="space-y-2.5">
                    {details.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2.5 text-sm text-on-surface">
                        <Icon name="check" size={16} className="text-accent mt-0.5" />
                        {b}
                      </li>
                    ))}
                  </ul>
                  <div className="pt-2 flex flex-wrap items-center gap-4">
                    <Button onClick={handleDataExport} leadingIcon="download" size="lg">
                      Download {dataFormat.toUpperCase()}
                    </Button>
                    <a
                      href={exportApi.csvUrl(projectId)}
                      download
                      className="inline-flex items-center min-h-11 text-sm text-on-surface-muted underline underline-offset-4 decoration-outline hover:text-on-surface hover:decoration-on-surface focus-visible:outline-2 focus-visible:outline-[color:var(--color-focus-ring)] focus-visible:outline-offset-2 rounded-[var(--radius-xs)]"
                    >
                      Quick-grab CSV →
                    </a>
                  </div>
                </div>
                <div className="hidden md:flex w-40 aspect-[3/4] rounded-[var(--radius-md)] border border-divider bg-surface items-center justify-center">
                  <Icon name={details.icon} size={56} strokeWidth={1.25} className="text-on-surface-subtle" />
                </div>
              </div>
            </Card>
          </div>

          <Card as="section" aria-labelledby="bundle-heading" className="border-l-4 border-l-accent">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
              <div className="max-w-xl">
                <h2 id="bundle-heading" className="text-xl text-on-surface">
                  Everything in one click
                </h2>
                <p className="text-sm text-on-surface-muted mt-1.5 leading-relaxed">
                  One ZIP with the data exports, methodology log, PRISMA flow diagram, BIBLIO checklist,
                  PRISMA-S search appendix, screening decisions, and file manifest.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button leadingIcon="archive" onClick={() => openDownload(exportApi.bundleUrl(projectId))}>
                  Download bundle
                </Button>
                <span className="text-xs text-on-surface-subtle hidden lg:inline px-1">or individually</span>
                {INDIVIDUAL.map((item) => (
                  <Button key={item.label} variant="outline" size="sm" leadingIcon="download" onClick={() => openDownload(item.url(projectId))}>
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>
          </Card>
        </section>
      )}

      {activeTab === "methodology" && (
        <section id="panel-methodology" role="tabpanel" aria-labelledby="tab-methodology" className="space-y-8">
          <Card as="section" aria-labelledby="reporting-files-heading" padding="lg">
            <h2 id="reporting-files-heading" className="text-xl text-on-surface">Reporting files</h2>
            <div className="mt-4 grid gap-6 md:grid-cols-2">
              {REPORTING_FILES.map(({ guideline, title, label, description }) => (
                <div key={guideline} className="flex flex-col items-start gap-3">
                  <h3 className="font-semibold text-on-surface">{title}</h3>
                  <p className="flex-1 text-sm text-on-surface-muted">{description}</p>
                  <a
                    href={exportApi.checklistUrl(projectId, guideline)}
                    download={isPagesDemo}
                    className={buttonClasses({ variant: "outline" })}
                    aria-label={`Download ${title}`}
                  >
                    <Icon name="download" size={18} />
                    {label}
                  </a>
                </div>
              ))}
            </div>
          </Card>

          <Card padding="lg">
            <CardHeader
              eyebrow="Supplementary file 1"
              title="Methodology log"
              subtitle="This log covers work done in BibMedEd. For file imports, document how you found and selected the references before importing them."
              action={
                <Button leadingIcon="download" onClick={() => openDownload(exportApi.methodologyUrl(projectId))}>
                  Download .txt
                </Button>
              }
            />
            {loadingMethodology ? (
              <LoadingState label="Loading methodology log" className="space-y-3">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-11/12" />
                <Skeleton className="h-3 w-10/12" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-9/12" />
              </LoadingState>
            ) : methodologyText ? (
              <pre tabIndex={0} className="bg-code-bg text-code-fg font-mono text-xs rounded-[var(--radius-md)] p-6 overflow-x-auto whitespace-pre-wrap leading-relaxed border border-code-border">
                {methodologyText}
              </pre>
            ) : methodologyError ? (
              <EmptyState
                icon="alert"
                title="Couldn't load methodology log"
                description="The project may have been deleted, or the server is temporarily unavailable. Switch tabs and back to retry."
              />
            ) : (
              <EmptyState
                icon="searchOff"
                title="No methodology data yet"
                description="The log appears here once a search or file import has been recorded."
              />
            )}
          </Card>

          <Card padding="lg">
            <CardHeader
              eyebrow="Supplementary figure 1"
              title="PRISMA 2020 flow diagram"
              subtitle="Self-contained SVG of identified → screened → included counts per data source. Scales cleanly for journal print at any size."
              action={
                <Button leadingIcon="download" onClick={() => openDownload(exportApi.prismaUrl(projectId))}>
                  Download .svg
                </Button>
              }
            />
            <div className="relative h-[520px] border border-divider rounded-[var(--radius-md)] overflow-hidden bg-surface-raised">
              <Image
                src={exportApi.prismaUrl(projectId)}
                alt="PRISMA 2020 flow diagram showing identification, screening, and inclusion counts"
                fill
                unoptimized
                className="object-contain"
              />
            </div>
          </Card>
        </section>
      )}

      {TABS.filter((tab) => tab.value !== activeTab).map((tab) => (
        <div key={tab.value} id={`panel-${tab.value}`} role="tabpanel" aria-labelledby={`tab-${tab.value}`} hidden />
      ))}
    </div>
  );
}
