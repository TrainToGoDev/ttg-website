import { firebaseAuth } from '@/server/firebase-auth';
import { authErrorResponse, enrollParent } from '@/server/firebase-auth-core';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  try { return await enrollParent(request, firebaseAuth); }
  catch (error) { return authErrorResponse(error); }
}
