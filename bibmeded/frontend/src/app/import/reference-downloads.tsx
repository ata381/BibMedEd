import { useId, useState } from "react";
import { Button } from "@/components/ui";
import { referencesBibtex, referencesRis } from "@/lib/reference-export";
import type { ReferenceRecord } from "@/lib/references";
import { download } from "./download";

export function ReferenceDownloads({ records, blocked = false }: { records: ReferenceRecord[]; blocked?: boolean }) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const disabled = blocked || !records.length;

  function exportFile(format: "RIS" | "BibTeX") {
    try {
      if (format === "RIS") download("references.ris", "application/x-research-info-systems", referencesRis(records));
      else download("references.bib", "application/x-bibtex", referencesBibtex(records));
      setMessage(format + " download started.");
    } catch {
      setMessage("Could not export these references. Download your project to keep your decisions.");
    }
  }

  return (
    <>
      <Button variant="outline" leadingIcon="archive" disabled={disabled} aria-expanded={open && !disabled}
        aria-controls={panel} aria-describedby={blocked ? "review-required" : undefined} onClick={() => { setOpen(!open); setMessage(""); }}>
        Export {records.length} {records.length === 1 ? "reference" : "references"}
      </Button>
      <section id={panel} hidden={!open || disabled} aria-label="Export references"
        className="order-last basis-full rounded-lg bg-surface-sunken p-4 text-sm">
        <p>Downloads include every paper in the analysis, even when a list filter hides some papers.</p>
        <p className="mt-1 text-on-surface-muted">Only normalized fields are exported. BibTeX keys are regenerated. Keep the originals and download your project to preserve review decisions.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" leadingIcon="download" onClick={() => exportFile("RIS")}>Download RIS</Button>
          <Button size="sm" leadingIcon="download" onClick={() => exportFile("BibTeX")}>Download BibTeX</Button>
        </div>
        <p role="status" className="mt-1">{message}</p>
      </section>
    </>
  );
}
