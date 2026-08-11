import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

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
  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  if (!isSupabaseConfigured()) {
    return problem(401, "sign in is required to read saved Node Wars", requestId);
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || !claimsData?.claims) {
    return problem(401, "the access token is invalid or expired", requestId);
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    return problem(401, "the access token is invalid or expired", requestId);
  }

  const apiBase = (process.env.NODEWAR_API_URL || "http://127.0.0.1:8081").replace(/\/$/, "");
  const suffix = resourcePath ? `/${resourcePath}` : "";
  try {
    const upstream = await fetch(`${apiBase}/v1/node-wars${suffix}`, {
      headers: {
        Authorization: `Bearer ${session.access_token}`,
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
