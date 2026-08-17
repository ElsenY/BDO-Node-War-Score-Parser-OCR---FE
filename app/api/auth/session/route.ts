import { resolveBackendSession } from "@/lib/backend-auth";

export async function GET(request: Request) {
  const resolution = await resolveBackendSession(request);
  if (resolution.status === "invalid") return resolution.response;
  return Response.json(
    resolution.status === "authenticated"
      ? { authenticated: true, username: resolution.session.username }
      : { authenticated: false },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
