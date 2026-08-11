import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getParserPath } from "@/lib/parser-endpoint";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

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

export async function POST(request: Request) {
  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return problem(400, "multipart form field \"image\" is required", requestId);
  }

  const image = incoming.get("image");
  if (!(image instanceof File)) {
    return problem(400, "multipart form field \"image\" is required", requestId);
  }
  if (image.size > MAX_UPLOAD_BYTES) {
    return problem(413, "image exceeds the 15 MB upload limit", requestId);
  }

  const outbound = new FormData();
  outbound.append("image", image, image.name);

  const headers = new Headers();
  let authenticated = false;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    if (!claimsError && claimsData?.claims) {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers.set("Authorization", `Bearer ${session.access_token}`);
        authenticated = true;
      }
    }
  }
  headers.set("X-Request-ID", requestId);

  const apiBase = (process.env.NODEWAR_API_URL || "http://127.0.0.1:8081").replace(/\/$/, "");
  const parserPath = getParserPath(authenticated);
  try {
    const upstream = await fetch(`${apiBase}${parserPath}`, { method: "POST", headers, body: outbound });
    const responseHeaders = new Headers({ "Cache-Control": "private, no-store" });
    for (const name of ["content-type", "content-disposition", "x-request-id"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    if (!responseHeaders.has("X-Request-ID")) responseHeaders.set("X-Request-ID", requestId);
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return problem(502, "The Node War parser could not be reached. Check the backend URL and service status.", requestId);
  }
}
