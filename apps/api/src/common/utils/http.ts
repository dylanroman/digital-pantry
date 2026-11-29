/** The parts of fetch's Response the API reads. */
export interface HttpResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}

/**
 * GET with Node's built-in fetch. The response is typed here, not by the
 * global `Response`: @types/node declares that one empty when it expects a
 * DOM lib to fill it in, which is how Vercel's build type-checks the API.
 */
export async function httpGet(
  url: string,
  init: { headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<HttpResponse> {
  // Unneeded locally, where Response is complete; needed on Vercel.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  return (await fetch(url, init)) as unknown as HttpResponse;
}
