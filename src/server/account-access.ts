export function accountAccess(email: string, claims: Record<string, unknown> = {}, env: Record<string, string | undefined> = process.env) {
  if (claims.ttgAccountType === 'parent') return { trainer: false, canRecordConsent: false };
  const normalized = email.trim().toLowerCase();
  if (!normalized) return { trainer: false, canRecordConsent: false };
  const canRecordConsent = normalized === env.TTG_OWNER_EMAIL?.trim().toLowerCase();
  const listed = (env.TTG_TRAINER_EMAILS ?? '').split(',').some((value) => value.trim().toLowerCase() === normalized);
  return { trainer: canRecordConsent || listed || claims.ttgTrainer === true, canRecordConsent };
}
