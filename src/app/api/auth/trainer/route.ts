import { firebaseAuth } from '@/server/firebase-auth';
import { authErrorResponse, enrollTrainer } from '@/server/firebase-auth-core';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  try { return await enrollTrainer(request, firebaseAuth); }
  catch (error) { return authErrorResponse(error); }
}
