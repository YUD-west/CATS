// Shared fetch wrapper. Rules taken from the supplied backend contract:
// same-origin, credentials:'include', X-Requested-With on every request,
// JSON Content-Type on every mutating request (even bodyless POSTs), error envelope parsing.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `Request failed (${status})`);
    this.status = status;
    this.code = body?.error?.code || 'UNKNOWN';
    this.details = body?.error?.details || [];
  }
}

export async function api(path, { method = 'GET', body, query, redirectOn401 = true } = {}) {
  const url = new URL('/api' + path, location.origin);
  for (const [k, v] of Object.entries(query || {})) if (v !== '' && v != null) url.searchParams.set(k, v);
  const headers = { 'X-Requested-With': 'fetch' };
  const mutating = method !== 'GET';
  if (mutating) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(url, { method, credentials: 'include', headers, body: mutating ? JSON.stringify(body ?? {}) : undefined });
  } catch {
    throw new ApiError(0, { error: { code: 'NETWORK', message: 'Cannot reach the CATS server.' } });
  }
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON body */ }
  if (!res.ok) {
    if (
      redirectOn401 &&
      res.status === 401 &&
      !path.startsWith('/auth/login') &&
      !location.pathname.endsWith('/login.html')
    ) {
      location.href = 'login.html';
    }
    throw new ApiError(res.status, data);
  }
  return data;
}

/**
 * Fetch all classroom pages sequentially so lookup dropdowns include every room (>100 safe).
 */
export async function fetchAllClassrooms(query = {}, basePath = '/classrooms') {
  const all = [];
  let page = 1;
  for (;;) {
    const data = await api(basePath, { query: { ...query, limit: 100, page } });
    all.push(...data.items);
    if (page >= (data.pagination?.totalPages || 1)) break;
    page++;
  }
  return all;
}

export const errText = (e) =>
  e instanceof ApiError && e.details.length ? `${e.message} ${e.details.map((d) => `${d.field}: ${d.message}`).join('; ')}` : e.message;
