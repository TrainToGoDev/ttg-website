export async function clearServerSession(request: typeof fetch = fetch): Promise<void> {
  const response = await request('/api/auth/session', { method: 'DELETE', cache: 'no-store' });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error?.message ?? 'Sign-out could not be completed. Try again.');
}


export async function exchangeServerSession(
  idToken: string,
  reauthenticate: () => Promise<void>,
  request: typeof fetch = fetch,
): Promise<void> {
  const response = await request('/api/auth/session/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }), cache: 'no-store',
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) await reauthenticate();
    throw new Error(result?.error?.message ?? 'Your account session could not be saved. Try again.');
  }
}
