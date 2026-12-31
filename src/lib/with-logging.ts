import type { NextRequest } from "next/server";

export function withLogging<Rest extends unknown[]>(
  handler: (request: NextRequest, ...rest: Rest) => Promise<Response>,
) {
  return async (request: NextRequest, ...rest: Rest): Promise<Response> => {
    const start = Date.now();
    let status = 500;
    try {
      const response = await handler(request, ...rest);
      status = response.status;
      return response;
    } finally {
      // lint allows only warn and error.
      const log = status >= 500 ? console.error : console.warn;
      // Path only: query strings, headers and bodies can carry secrets.
      log("route", {
        method: request.method,
        path: new URL(request.url).pathname,
        status,
        durationMs: Date.now() - start,
        requestId: request.headers.get("x-request-id") ?? crypto.randomUUID(),
      });
    }
  };
}
