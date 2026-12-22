"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { emptyProject } from "@/lib/project-types";

export const initialFilters = { query: "", filter: "all", page: 0, keyword: "", theme: "", expanded: new Set<string>() };

// The shared layout survives client-side navigation. Keep this state in the
// current React tree only, never in URLs, history entries or browser storage.
function useSessionState() {
  const [project, setProject] = useState(emptyProject);
  const [opened, setOpened] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("");
  const [matrix, setMatrix] = useState(false);
  const [filters, setFilters] = useState(initialFilters);
  const [showFiles, setShowFiles] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [guiding, setGuiding] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    function protect(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);

  return {
    project, setProject, opened, setOpened, dirty, setDirty, status, setStatus,
    matrix, setMatrix, filters, setFilters, showFiles, setShowFiles, analyzing, setAnalyzing, guiding, setGuiding,
  };
}

const ReviewSession = createContext<ReturnType<typeof useSessionState> | null>(null);

export function ReviewSessionProvider({ children }: { children: ReactNode }) {
  const session = useSessionState();
  return <ReviewSession.Provider value={session}>{children}</ReviewSession.Provider>;
}

export function useReviewSession() {
  const session = useContext(ReviewSession);
  if (!session) throw new Error("Missing review session provider.");
  return session;
}
