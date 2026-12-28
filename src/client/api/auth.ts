import { createAuthClient } from 'better-auth/client';

export const authClient = createAuthClient({ basePath: '/api/auth' });

export async function signInWithGoogle(): Promise<void> {
  const { error } = await authClient.signIn.social({ provider: 'google', callbackURL: '/', errorCallbackURL: '/login' });
  if (error) throw new Error(error.message ?? `sign-in: ${error.status}`);
}

export async function signOut(): Promise<void> {
  const { error } = await authClient.signOut();
  if (error) throw new Error(error.message ?? `sign-out: ${error.status}`);
}
