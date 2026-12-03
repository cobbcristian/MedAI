export function callbackParams(url: string): { code?: string; state?: string } | null {
  if (!url.includes('records/callback')) return null;
  const query = url.split('?')[1] || '';
  const params: Record<string, string> = {};
  for (const part of query.split('&')) {
    if (!part) continue;
    const [key, value = ''] = part.split('=');
    try {
      params[decodeURIComponent(key)] = decodeURIComponent(value);
    } catch {
      params[key] = value;
    }
  }
  return params;
}

const claimed = new Set<string>();

/** Return the code once. A second delivery of the same callback is ignored. */
export function claimCallback(url: string): { code: string; state: string } | null {
  const params = callbackParams(url);
  if (!params?.code || !params.state) return null;
  const key = `${params.state}\n${params.code}`;
  if (claimed.has(key)) return null;
  claimed.add(key);
  return { code: params.code, state: params.state };
}

export function resetClaimedCallbacks(): void {
  claimed.clear();
}
