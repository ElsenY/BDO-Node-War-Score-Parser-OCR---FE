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
import {
  getTableColumns,
  isParseResult,
  resultToCsv,
  type ParseResult,
} from "@/lib/parser-result";
type AuthMode = "sign-in" | "sign-up";

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const authIsConfigured = isSupabaseConfigured();

function formatBytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function initials(email?: string) {
  return (email?.slice(0, 2) || "NW").toUpperCase();
}

export default function Home() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [supabase] = useState(() => authIsConfigured ? createClient() : null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [fileError, setFileError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [parseError, setParseError] = useState("");
  const [result, setResult] = useState<ParseResult | null>(null);
  const [csvUrl, setCsvUrl] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const tableColumns = result ? getTableColumns(result.columns) : [];

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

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
    if (!authOpen) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setAuthOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [authOpen]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (csvUrl) URL.revokeObjectURL(csvUrl);
    };
  }, [previewUrl, csvUrl]);

  const chooseFile = useCallback((candidate?: File) => {
    setFileError("");
    setParseError("");
    setResult(null);
    if (csvUrl) URL.revokeObjectURL(csvUrl);
    setCsvUrl("");
    if (!candidate) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(candidate.type)) {
      setFileError("Choose a PNG, JPEG, or WebP screenshot.");
      return;
    }
    if (candidate.size > MAX_FILE_BYTES) {
      setFileError("That image is larger than the 15 MB limit.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(candidate);
    setPreviewUrl(URL.createObjectURL(candidate));
  }, [csvUrl, previewUrl]);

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
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (csvUrl) URL.revokeObjectURL(csvUrl);
    setFile(null);
    setPreviewUrl("");
    setCsvUrl("");
    setResult(null);
    setFileError("");
    setParseError("");
  };

  const handleParse = async () => {
    if (!file || isParsing) return;
    setIsParsing(true);
    setProgress(12);
    setParseError("");
    setResult(null);
    if (csvUrl) URL.revokeObjectURL(csvUrl);
    setCsvUrl("");
    const progressTimer = window.setInterval(() => {
      setProgress((current) => Math.min(current + Math.max(2, Math.round((92 - current) / 8)), 92));
    }, 600);

    try {
      const formData = new FormData();
      formData.append("image", file);
      formData.append("output", "both");
      const response = await fetch("/api/parse", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) throw new Error(String(payload.detail || payload.title || "The screenshot could not be parsed."));
      const parsed = isParseResult(payload)
        ? payload
        : isParseResult(payload.data)
          ? payload.data
          : isParseResult(payload.result)
            ? payload.result
            : null;
      if (!parsed) {
        throw new Error("The parser returned an unexpected response format.");
      }
      setResult(parsed);
      if (typeof payload.csv_base64 === "string") {
        const binary = window.atob(payload.csv_base64);
        const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
        setCsvUrl(URL.createObjectURL(new Blob([bytes], { type: "text/csv;charset=utf-8" })));
      } else {
        setCsvUrl(URL.createObjectURL(new Blob([resultToCsv(parsed)], { type: "text/csv;charset=utf-8" })));
      }
      setProgress(100);
    } catch (error) {
      setParseError(error instanceof Error ? error.message : "Something went wrong while parsing.");
      setProgress(0);
    } finally {
      window.clearInterval(progressTimer);
      setIsParsing(false);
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

  const signOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (!error) setSession(null);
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
        <div className="account-actions">
          {!authReady ? <span className="session-loading">Checking session…</span> : session ? (
            <div className="signed-in">
              <span className="avatar">{initials(session.user?.email)}</span>
              <span className="account-copy"><small>Signed in</small><strong>{session.user?.email || "Supabase user"}</strong></span>
              <button className="text-button" type="button" onClick={signOut}>Sign out</button>
            </div>
          ) : (
            <><span className="guest-pill"><span /> Guest mode</span><button className="header-button" type="button" onClick={() => setAuthOpen(true)}>Sign in</button></>
          )}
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
          <input ref={inputRef} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={onFileChange} />
          {!file ? (
            <div className={`dropzone ${isDragging ? "dragging" : ""}`} role="button" tabIndex={0} onClick={() => inputRef.current?.click()} onKeyDown={onDropzoneKeyDown} onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={() => setIsDragging(false)} onDrop={onDrop}>
              <span className="upload-icon" aria-hidden="true"><span>↑</span></span>
              <h3>Drop your screenshot here</h3><p>or <strong>browse your files</strong></p>
              <span className="file-rules">PNG, JPG, or WebP · up to 15 MB · minimum 960 × 540</span>
            </div>
          ) : (
            <div className="file-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="Selected Node War scoreboard screenshot" />
              <div className="file-overlay">
                <div className="file-info"><span className="file-status" aria-hidden="true">✓</span><span><strong>{file.name}</strong><small>{formatBytes(file.size)} · Ready to parse</small></span></div>
                <button type="button" onClick={removeFile} aria-label="Remove selected screenshot">×</button>
              </div>
            </div>
          )}
          {fileError && <p className="inline-error" role="alert">{fileError}</p>}
          {parseError && <p className="inline-error" role="alert">{parseError}</p>}
          {isParsing && <div className="parse-progress" role="status" aria-live="polite"><div><span>Reading scoreboard…</span><strong>{progress}%</strong></div><span className="progress-track"><span style={{ width: `${progress}%` }} /></span></div>}
          <button className="parse-button" type="button" onClick={handleParse} disabled={!file || isParsing}><span>{isParsing ? "Parsing screenshot" : "Parse scoreboard"}</span><span className="button-arrow" aria-hidden="true">→</span></button>
          {!session && <button className="auth-nudge" type="button" onClick={() => setAuthOpen(true)}>Sign in to attach your Supabase identity <span aria-hidden="true">↗</span></button>}
        </div>
      </section>

      {result && (
        <section className="results-section" aria-labelledby="results-title">
          <div className="results-heading">
            <div>
              <span className="panel-kicker">Parse complete</span>
              <div className="result-title-row">
                <h2 id="results-title">{result.rows.length} players recognized</h2>
                <span className={`outcome-badge ${result.result === "WIN" ? "win" : result.result === "LOSS" ? "loss" : ""}`}>{result.result || "Result"}</span>
              </div>
              <p>{result.date || "Date unavailable"} · {result.source || "Uploaded screenshot"}</p>
            </div>
            {csvUrl && <a className="download-button" href={csvUrl} download={`nodewar-${result.date || "scores"}.csv`}>Download CSV <span>↓</span></a>}
          </div>
          <div className="result-stats" aria-label="Parse details">
            <span><small>Table rows</small><strong>{result.rows.length}</strong></span>
            <span><small>Anchor confidence</small><strong>{result.anchor ? `${Math.round(result.anchor.confidence * 100)}%` : "—"}</strong></span>
            <span><small>Classes matched</small><strong>{result.class_recognition?.matched ?? "—"}</strong></span>
            <span><small>Ambiguous</small><strong>{result.class_recognition?.ambiguous ?? "—"}</strong></span>
            <span><small>Parser</small><strong>{result.parser_version || "—"}</strong></span>
          </div>
          <div className="table-wrap">
            <table className="score-table">
              <thead><tr>{tableColumns.map((column) => <th key={column.key} className={column.numeric ? "numeric" : undefined}>{column.label}</th>)}</tr></thead>
              <tbody>
                {result.rows.map((row, rowIndex) => (
                  <tr key={`${String(row[0] || "player")}-${rowIndex}`}>
                    {tableColumns.map((column) => (
                      <td key={column.key} className={column.numeric ? "numeric" : undefined} data-column={column.label}>
                        {row[column.index] == null || row[column.index] === "" ? "—" : String(row[column.index])}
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
    </main>
  );
}
