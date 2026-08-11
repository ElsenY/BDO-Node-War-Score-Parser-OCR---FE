import { proxyNodeWarGet } from "@/lib/node-war-api";

export async function GET(request: Request) {
  return proxyNodeWarGet(request);
}
