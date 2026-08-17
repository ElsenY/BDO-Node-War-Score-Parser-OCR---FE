import {
  clearAppSession,
  getAppSession,
  getRefreshSession,
  setAppSession,
  type AppSession,
  type RefreshSession,
} from "@/lib/auth-session";
import { apiProblem, backendURL, proxyJSON, requestID } from "@/lib/backend-api";

type BackendAuthSession = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
};

function isBackendAuthSession(value: unknown): value is BackendAuthSession {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<BackendAuthSession>;
  return typeof candidate.access_token === "string"
    && typeof candidate.refresh_token === "string"
    && typeof candidate.token_type === "string"
    && typeof candidate.expires_in === "number"
    && Number.isFinite(candidate.expires_in)
    && candidate.expires_in > 0;
}

type RefreshResult =
  | { ok: true; session: AppSession; expiresIn: number; requestId: string }
  | { ok: false; response: Response };

export type BackendSessionResolution =
  | { status: "authenticated"; session: AppSession }
  | { status: "guest" }
  | { status: "invalid"; response: Response };

export async function refreshBackendSession(
  request: Request,
  storedSession?: RefreshSession,
): Promise<RefreshResult> {
  const requestId = requestID(request);
  const stored = storedSession || await getRefreshSession();
  if (!stored) {
    await clearAppSession();
    return { ok: false, response: apiProblem(401, "sign in is required", requestId) };
  }

  try {
    const upstream = await fetch(backendURL("/v1/auth/refresh"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Request-ID": requestId,
      },
      body: JSON.stringify({ refresh_token: stored.refreshToken }),
      cache: "no-store",
    });
    const payload = await upstream.json().catch(() => ({})) as Record<string, unknown>;
    const upstreamRequestId = upstream.headers.get("x-request-id") || requestId;
    if (!upstream.ok) {
      if (upstream.status === 400 || upstream.status === 401) await clearAppSession();
      return { ok: false, response: proxyJSON(payload, upstream.status, upstreamRequestId) };
    }
    if (!isBackendAuthSession(payload)) {
      return {
        ok: false,
        response: apiProblem(502, "the authentication service returned an unexpected response", upstreamRequestId),
      };
    }

    await setAppSession(
      payload.access_token,
      payload.refresh_token,
      stored.username,
      payload.expires_in,
    );
    return {
      ok: true,
      session: { accessToken: payload.access_token, username: stored.username },
      expiresIn: payload.expires_in,
      requestId: upstreamRequestId,
    };
  } catch {
    return {
      ok: false,
      response: apiProblem(502, "The authentication API could not be reached.", requestId),
    };
  }
}

export async function resolveBackendSession(request: Request): Promise<BackendSessionResolution> {
  const session = await getAppSession();
  if (session) return { status: "authenticated", session };

  const refreshSession = await getRefreshSession();
  if (!refreshSession) return { status: "guest" };
  const refreshed = await refreshBackendSession(request, refreshSession);
  return refreshed.ok
    ? { status: "authenticated", session: refreshed.session }
    : { status: "invalid", response: refreshed.response };
}

export async function forwardBackendAuth(
  request: Request,
  backendPath: "/v1/auth/login" | "/v1/auth/register",
) {
  const requestId = requestID(request);
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return apiProblem(400, "a valid JSON request is required", requestId);
  }
  const username = typeof body.username === "string" ? body.username.trim() : "";
  if (!username) return apiProblem(400, "username is required", requestId);

  try {
    const upstream = await fetch(backendURL(backendPath), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Request-ID": requestId,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const payload = await upstream.json().catch(() => ({})) as Record<string, unknown>;
    const upstreamRequestId = upstream.headers.get("x-request-id") || requestId;
    if (!upstream.ok) return proxyJSON(payload, upstream.status, upstreamRequestId);
    if (upstream.status === 202 && payload.status === "email_confirmation_required") {
      return proxyJSON(payload, 202, upstreamRequestId);
    }
    if (!isBackendAuthSession(payload)) {
      return apiProblem(502, "the authentication service returned an unexpected response", upstreamRequestId);
    }

    await setAppSession(
      payload.access_token,
      payload.refresh_token,
      username,
      payload.expires_in,
    );
    return proxyJSON({
      authenticated: true,
      username,
      expires_in: payload.expires_in,
    }, upstream.status, upstreamRequestId);
  } catch {
    return apiProblem(502, "The authentication API could not be reached.", requestId);
  }
}
