"use client";

import {
  ChangeEvent,
  DragEvent,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import ThemeToggle from "./theme-toggle";
import {
  getTableColumns,
  getRowValue,
  isImportJob,
  isNodeWarList,
  isParseResult,
  isSavedNodeWarResult,
  isSavedNodeWarScores,
  resultToCsv,
  SAVED_PLAYER_COLUMNS,
  type ImportJob,
  type NodeWarList,
  type ParseResult,
  type SavedNodeWarResult,
  type SavedNodeWarScores,
} from "@/lib/parser-result";
type AuthMode = "sign-in" | "sign-up";

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const SUPPORTED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/bmp",
  "image/x-ms-bmp",
  "image/tiff",
]);
const PREVIEWABLE_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/bmp",
  "image/x-ms-bmp",
]);
const SUPPORTED_IMAGE_EXTENSION = /\.(png|jpe?g|webp|bmp|tiff?)$/i;
const authIsConfigured = isSupabaseConfigured();

function formatBytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function initials(email?: string) {
  return (email?.slice(0, 2) || "NW").toUpperCase();
}

function getClipboardImage(clipboardData: DataTransfer) {
  const itemFile = Array.from(clipboardData.items)
    .find((item) => item.kind === "file" && item.type.startsWith("image/"))
    ?.getAsFile();
  const candidate = itemFile || Array.from(clipboardData.files).find((entry) => entry.type.startsWith("image/"));
  if (!candidate || candidate.name) return candidate;

  const extension = candidate.type === "image/jpeg"
    ? "jpg"
    : candidate.type === "image/tiff"
      ? "tiff"
      : candidate.type.split("/")[1] || "png";
  return new File([candidate], `pasted-node-war.${extension}`, { type: candidate.type });
}

function apiError(payload: Record<string, unknown>, response: Response, fallback: string) {
  const message = String(payload.error || payload.detail || payload.title || fallback);
  const requestId = response.headers.get("x-request-id");
  return new Error(requestId ? `${message} (Request ID: ${requestId})` : message);
}

function waitForNextPoll(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("The import was cancelled.", "AbortError"));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, 2000);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export default function Home() {
  const inputRef = useRef<HTMLInputElement>(null);
  const parseAbortRef = useRef<AbortController | null>(null);
  const [supabase] = useState(() => authIsConfigured ? createClient() : null);
  const [file, setFile] = useState<File | null>(null);
  const [fileWasPasted, setFileWasPasted] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const [fileError, setFileError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [parseError, setParseError] = useState("");
  const [result, setResult] = useState<ParseResult | null>(null);
  const [savedResult, setSavedResult] = useState<SavedNodeWarResult | null>(null);
  const [savedScores, setSavedScores] = useState<SavedNodeWarScores | null>(null);
  const [importJob, setImportJob] = useState<ImportJob | null>(null);
  const [nodeWarList, setNodeWarList] = useState<NodeWarList | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [openingNodeWarId, setOpeningNodeWarId] = useState("");
  const [csvUrl, setCsvUrl] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!authIsConfigured);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const tableColumns = result ? getTableColumns(result.columns) : [];
  const savedTableColumns = savedScores ? getTableColumns(SAVED_PLAYER_COLUMNS) : [];

  useEffect(() => {
    return () => parseAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!supabase) return;

    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session);
        setAuthReady(true);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (active) {
          setSession(nextSession);
          setAuthReady(true);
        }
      },
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!authOpen && !historyOpen) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setAuthOpen(false);
        setHistoryOpen(false);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [authOpen, historyOpen]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (csvUrl) URL.revokeObjectURL(csvUrl);
    };
  }, [previewUrl, csvUrl]);

  const chooseFile = useCallback((candidate?: File, wasPasted = false) => {
    setFileError("");
    setParseError("");
    setResult(null);
    setSavedResult(null);
    setSavedScores(null);
    setImportJob(null);
    if (csvUrl) URL.revokeObjectURL(csvUrl);
    setCsvUrl("");
    if (!candidate) return;
    if (!SUPPORTED_IMAGE_TYPES.has(candidate.type) && !SUPPORTED_IMAGE_EXTENSION.test(candidate.name)) {
      setFileError("Choose a PNG, JPEG, WebP, BMP, or TIFF screenshot.");
      return;
    }
    if (candidate.size > MAX_FILE_BYTES) {
      setFileError("That image is larger than the 15 MB limit.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(candidate);
    setFileWasPasted(wasPasted);
    setPreviewUrl(URL.createObjectURL(candidate));
  }, [csvUrl, previewUrl]);

  useEffect(() => {
    const onPaste = (event: globalThis.ClipboardEvent) => {
      const target = event.target;
      if (
        authOpen
        || historyOpen
        || isParsing
        || (target instanceof HTMLElement && (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA"))
      ) return;

      const pastedImage = event.clipboardData ? getClipboardImage(event.clipboardData) : undefined;
      if (!pastedImage) return;
      event.preventDefault();
      chooseFile(pastedImage, true);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [authOpen, chooseFile, historyOpen, isParsing]);

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    chooseFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    chooseFile(event.dataTransfer.files?.[0]);
  };

  const onDropzoneKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      inputRef.current?.click();
    }
  };

  const removeFile = () => {
    parseAbortRef.current?.abort();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (csvUrl) URL.revokeObjectURL(csvUrl);
    setFile(null);
    setFileWasPasted(false);
    setPreviewUrl("");
    setCsvUrl("");
    setResult(null);
    setSavedResult(null);
    setSavedScores(null);
    setImportJob(null);
    setFileError("");
    setParseError("");
  };

  const handleParse = async () => {
    if (!file || isParsing) return;
    const controller = new AbortController();
    parseAbortRef.current = controller;
    setIsParsing(true);
    setProgress(12);
    setParseError("");
    setResult(null);
    setSavedResult(null);
    setSavedScores(null);
    setImportJob(null);
    if (csvUrl) URL.revokeObjectURL(csvUrl);
    setCsvUrl("");
    const progressTimer = window.setInterval(() => {
      setProgress((current) => Math.min(current + Math.max(2, Math.round((92 - current) / 8)), 92));
    }, 600);

    try {
      const formData = new FormData();
      formData.append("image", file);
      const response = await fetch("/api/parse", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
        signal: controller.signal,
      });
      const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) throw apiError(payload, response, "The screenshot could not be parsed.");
      const parsed = isParseResult(payload)
        ? payload
        : isParseResult(payload.data)
          ? payload.data
          : isParseResult(payload.result)
            ? payload.result
            : null;
      const saved = isSavedNodeWarResult(payload)
        ? payload
        : isSavedNodeWarResult(payload.data)
          ? payload.data
          : null;
      const acceptedJob = isImportJob(payload)
        ? payload
        : isImportJob(payload.data)
          ? payload.data
          : null;
      if (!parsed && !saved && !acceptedJob) {
        throw new Error("The parser returned an unexpected response format.");
      }
      if (parsed) {
        setResult(parsed);
        setSavedResult(null);
        if (typeof payload.csv_base64 === "string") {
          const binary = window.atob(payload.csv_base64);
          const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
          setCsvUrl(URL.createObjectURL(new Blob([bytes], { type: "text/csv;charset=utf-8" })));
        } else {
          setCsvUrl(URL.createObjectURL(new Blob([resultToCsv(parsed)], { type: "text/csv;charset=utf-8" })));
        }
      } else if (saved) {
        setSavedResult(saved);
        setResult(null);
      } else if (acceptedJob) {
        setImportJob(acceptedJob);
        let completedJob: ImportJob | null = null;
        for (let attempt = 0; attempt < 180; attempt += 1) {
          await waitForNextPoll(controller.signal);
          const jobResponse = await fetch(`/api/node-wars/jobs/${encodeURIComponent(acceptedJob.job_id)}`, {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          });
          const jobPayload = (await jobResponse.json().catch(() => ({}))) as Record<string, unknown>;
          if (!jobResponse.ok) throw apiError(jobPayload, jobResponse, "The import status could not be read.");
          if (!isImportJob(jobPayload)) throw new Error("The import status returned an unexpected response format.");
          setImportJob(jobPayload);
          setProgress((current) => Math.min(Math.max(current, jobPayload.status === "processing" ? 55 : 30), 94));
          if (jobPayload.status === "failed") {
            throw apiError(
              { error: jobPayload.error?.message || "The Node War import failed." },
              jobResponse,
              "The Node War import failed.",
            );
          }
          if (jobPayload.status === "completed") {
            completedJob = jobPayload;
            break;
          }
        }
        if (!completedJob?.result) throw new Error("The Node War import did not finish in time.");
        setSavedResult(completedJob.result);

        const scoresResponse = await fetch(`/api/node-wars/${encodeURIComponent(completedJob.result.id)}`, {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        const scoresPayload = (await scoresResponse.json().catch(() => ({}))) as Record<string, unknown>;
        if (!scoresResponse.ok) throw apiError(scoresPayload, scoresResponse, "The saved scoreboard could not be loaded.");
        if (!isSavedNodeWarScores(scoresPayload)) throw new Error("The saved scoreboard returned an unexpected response format.");
        setSavedScores(scoresPayload);
        setCsvUrl(URL.createObjectURL(new Blob([
          resultToCsv({ columns: SAVED_PLAYER_COLUMNS, rows: scoresPayload.players }),
        ], { type: "text/csv;charset=utf-8" })));
      }
      setProgress(100);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setParseError(error instanceof Error ? error.message : "Something went wrong while parsing.");
        setProgress(0);
      }
    } finally {
      window.clearInterval(progressTimer);
      if (parseAbortRef.current === controller) {
        parseAbortRef.current = null;
        setIsParsing(false);
      }
    }
  };

  const handleAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError("");
    setAuthMessage("");
    if (!supabase) {
      setAuthError("Supabase is not configured yet. Add the project URL and public key to your environment.");
      return;
    }
    setAuthBusy(true);
    try {
      if (authMode === "sign-in") {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        setSession(data.session);
        setAuthOpen(false);
        setPassword("");
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        if (data.session) {
          setSession(data.session);
          setAuthOpen(false);
        } else {
          setAuthMessage("Check your inbox to confirm your email, then sign in.");
          setAuthMode("sign-in");
        }
        setPassword("");
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const loadSavedNodeWars = async () => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const response = await fetch("/api/node-wars", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) throw apiError(payload, response, "Saved Node Wars could not be loaded.");
      if (!isNodeWarList(payload)) throw new Error("The saved Node War list returned an unexpected response format.");
      setNodeWarList(payload);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Saved Node Wars could not be loaded.");
    } finally {
      setHistoryLoading(false);
    }
  };

  const openSavedNodeWar = async (nodeWarId: string) => {
    setOpeningNodeWarId(nodeWarId);
    setHistoryError("");
    try {
      const response = await fetch(`/api/node-wars/${encodeURIComponent(nodeWarId)}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) throw apiError(payload, response, "The saved scoreboard could not be loaded.");
      if (!isSavedNodeWarScores(payload)) throw new Error("The saved scoreboard returned an unexpected response format.");

      if (csvUrl) URL.revokeObjectURL(csvUrl);
      setResult(null);
      setImportJob(null);
      setSavedScores(payload);
      setSavedResult({
        id: payload.id,
        war_date: payload.war_date,
        result: payload.result,
        needs_review: payload.needs_review,
        player_count: payload.players.length,
      });
      setCsvUrl(URL.createObjectURL(new Blob([
        resultToCsv({ columns: SAVED_PLAYER_COLUMNS, rows: payload.players }),
      ], { type: "text/csv;charset=utf-8" })));
      setHistoryOpen(false);
      window.requestAnimationFrame(() => document.getElementById("saved-result-title")?.scrollIntoView({ behavior: "smooth" }));
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "The saved scoreboard could not be loaded.");
    } finally {
      setOpeningNodeWarId("");
    }
  };

  const signOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (!error) {
      setSession(null);
      setHistoryOpen(false);
      setNodeWarList(null);
    }
  };

  return (
    <main className="app-shell">
      <div className="ambient ambient-one" aria-hidden="true" />
      <div className="ambient ambient-two" aria-hidden="true" />
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Node War Ledger home">
          <span className="brand-mark" aria-hidden="true"><span>NW</span></span>
          <span className="brand-copy"><strong>Node War Ledger</strong><small>Screenshot parser</small></span>
        </a>
        <div className="header-actions">
          <ThemeToggle />
          <div className="account-actions">
            {!authReady ? <span className="session-loading">Checking session…</span> : session ? (
              <div className="signed-in">
                <span className="avatar">{initials(session.user?.email)}</span>
                <span className="account-copy"><small>Signed in</small><strong>{session.user?.email || "Supabase user"}</strong></span>
                <button className="header-button saved-wars-button" type="button" onClick={loadSavedNodeWars}>Saved wars</button>
                <button className="text-button" type="button" onClick={signOut}>Sign out</button>
              </div>
            ) : (
              <><span className="guest-pill"><span /> Guest mode</span><button className="header-button" type="button" onClick={() => setAuthOpen(true)}>Sign in</button></>
            )}
          </div>
        </div>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow"><span /> Built for Black Desert guilds</div>
          <h1>From screenshot<br />to <em>score sheet.</em></h1>
          <p className="hero-description">Drop in your Node War results. We’ll read every player row and hand back a clean, ready-to-use CSV.</p>
          <div className="trust-row"><span><b>01</b> Upload</span><i /><span><b>02</b> Parse</span><i /><span><b>03</b> Export</span></div>
          <p className="privacy-note"><span aria-hidden="true">◇</span> Screenshots are processed for your request and are not stored here.</p>
        </div>

        <div className="upload-panel">
          <div className="panel-heading">
            <div><span className="panel-kicker">New parse</span><h2>Upload result screen</h2></div>
            <span className={`mode-badge ${session ? "authenticated" : ""}`}><span /> {session ? "Authenticated" : "Anonymous"}</span>
          </div>
          <input ref={inputRef} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/tiff,.bmp,.tif,.tiff" onChange={onFileChange} />
          {!file ? (
            <div className={`dropzone ${isDragging ? "dragging" : ""}`} role="button" tabIndex={0} aria-label="Upload or paste a Node War screenshot" onClick={() => inputRef.current?.click()} onKeyDown={onDropzoneKeyDown} onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={() => setIsDragging(false)} onDrop={onDrop}>
              <span className="upload-icon" aria-hidden="true"><span>↑</span></span>
              <h3>Drop or paste your screenshot</h3><p><strong>Browse your files</strong> or press <kbd>Ctrl/⌘ V</kbd></p>
              <span className="file-rules">PNG, JPG, WebP, BMP, or TIFF · up to 15 MB · minimum 960 × 540</span>
            </div>
          ) : (
            <div className="file-preview">
              {PREVIEWABLE_IMAGE_TYPES.has(file.type) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="Selected Node War scoreboard screenshot" />
              ) : (
                <div className="file-preview-placeholder" aria-hidden="true"><span>TIFF</span><small>Preview unavailable</small></div>
              )}
              <div className="file-overlay">
                <div className="file-info"><span className="file-status" aria-hidden="true">✓</span><span><strong>{file.name || "Pasted screenshot"}</strong><small>{formatBytes(file.size)} · {fileWasPasted ? "Pasted from clipboard" : "Ready to parse"}</small></span></div>
                <button type="button" onClick={removeFile} aria-label="Remove selected screenshot">×</button>
              </div>
            </div>
          )}
          {fileError && <p className="inline-error" role="alert">{fileError}</p>}
          {parseError && <p className="inline-error" role="alert">{parseError}</p>}
          {isParsing && <div className="parse-progress" role="status" aria-live="polite"><div><span>{importJob ? importJob.status === "queued" ? "Import queued…" : "Reading and saving scoreboard…" : "Reading scoreboard…"}</span><strong>{progress}%</strong></div><span className="progress-track"><span style={{ width: `${progress}%` }} /></span></div>}
          <button className="parse-button" type="button" onClick={handleParse} disabled={!file || isParsing}><span>{isParsing ? importJob ? "Importing scoreboard" : "Parsing screenshot" : "Parse scoreboard"}</span><span className="button-arrow" aria-hidden="true">→</span></button>
          {!session && <button className="auth-nudge" type="button" onClick={() => setAuthOpen(true)}>Sign in to attach your Supabase identity <span aria-hidden="true">↗</span></button>}
        </div>
      </section>

      {savedResult && (
        <section className="results-section saved-result-section" aria-labelledby="saved-result-title">
          <div className="results-heading">
            <div>
              <span className="panel-kicker">Import complete</span>
              <div className="result-title-row">
                <h2 id="saved-result-title">Node War saved</h2>
                <span className={`outcome-badge ${savedResult.result === "WIN" ? "win" : savedResult.result === "LOSE" ? "loss" : ""}`}>{savedResult.result || "Result pending"}</span>
              </div>
              <p>{savedResult.war_date || "Date unavailable"} · Record {savedResult.id}</p>
            </div>
            <div className="saved-actions">
              <span className={`review-badge ${savedResult.needs_review ? "review" : "ready"}`}>{savedResult.needs_review ? "Review needed" : "Ready"}</span>
              {csvUrl && <a className="download-button" href={csvUrl} download={`nodewar-${savedResult.war_date || "scores"}.csv`}>Download CSV <span>↓</span></a>}
            </div>
          </div>
          <div className="result-stats" aria-label="Saved import details">
            <span><small>Players saved</small><strong>{savedResult.player_count}</strong></span>
            <span><small>War date</small><strong>{savedResult.war_date || "—"}</strong></span>
            <span><small>Outcome</small><strong>{savedResult.result || "—"}</strong></span>
            <span><small>Manual review</small><strong>{savedResult.needs_review ? "Required" : "Not required"}</strong></span>
            <span><small>Classes matched</small><strong>{savedScores?.ocr_metadata.class_recognition?.matched ?? "—"}</strong></span>
            <span><small>Names verified</small><strong>{savedScores?.ocr_metadata.family_recognition?.verified ?? "—"}</strong></span>
            <span><small>Parser</small><strong>{savedScores?.ocr_metadata.parser_version || "—"}</strong></span>
          </div>
          {savedScores ? (
            <>
              <div className="table-wrap">
                <table className="score-table">
                  <thead><tr>{savedTableColumns.map((column) => <th key={column.key} className={column.numeric ? "numeric" : undefined}>{column.label}</th>)}</tr></thead>
                  <tbody>
                    {savedScores.players.map((player) => (
                      <tr key={player.id}>
                        {savedTableColumns.map((column) => {
                          const value = getRowValue(player, column);
                          return <td key={column.key} className={column.numeric ? "numeric" : undefined} data-column={column.label}>{value == null || value === "" ? "—" : String(value)}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!!savedScores.ocr_metadata.warnings?.length && <p className="result-warning">Review suggested: {savedScores.ocr_metadata.warnings.join(" · ")}</p>}
              <p className="saved-note">Saved {new Date(savedScores.created_at).toLocaleString()} from {savedScores.source_file || "the uploaded screenshot"}.</p>
            </>
          ) : (
            <p className="saved-note">{importJob?.status === "completed" && !isParsing ? "The import was saved, but its player scores could not be loaded." : importJob ? "The authenticated import was stored successfully. Loading its saved player scores…" : "The authenticated import was stored successfully; this response only included its summary."}</p>
          )}
        </section>
      )}

      {result && (
        <section className="results-section" aria-labelledby="results-title">
          <div className="results-heading">
            <div>
              <span className="panel-kicker">Parse complete</span>
              <div className="result-title-row">
                <h2 id="results-title">{result.rows.length} players recognized</h2>
                <span className={`outcome-badge ${result.result === "WIN" ? "win" : result.result === "LOSE" ? "loss" : ""}`}>{result.result || "Result"}</span>
              </div>
              <p>{result.date || "Date unavailable"} · {result.source || "Uploaded screenshot"}</p>
            </div>
            {csvUrl && <a className="download-button" href={csvUrl} download={`nodewar-${result.date || "scores"}.csv`}>Download CSV <span>↓</span></a>}
          </div>
          <div className="result-stats" aria-label="Parse details">
            <span><small>Table rows</small><strong>{result.rows.length}</strong></span>
            <span><small>Anchor confidence</small><strong>{result.anchor ? `${Math.round(result.anchor.confidence * 100)}%` : "—"}</strong></span>
            <span><small>Classes matched</small><strong>{result.class_recognition?.matched ?? "—"}</strong></span>
            <span><small>Class ambiguous</small><strong>{result.class_recognition?.ambiguous ?? "—"}</strong></span>
            <span><small>Names verified</small><strong>{result.family_recognition?.verified ?? "—"}</strong></span>
            <span><small>Names corrected</small><strong>{result.family_recognition?.corrected ?? "—"}</strong></span>
            <span><small>Name ambiguous</small><strong>{result.family_recognition?.ambiguous ?? "—"}</strong></span>
            <span><small>Parser</small><strong>{result.parser_version || "—"}</strong></span>
          </div>
          <div className="table-wrap">
            <table className="score-table">
              <thead><tr>{tableColumns.map((column) => <th key={column.key} className={column.numeric ? "numeric" : undefined}>{column.label}</th>)}</tr></thead>
              <tbody>
                {result.rows.map((row, rowIndex) => (
                  <tr key={`${String(getRowValue(row, tableColumns[0]) || "player")}-${rowIndex}`}>
                    {tableColumns.map((column) => (
                      <td key={column.key} className={column.numeric ? "numeric" : undefined} data-column={column.label}>
                        {getRowValue(row, column) == null || getRowValue(row, column) === "" ? "—" : String(getRowValue(row, column))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.rows.length === 0 && <p className="empty-result">The scoreboard was found, but no player rows were returned.</p>}
          {!!result.warnings?.length && <p className="result-warning">Review suggested: {result.warnings.join(" · ")}</p>}
        </section>
      )}
      <footer><span>Node War Ledger</span><p>Built for clean reports after the dust settles.</p></footer>

      {authOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setAuthOpen(false); }}>
          <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="modal-close" type="button" onClick={() => setAuthOpen(false)} aria-label="Close sign in">×</button>
            <span className="modal-mark" aria-hidden="true">NW</span><span className="panel-kicker">Optional account</span>
            <h2 id="auth-title">{authMode === "sign-in" ? "Welcome back" : "Create your account"}</h2>
            <p>Your session is cookie-backed. The server forwards your verified token only when calling the parser, and guest mode remains available.</p>
            <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
              <button type="button" role="tab" aria-selected={authMode === "sign-in"} onClick={() => { setAuthMode("sign-in"); setAuthError(""); }}>Sign in</button>
              <button type="button" role="tab" aria-selected={authMode === "sign-up"} onClick={() => { setAuthMode("sign-up"); setAuthError(""); }}>Create account</button>
            </div>
            <form onSubmit={handleAuth}>
              <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@guild.com" required /></label>
              <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={authMode === "sign-in" ? "current-password" : "new-password"} placeholder="At least 6 characters" minLength={6} required /></label>
              {authError && <p className="inline-error" role="alert">{authError}</p>}{authMessage && <p className="inline-success" role="status">{authMessage}</p>}
              <button className="auth-submit" type="submit" disabled={authBusy}>{authBusy ? "Please wait…" : authMode === "sign-in" ? "Sign in securely" : "Create account"}</button>
            </form>
            <button className="continue-guest" type="button" onClick={() => setAuthOpen(false)}>Continue as guest</button>
          </section>
        </div>
      )}

      {historyOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setHistoryOpen(false); }}>
          <section className="history-modal" role="dialog" aria-modal="true" aria-labelledby="history-title">
            <button className="modal-close" type="button" onClick={() => setHistoryOpen(false)} aria-label="Close saved Node Wars">×</button>
            <div className="history-heading">
              <div><span className="panel-kicker">Account archive</span><h2 id="history-title">Saved Node Wars</h2><p>{nodeWarList ? `${nodeWarList.count} saved ${nodeWarList.count === 1 ? "war" : "wars"}` : "Your imported scoreboards"}</p></div>
              <button className="refresh-history" type="button" onClick={loadSavedNodeWars} disabled={historyLoading}>Refresh</button>
            </div>
            {historyError && <p className="inline-error" role="alert">{historyError}</p>}
            {historyLoading && !nodeWarList ? <div className="history-loading" role="status">Loading saved Node Wars…</div> : nodeWarList?.node_wars.length ? (
              <div className="history-list">
                {nodeWarList.node_wars.map((nodeWar) => (
                  <button className="history-item" type="button" key={nodeWar.id} onClick={() => openSavedNodeWar(nodeWar.id)} disabled={!!openingNodeWarId}>
                    <span className="history-date"><small>War date</small><strong>{nodeWar.war_date || "Undetected"}</strong></span>
                    <span className={`outcome-badge ${nodeWar.result === "WIN" ? "win" : nodeWar.result === "LOSE" ? "loss" : ""}`}>{nodeWar.result || "Unknown"}</span>
                    <span className="history-meta"><strong>{nodeWar.player_count} players</strong><small>{nodeWar.source_file || "Uploaded scoreboard"} · {new Date(nodeWar.created_at).toLocaleDateString()}</small></span>
                    {nodeWar.needs_review && <span className="review-badge review">Review</span>}
                    <span className="history-arrow" aria-hidden="true">{openingNodeWarId === nodeWar.id ? "…" : "→"}</span>
                  </button>
                ))}
              </div>
            ) : !historyLoading && !historyError ? (
              <div className="history-empty"><strong>No saved Node Wars yet</strong><p>Import a scoreboard while signed in and it will appear here.</p></div>
            ) : null}
          </section>
        </div>
      )}
    </main>
  );
}
