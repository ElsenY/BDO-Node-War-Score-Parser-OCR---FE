import { proxyJSON } from "@/lib/backend-api";
import { refreshBackendSession } from "@/lib/backend-auth";

export async function POST(request: Request) {
  const refreshed = await refreshBackendSession(request);
  if (!refreshed.ok) return refreshed.response;

  return proxyJSON({
    authenticated: true,
    username: refreshed.session.username,
    expires_in: refreshed.expiresIn,
  }, 200, refreshed.requestId);
}
