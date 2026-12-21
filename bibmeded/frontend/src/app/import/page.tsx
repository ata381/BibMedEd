import type { Metadata } from "next";
import { ImportWorkspace } from "./import-workspace";

export const metadata: Metadata = {
  title: "Import references",
  description: "Combine PubMed, Scopus, Web of Science, RIS and BibTeX exports in your browser. Compare matching papers and download your review.",
};

export default function ImportPage() {
  return <ImportWorkspace />;
}
