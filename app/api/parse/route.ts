import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getParserPath } from "@/lib/parser-endpoint";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function problem(status: number, title: string, detail: string) {
  return Response.json(
    { type: "about:blank", title, status, detail },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return problem(400, "Invalid upload", "The request must be multipart form data.");
  }

  const image = incoming.get("image");
  if (!(image instanceof File)) {
    return problem(400, "Image is required", "Choose a scoreboard screenshot to continue.");
  }
  if (image.size > MAX_UPLOAD_BYTES) {
    return problem(413, "Image too large", "The uploaded image exceeds the 15 MB limit.");
  }

  const outbound = new FormData();
  outbound.append("image", image, image.name);
  outbound.append("output", String(incoming.get("output") || "both"));
  const layoutHint = incoming.get("layout_hint");
  if (layoutHint) outbound.append("layout_hint", String(layoutHint));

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
  const requestId = request.headers.get("x-request-id");
  if (requestId) headers.set("X-Request-ID", requestId);

  const apiBase = (process.env.NODEWAR_API_URL || "http://127.0.0.1:8081").replace(/\/$/, "");
  const parserPath = getParserPath(authenticated);
  try {
    const upstream = await fetch(`${apiBase}${parserPath}`, { method: "POST", headers, body: outbound });
    const responseHeaders = new Headers({ "Cache-Control": "private, no-store" });
    for (const name of ["content-type", "content-disposition", "x-request-id"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return problem(502, "Parser unavailable", "The Node War parser could not be reached. Check the backend URL and service status.");
  }
}
