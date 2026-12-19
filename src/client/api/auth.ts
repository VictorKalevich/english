import { createAuthClient } from 'better-auth/client';

export const authClient = createAuthClient({ basePath: '/api/auth' });

export async function signInWithGoogle(): Promise<void> {
  await authClient.signIn.social({ provider: 'google', callbackURL: '/', errorCallbackURL: '/login' });
}

export async function signOut(): Promise<void> {
  await authClient.signOut();
}
