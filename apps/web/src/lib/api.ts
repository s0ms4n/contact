export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public body: unknown,
  ) {
    super(code);
  }
}

/** Small fetch wrapper: JSON in and out, same-origin cookies, errors carry the server's `error` code. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: init.body === undefined ? undefined : { 'content-type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: 'same-origin',
  });
  const body = await res.json().catch(() => null);
  if (!res.ok)
    throw new ApiError(res.status, (body as { error?: string } | null)?.error ?? `http-${res.status}`, body);
  return body as T;
}
