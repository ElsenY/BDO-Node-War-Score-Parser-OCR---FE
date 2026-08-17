import { forwardBackendAuth } from "@/lib/backend-auth";

export async function POST(request: Request) {
  return forwardBackendAuth(request, "/v1/auth/register");
}
