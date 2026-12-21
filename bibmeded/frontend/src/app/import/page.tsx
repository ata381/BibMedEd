import type { Metadata } from "next";
import { ImportWorkspace } from "./import-workspace";

export const metadata: Metadata = {
  title: "Import references",
  description: "Review and analyze RIS and BibTeX files in your browser. Download a report and CSV without an account or installation.",
};

export default function ImportPage() {
  return <ImportWorkspace />;
}
