import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import type { Bindings } from './env.ts';

export const DEV_LOGIN_PATH = '/dev-login';

export function isLocalUrl(url: string): boolean {
  const host = new URL(url).hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

export function devLoginEnabled(env: Bindings, url: string): boolean {
  return env.DEV_LOGIN === '1' && isLocalUrl(url);
}

/** Вход без Google для автотестов; подключается только при DEV_LOGIN=1 и отвечает только на localhost. */
export const devLoginPlugin = {
  id: 'dev-login',
  endpoints: {
    devLogin: createAuthEndpoint(
      DEV_LOGIN_PATH,
      { method: 'POST', body: z.object({ email: z.email(), name: z.string().min(1).max(100).optional() }) },
      async (ctx) => {
        if (!ctx.request || !isLocalUrl(ctx.request.url)) throw new APIError('NOT_FOUND');
        const email = ctx.body.email.toLowerCase();
        const found = await ctx.context.internalAdapter.findUserByEmail(email);
        const user = found?.user ?? (await ctx.context.internalAdapter.createUser({ email, name: ctx.body.name ?? 'Тестовый ученик', emailVerified: true }, { method: 'dev-login' }));
        const session = await ctx.context.internalAdapter.createSession(user.id);
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ ok: true, userId: user.id });
      },
    ),
  },
} satisfies BetterAuthPlugin;
