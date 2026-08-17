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
import ThemeToggle from "./theme-toggle";
import {
  getTableColumns,
  getRowValue,
  isImportJob,
  isImportJobBatch,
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
type FrontendSession = { username: string };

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
function formatBytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function initials(username?: string) {
  return (username?.slice(0, 2) || "NW").toUpperCase();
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

export default function Home() {
  const inputRef = useRef<HTMLInputElement>(null);
  const parseAbortRef = useRef<AbortController | null>(null);
  const [files, setFiles] = useState<File[]>([]);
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
  const [acceptedJobs, setAcceptedJobs] = useState<ImportJob[]>([]);
  const [nodeWarList, setNodeWarList] = useState<NodeWarList | null>(null);
  const [jobList, setJobList] = useState<ImportJob[] | null>(null);
  const [historyTab, setHistoryTab] = useState<"jobs" | "wars">("wars");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [openingNodeWarId, setOpeningNodeWarId] = useState("");
  const [csvUrl, setCsvUrl] = useState("");
  const [session, setSession] = useState<FrontendSession | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("sign-in");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const file = files[0] || null;
  const importJob = acceptedJobs[0] || null;
  const tableColumns = result ? getTableColumns(result.columns) : [];
  const savedTableColumns = savedScores ? getTableColumns(SAVED_PLAYER_COLUMNS) : [];

  useEffect(() => {
    return () => parseAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
      .then((response) => response.json())
      .then((payload: { authenticated?: boolean; username?: string }) => {
        if (active) setSession(payload.authenticated && payload.username ? { username: payload.username } : null);
      })
      .catch(() => {
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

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

  const chooseFiles = useCallback((candidates: File[], wasPasted = false) => {
    setFileError("");
    setParseError("");
    setResult(null);
    setSavedResult(null);
    setSavedScores(null);
    setAcceptedJobs([]);
    if (csvUrl) URL.revokeObjectURL(csvUrl);
    setCsvUrl("");
    if (!candidates.length) return;
    const nextFiles = wasPasted && session ? [...files, ...candidates] : candidates;
    if (!session && nextFiles.length > 1) {
      setFileError("Sign in to upload multiple screenshots at once.");
      return;
    }
    if (nextFiles.length > 10) {
      setFileError("Choose no more than 10 screenshots per batch.");
      return;
    }
    if (nextFiles.some((candidate) => !SUPPORTED_IMAGE_TYPES.has(candidate.type) && !SUPPORTED_IMAGE_EXTENSION.test(candidate.name))) {
      setFileError("Choose a PNG, JPEG, WebP, BMP, or TIFF screenshot.");
      return;
    }
    if (nextFiles.some((candidate) => candidate.size > MAX_FILE_BYTES) || nextFiles.reduce((total, candidate) => total + candidate.size, 0) > MAX_FILE_BYTES) {
      setFileError("The selected images exceed the combined 15 MB limit.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFiles(nextFiles);
    setFileWasPasted(wasPasted);
    setPreviewUrl(URL.createObjectURL(nextFiles[0]));
  }, [csvUrl, files, previewUrl, session]);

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
      chooseFiles([pastedImage], true);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [authOpen, chooseFiles, historyOpen, isParsing]);

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    chooseFiles(Array.from(event.target.files || []));
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    chooseFiles(Array.from(event.dataTransfer.files));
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
    setFiles([]);
    setFileWasPasted(false);
    setPreviewUrl("");
    setCsvUrl("");
    setResult(null);
    setSavedResult(null);
    setSavedScores(null);
    setAcceptedJobs([]);
    setFileError("");
    setParseError("");
  };

  const removeFileAt = (index: number) => {
    const nextFiles = files.filter((_, fileIndex) => fileIndex !== index);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFiles(nextFiles);
    setPreviewUrl(nextFiles[0] ? URL.createObjectURL(nextFiles[0]) : "");
    setFileWasPasted(false);
    setFileError("");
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
    setAcceptedJobs([]);
    if (csvUrl) URL.revokeObjectURL(csvUrl);
    setCsvUrl("");
    const progressTimer = window.setInterval(() => {
      setProgress((current) => Math.min(current + Math.max(2, Math.round((92 - current) / 8)), 92));
    }, 600);

    try {
      const formData = new FormData();
      if (session && files.length > 1) {
        files.forEach((selectedFile) => formData.append("images", selectedFile));
      } else {
        formData.append("image", file);
      }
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
      const acceptedBatch = isImportJobBatch(payload)
        ? payload
        : isImportJobBatch(payload.data)
          ? payload.data
          : null;
      if (!parsed && !saved && !acceptedJob && !acceptedBatch) {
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
        setAcceptedJobs([acceptedJob]);
      } else if (acceptedBatch) {
        setAcceptedJobs(acceptedBatch.jobs);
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
    setAuthBusy(true);
    try {
      const response = await fetch(authMode === "sign-in" ? "/api/auth/login" : "/api/auth/register", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(authMode === "sign-in"
          ? { username, password }
          : { email, username, password }),
      });
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (!response.ok) throw apiError(payload, response, "Authentication failed.");
      if (payload.authenticated === true) {
        setSession({ username });
        setAuthOpen(false);
        setPassword("");
      } else if (response.status === 202 && payload.status === "email_confirmation_required") {
        setAuthMessage("Check your inbox to confirm your email, then sign in with your username.");
        setAuthMode("sign-in");
        setPassword("");
      } else {
        throw new Error("The authentication service returned an unexpected response.");
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const loadSavedNodeWars = async () => {
    setHistoryTab("wars");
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

  const loadImportJobs = async () => {
    setHistoryTab("jobs");
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const response = await fetch("/api/node-wars/jobs?limit=50", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) throw apiError(payload, response, "Processing jobs could not be loaded.");
      if (!isImportJobBatch(payload)) throw new Error("The processing job list returned an unexpected response format.");
      setJobList(payload.jobs);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Processing jobs could not be loaded.");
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
      setAcceptedJobs([]);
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
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } finally {
      setSession(null);
      setHistoryOpen(false);
      setNodeWarList(null);
      setJobList(null);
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
                <span className="avatar">{initials(session.username)}</span>
                <span className="account-copy"><small>Signed in</small><strong>{session.username}</strong></span>
                <button className="header-button saved-wars-button" type="button" onClick={loadImportJobs}>Account activity</button>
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
          <p className="hero-description">Drop in your Node War results. Guests receive the parsed scoreboard directly; signed-in imports are queued and saved in the background.</p>
          <div className="trust-row"><span><b>01</b> Upload</span><i /><span><b>02</b> Parse</span><i /><span><b>03</b> {session ? "Save" : "Export"}</span></div>
          <p className="privacy-note"><span aria-hidden="true">◇</span> {session ? "Authenticated imports are saved to your account." : "Guest screenshots are parsed without saving a Node War."}</p>
        </div>

        <div className="upload-panel">
          <div className="panel-heading">
            <div><span className="panel-kicker">New parse</span><h2>Upload result screen</h2></div>
            <span className={`mode-badge ${session ? "authenticated" : ""}`}><span /> {session ? "Authenticated" : "Anonymous"}</span>
          </div>
          <input ref={inputRef} className="visually-hidden" type="file" multiple={!!session} accept="image/png,image/jpeg,image/webp,image/bmp,image/tiff,.bmp,.tif,.tiff" onChange={onFileChange} />
          {!file ? (
            <div className={`dropzone ${isDragging ? "dragging" : ""}`} role="button" tabIndex={0} aria-label="Upload or paste a Node War screenshot" onClick={() => inputRef.current?.click()} onKeyDown={onDropzoneKeyDown} onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={() => setIsDragging(false)} onDrop={onDrop}>
              <span className="upload-icon" aria-hidden="true"><span>↑</span></span>
              <h3>Drop or paste your {session ? "screenshots" : "screenshot"}</h3><p><strong>Browse your files</strong> or press <kbd>Ctrl/⌘ V</kbd></p>
              <span className="file-rules">PNG, JPG, WebP, BMP, or TIFF · {session ? "up to 10 files" : "one file"} · 15 MB combined</span>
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
                <div className="file-info"><span className="file-status" aria-hidden="true">✓</span><span><strong>{file.name || "Pasted screenshot"}</strong><small>{formatBytes(files.reduce((total, selectedFile) => total + selectedFile.size, 0))} total · {files.length > 1 ? `${files.length} screenshots selected` : fileWasPasted ? "Pasted from clipboard" : "Ready to parse"}</small></span></div>
                <button type="button" onClick={removeFile} aria-label="Clear selected screenshots">×</button>
              </div>
            </div>
          )}
          {files.length > 1 && <div className="batch-file-list" aria-label="Selected screenshots">{files.slice(1).map((selectedFile, index) => <span key={`${selectedFile.name}-${selectedFile.lastModified}-${index}`}><span><strong>{selectedFile.name}</strong><small>{formatBytes(selectedFile.size)}</small></span><button type="button" onClick={() => removeFileAt(index + 1)} aria-label={`Remove ${selectedFile.name}`}>×</button></span>)}</div>}
          {fileError && <p className="inline-error" role="alert">{fileError}</p>}
          {parseError && <p className="inline-error" role="alert">{parseError}</p>}
          {isParsing && <div className="parse-progress" role="status" aria-live="polite"><div><span>{importJob ? importJob.status === "queued" ? "Import queued…" : "Reading and saving scoreboard…" : "Reading scoreboard…"}</span><strong>{progress}%</strong></div><span className="progress-track"><span style={{ width: `${progress}%` }} /></span></div>}
          <button className="parse-button" type="button" onClick={handleParse} disabled={!file || isParsing}><span>{isParsing ? "Submitting screenshot" : session ? `Queue ${files.length > 1 ? `${files.length} scoreboard imports` : "scoreboard import"}` : "Parse scoreboard"}</span><span className="button-arrow" aria-hidden="true">→</span></button>
          {!session && <button className="auth-nudge" type="button" onClick={() => setAuthOpen(true)}>Sign in to save imports to your account <span aria-hidden="true">↗</span></button>}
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

      {importJob && !savedResult && (
        <section className="results-section queued-result-section" aria-labelledby="queued-result-title">
          <div className="results-heading queued-heading">
            <div>
              <span className="panel-kicker">Upload accepted</span>
              <div className="result-title-row">
                <h2 id="queued-result-title">{acceptedJobs.length} Node War {acceptedJobs.length === 1 ? "import" : "imports"} queued</h2>
                <span className="job-status-badge"><span /> accepted</span>
              </div>
              <p>The server is processing this screenshot in the background. You can leave this page or upload another one.</p>
            </div>
            <button className="download-button queued-history-button" type="button" onClick={loadImportJobs}>View processing jobs <span>→</span></button>
          </div>
          <div className="queued-jobs-list" aria-label="Queued import details">{acceptedJobs.map((job) => <span key={job.job_id}><span><small>{job.original_filename}</small><strong className="job-id">{job.job_id}</strong></span><span className="job-status-badge"><span /> {job.status}</span></span>)}</div>
          <p className="saved-note">Track these imports under Account activity. Completed jobs link to their saved scoreboards.</p>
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
            <p>Your backend session is stored in secure HTTP-only cookies and refreshed automatically. Guest parsing remains available without an account.</p>
            <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
              <button type="button" role="tab" aria-selected={authMode === "sign-in"} onClick={() => { setAuthMode("sign-in"); setAuthError(""); setAuthMessage(""); }}>Sign in</button>
              <button type="button" role="tab" aria-selected={authMode === "sign-up"} onClick={() => { setAuthMode("sign-up"); setAuthError(""); setAuthMessage(""); }}>Create account</button>
            </div>
            <form onSubmit={handleAuth}>
              {authMode === "sign-up" && <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@guild.com" required /></label>}
              <label>Username<input type="text" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="PlayerOne" pattern="[A-Za-z0-9_]{3,30}" title="3–30 letters, numbers, or underscores" required /></label>
              <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={authMode === "sign-in" ? "current-password" : "new-password"} placeholder={authMode === "sign-up" ? "At least 8 characters" : "Your password"} minLength={authMode === "sign-up" ? 8 : 1} required /></label>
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
            <button className="modal-close" type="button" onClick={() => setHistoryOpen(false)} aria-label="Close account activity">×</button>
            <div className="history-heading">
              <div><span className="panel-kicker">Your account</span><h2 id="history-title">Account activity</h2><p>{historyTab === "jobs" ? "Recent image-processing jobs" : "Completed Node War scoreboards"}</p></div>
              <button className="refresh-history" type="button" onClick={historyTab === "jobs" ? loadImportJobs : loadSavedNodeWars} disabled={historyLoading}>Refresh</button>
            </div>
            <div className="history-tabs" role="tablist" aria-label="Account activity view"><button type="button" role="tab" aria-selected={historyTab === "jobs"} onClick={loadImportJobs}>Processing jobs</button><button type="button" role="tab" aria-selected={historyTab === "wars"} onClick={loadSavedNodeWars}>Saved wars</button></div>
            {historyError && <p className="inline-error" role="alert">{historyError}</p>}
            {historyTab === "jobs" ? historyLoading && !jobList ? <div className="history-loading" role="status">Loading processing jobs…</div> : jobList?.length ? (
              <div className="history-list job-history-list">
                {jobList.map((job) => (
                  <button className="history-item job-history-item" type="button" key={job.job_id} onClick={() => job.result?.id && openSavedNodeWar(job.result.id)} disabled={!job.result?.id || !!openingNodeWarId}>
                    <span className="history-date"><small>Submitted</small><strong>{new Date(job.submitted_at).toLocaleDateString()}</strong></span>
                    <span className={`job-status-badge job-${job.status}`}><span /> {job.status}</span>
                    <span className="history-meta"><strong>{job.original_filename}</strong><small>{job.error?.message || `Updated ${new Date(job.updated_at || job.submitted_at).toLocaleString()}`}</small></span>
                    <span className="history-arrow" aria-hidden="true">{job.result?.id ? "→" : ""}</span>
                  </button>
                ))}
              </div>
            ) : !historyLoading && !historyError ? <div className="history-empty"><strong>No processing jobs yet</strong><p>Queue an authenticated scoreboard import and it will appear here.</p></div> : null : historyLoading && !nodeWarList ? <div className="history-loading" role="status">Loading saved Node Wars…</div> : nodeWarList?.node_wars.length ? (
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
