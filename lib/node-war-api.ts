import { backendURL, requestID } from "@/lib/backend-api";
import { resolveBackendSession } from "@/lib/backend-auth";

function problem(status: number, error: string, requestId: string) {
  return Response.json(
    { error },
    {
      status,
      headers: {
        "Cache-Control": "private, no-store",
        "X-Request-ID": requestId,
      },
    },
  );
}

export async function proxyNodeWarGet(request: Request, resourcePath = "") {
  const requestId = requestID(request);
  const resolution = await resolveBackendSession(request);
  if (resolution.status === "invalid") return resolution.response;
  if (resolution.status === "guest") {
    return problem(401, "sign in is required to read saved Node Wars", requestId);
  }
  const { session } = resolution;

  const suffix = resourcePath ? `/${resourcePath}` : "";
  const incomingURL = new URL(request.url);
  const query = new URLSearchParams();
  if (resourcePath === "jobs" && incomingURL.searchParams.has("limit")) {
    const limit = Number(incomingURL.searchParams.get("limit"));
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return problem(400, "limit must be an integer between 1 and 100", requestId);
    }
    query.set("limit", String(limit));
  }
  const queryString = query.size ? `?${query}` : "";
  try {
    const upstream = await fetch(backendURL(`/v1/node-wars${suffix}${queryString}`), {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        "X-Request-ID": requestId,
      },
      cache: "no-store",
    });
    const responseHeaders = new Headers({ "Cache-Control": "private, no-store" });
    responseHeaders.set("Content-Type", upstream.headers.get("content-type") || "application/json");
    responseHeaders.set("X-Request-ID", upstream.headers.get("x-request-id") || requestId);
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return problem(502, "The Node War API could not be reached.", requestId);
  }
}
