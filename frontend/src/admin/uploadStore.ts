// The Uploads tab's state lives here, outside the tab, so a check or an import keeps going (with its percent)
// while the admin opens another tab or screen. The server runs each one as a job; this polls it.
import { useSyncExternalStore } from "react";
import { ApiError, BranchesResult, SalesResult, TargetsResult, startUploadJob, uploadJob } from "../api";

export type Master = "branches" | "users" | "sellers";
export type Wired = "sales" | "targets" | Master;
export type Result = { kind: "sales"; data: SalesResult } | { kind: "targets"; data: TargetsResult } | { kind: Master; data: BranchesResult };
export type Up =
  | { stage: "idle" }
  | { stage: "reading"; file: File; kind: Wired; sample?: boolean }
  | { stage: "preview"; file: File; kind: Wired; result: Result; importing: boolean; sample?: boolean }
  | { stage: "done"; file: File; kind: Wired };
export type UploadState = { up: Up; kind: Wired; percent: number; error: unknown; unseen: boolean };

const POLL_MS = 400;
let state: UploadState = { up: { stage: "idle" }, kind: "sales", percent: 0, error: null, unseen: false };
let run = 0;          // bumps on cancel / new file, so an old job's answer is dropped
let viewing = false;  // the Uploads tab is on screen
const subs = new Set<() => void>();
let onImported: ((kind: Wired, fileName: string) => void) | null = null;

function set(patch: Partial<UploadState>) { state = { ...state, ...patch }; subs.forEach((f) => f()); }

async function job(kind: Wired, file: File, dryRun: boolean, id: number): Promise<unknown> {
  const j = await startUploadJob(kind, file, dryRun);
  for (;;) {
    await new Promise((r) => window.setTimeout(r, POLL_MS));
    if (run !== id) throw new Error("cancelled");
    const now = await uploadJob(j.id);
    if (run !== id) throw new Error("cancelled");
    set({ percent: now.percent });
    if (now.state === "done") return now.result;
    if (now.state === "failed") throw new ApiError(now.error?.status ?? 500, now.error?.detail);
  }
}

export const uploads = {
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  get: () => state,
  setKind(kind: Wired) { set({ kind, error: null }); },
  setError(error: unknown) { set({ error }); },
  /** Called by the admin panel: refresh its data and say so once an import lands. */
  onImported(f: ((kind: Wired, fileName: string) => void) | null) { onImported = f; },
  /** The Uploads tab is shown (true) or left (false); showing it clears the "finished" mark. */
  view(on: boolean) { viewing = on; if (on && state.unseen) set({ unseen: false }); },

  check(file: File, sample = false) {
    const id = ++run;
    const kind: Wired = sample ? "sales" : state.kind;
    set({ up: { stage: "reading", file, kind, sample }, percent: 0, error: null });
    job(kind, file, true, id).then(
      (data) => { if (run === id) set({ up: { stage: "preview", file, kind, result: { kind, data } as Result, importing: false, sample } }); },
      (e) => { if (run === id) set({ up: { stage: "idle" }, error: e }); },
    );
  },

  importNow() {
    const up = state.up;
    if (up.stage !== "preview" || up.importing) return;
    const id = run, { file, kind } = up;
    set({ up: { ...up, importing: true }, percent: 0, error: null });
    job(kind, file, false, id).then(
      (data) => {
        if (run !== id) return;
        if (kind === "sales" && (data as SalesResult).status === "skipped_duplicate") {
          set({ up: { stage: "preview", file, kind, result: { kind: "sales", data: data as SalesResult }, importing: false } });
          return;
        }
        set({ up: { stage: "done", file, kind }, unseen: !viewing });
        onImported?.(kind, file.name);
      },
      (e) => {
        if (run !== id) return;
        set({ error: e, up: state.up.stage === "preview" ? { ...state.up, importing: false } : state.up });
      },
    );
  },

  cancel() { run++; set({ up: { stage: "idle" }, error: null, percent: 0 }); },
};

export function useUploads(): UploadState {
  return useSyncExternalStore(uploads.subscribe, uploads.get);
}
