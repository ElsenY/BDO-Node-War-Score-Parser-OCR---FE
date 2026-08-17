import { backendURL, requestID } from "@/lib/backend-api";
import { resolveBackendSession } from "@/lib/backend-auth";
import { getParserPath } from "@/lib/parser-endpoint";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_BATCH_IMAGES = 10;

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
  const requestId = requestID(request);
  const resolution = await resolveBackendSession(request);
  if (resolution.status === "invalid") return resolution.response;
  const session = resolution.status === "authenticated" ? resolution.session : null;
  const authenticated = !!session;

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return problem(400, "multipart form field \"image\" is required", requestId);
  }

  const singularImage = incoming.get("image");
  const batchImages = incoming.getAll("images").filter((value): value is File => value instanceof File);
  const images = authenticated
    ? (batchImages.length ? batchImages : singularImage instanceof File ? [singularImage] : [])
    : (singularImage instanceof File ? [singularImage] : []);
  if (!images.length) {
    return problem(400, authenticated ? "multipart form field \"images\" is required" : "multipart form field \"image\" is required", requestId);
  }
  if (!authenticated && batchImages.length) {
    return problem(400, "sign in is required to upload multiple images", requestId);
  }
  if (images.length > MAX_BATCH_IMAGES) {
    return problem(400, `no more than ${MAX_BATCH_IMAGES} images may be uploaded at once`, requestId);
  }
  if (images.some((image) => image.size > MAX_UPLOAD_BYTES) || images.reduce((total, image) => total + image.size, 0) > MAX_UPLOAD_BYTES) {
    return problem(413, "image upload exceeds the 15 MB limit", requestId);
  }

  const outbound = new FormData();
  if (authenticated && images.length > 1) {
    images.forEach((image) => outbound.append("images", image, image.name));
  } else {
    outbound.append("image", images[0], images[0].name);
  }

  const headers = new Headers();
  if (session) headers.set("Authorization", `Bearer ${session.accessToken}`);
  headers.set("X-Request-ID", requestId);

  const parserPath = getParserPath(authenticated);
  try {
    const upstream = await fetch(backendURL(parserPath), { method: "POST", headers, body: outbound });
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
