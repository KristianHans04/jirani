import type { ZodType } from "zod";

export const API_HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export function json(
  body: unknown,
  status = 200,
  headers?: Record<string, string>,
) {
  return Response.json(body, {
    status,
    headers: { ...API_HEADERS, ...headers },
  });
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly headers?: Record<string, string>,
  ) {
    super(code);
  }
}

export function checkOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  const ownUrl = new URL(request.url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(ownUrl.hostname);
  if (ownUrl.protocol !== "https:" && !local) {
    throw new HttpError(403, "https_required");
  }
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (
    (request.method === "POST" && origin !== ownUrl.origin) ||
    (origin !== null && origin !== ownUrl.origin) ||
    fetchSite === "cross-site"
  ) {
    throw new HttpError(403, "origin_rejected");
  }
}

export async function readJson<T>(
  request: Request,
  schema: ZodType<T>,
): Promise<T> {
  const maxBytes = 4096;
  const contentType = request.headers
    .get("Content-Type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json")
    throw new HttpError(415, "json_required");
  if (Number(request.headers.get("Content-Length")) > maxBytes) {
    throw new HttpError(413, "request_too_large");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "invalid_request");

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let bytes = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.length;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new HttpError(413, "request_too_large");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    const parsed = schema.safeParse(JSON.parse(text));
    if (parsed.success) return parsed.data;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    void reader.cancel().catch(() => undefined);
  }
  throw new HttpError(400, "invalid_request");
}
