function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

const statuses = new Set(['PERMISSION_DENIED', 'UNAUTHENTICATED', 'INVALID_ARGUMENT', 'NOT_FOUND', 'FAILED_PRECONDITION', 'RESOURCE_EXHAUSTED', 'INTERNAL', 'UNAVAILABLE']);
const reasons = new Set(['SERVICE_DISABLED', 'SERVICE_NOT_VISIBLE', 'IAM_PERMISSION_DENIED', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'USER_PROJECT_DENIED', 'CONSUMER_INVALID', 'BILLING_DISABLED', 'PROJECT_DELETED', 'CREDENTIALS_MISSING', 'SECURITY_POLICY_VIOLATED', 'PROJECT_NOT_FOUND', 'CONFIGURATION_NOT_FOUND', 'INVALID_PROJECT_ID', 'OPERATION_NOT_ALLOWED', 'accessNotConfigured', 'forbidden', 'insufficientPermissions', 'billingNotActive']);

// Firebase Admin 14 exposes the upstream response on httpResponse. Report
// only fixed codes: never its headers, message, raw body, user data or cause.
export function firebaseHttpDiagnostic(error: unknown) {
  const response = record(record(error).httpResponse);
  const status = response.status;
  if (typeof status !== 'number' || !Number.isInteger(status) || status < 100 || status > 599) return {};
  const provider = record(record(response.data).error);
  const detailList = Array.isArray(provider.details) ? provider.details.slice(0, 10).map(record) : [];
  const legacyList = Array.isArray(provider.errors) ? provider.errors.slice(0, 10).map(record) : [];
  const knownReasons = [...new Set([...detailList, ...legacyList].map((item) => item.reason).filter((value): value is string => typeof value === 'string' && reasons.has(value)))];
  const legacyCode = typeof provider.message === 'string' ? provider.message.split(':', 1)[0].trim() : '';
  if (reasons.has(legacyCode) && !knownReasons.includes(legacyCode)) knownReasons.push(legacyCode);
  const metadata = detailList.map((item) => record(item.metadata));
  const consumer = metadata.map((item) => item.consumer).find((value) => typeof value === 'string');
  return { backend: {
    httpStatus: status,
    status: typeof provider.status === 'string' && statuses.has(provider.status) ? provider.status : 'unknown',
    reasons: knownReasons,
    ...(metadata.some((item) => item.service === 'identitytoolkit.googleapis.com') ? { service: 'identitytoolkit.googleapis.com' } : {}),
    ...(consumer !== undefined ? { consumerProject: consumer === 'projects/1077518566095' ? 'identity-service-project'
      : consumer === 'projects/685783694545' ? 'firebase-project' : 'other' } : {}),
  } };
}
