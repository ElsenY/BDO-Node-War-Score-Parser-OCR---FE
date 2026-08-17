import { clearAppSession } from "@/lib/auth-session";

export async function POST() {
  await clearAppSession();
  return Response.json({ authenticated: false }, { headers: { "Cache-Control": "private, no-store" } });
}
