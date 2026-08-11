import { proxyNodeWarGet } from "@/lib/node-war-api";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { path } = await context.params;
  const validPath = path.length === 1 || (path.length === 2 && path[0] === "jobs");
  if (!validPath || path.some((segment) => !segment)) {
    return Response.json(
      { error: "resource not found" },
      { status: 404, headers: { "X-Request-ID": request.headers.get("x-request-id") || crypto.randomUUID() } },
    );
  }
  return proxyNodeWarGet(request, path.map(encodeURIComponent).join("/"));
}
