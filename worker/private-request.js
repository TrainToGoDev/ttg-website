export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export function json(data, status = 200) {
  return Response.json(data, { status, headers: privateHeaders });
}

export function authenticatedUser(request) {
  const id = request.headers.get('oai-authenticated-user-id')?.trim();
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  if (!id || !email) throw new RequestError(401, 'Sign in with ChatGPT to continue.');
  return { id, email };
}
