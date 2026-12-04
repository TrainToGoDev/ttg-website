export async function clearServerSession(request: typeof fetch = fetch): Promise<void> {
  const response = await request('/api/auth/session', { method: 'DELETE', cache: 'no-store' });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error?.message ?? 'Sign-out could not be completed. Try again.');
}
