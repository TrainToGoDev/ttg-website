export type SavedPlayer = {
  id: string;
  displayName: string;
  age: number | null;
  mediaConsent: boolean;
  photoUrl: string | null;
  parentEmail?: string | null;
  demoProfileId?: string;
};

export const rosterApi = '/api/trainer/players';

export class RosterError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function requestRoster<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, cache: 'no-store' });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new RosterError(response.status, result?.error?.message ?? 'The roster could not be reached. Try again.');
  return result as T;
}
