export function safeReturnPath(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\r\n]/.test(value)) return '/family/';
  const url = new URL(value, 'https://ttg.invalid');
  if (url.origin !== 'https://ttg.invalid') return '/family/';
  return url.pathname === '/trainer/' || url.pathname === '/trainer' || url.pathname === '/family/' || url.pathname === '/family' || /^\/family\/players\/[a-f0-9-]{36}\/$/.test(url.pathname)
    ? `${url.pathname}${url.search}${url.hash}` : '/family/';
}

export function selectedPortalPath(value: string | null, accountType: string): string {
  const root = accountType === 'trainer' ? '/trainer/' : '/family/';
  const path = safeReturnPath(value);
  const pathname = new URL(path, 'https://ttg.invalid').pathname;
  return pathname === root.slice(0, -1) || pathname.startsWith(root) ? path : root;
}
