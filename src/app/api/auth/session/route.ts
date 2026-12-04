import { firebaseAuth, requireIdentity } from '@/server/firebase-auth';
import { authErrorResponse, endSession, establishSession } from '@/server/firebase-auth-core';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const identity = await requireIdentity(request);
    return Response.json({ identity: { id: identity.id, email: identity.email }, trainer: identity.trainer, canRecordConsent: identity.canRecordConsent }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return authErrorResponse(error); }
}

export async function POST(request: Request) {
  try { return await establishSession(request, firebaseAuth); }
  catch (error) { return authErrorResponse(error); }
}

export async function DELETE(request: Request) {
  try { return await endSession(request, firebaseAuth); }
  catch (error) { return authErrorResponse(error); }
}
