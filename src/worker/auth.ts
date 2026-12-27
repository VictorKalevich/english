import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { adminEmails, type Bindings } from './env.ts';
import { devLoginPlugin } from './dev-login.ts';

export const REGISTRATION_CLOSED = 'registration_closed';

export async function isRegistrationOpen(db: D1Database): Promise<boolean> {
  const row = await db.prepare("SELECT value FROM app_setting WHERE key = 'registration_open'").first<{ value: string }>();
  return row?.value !== '0';
}

/** Хук создания пользователя: закрытая регистрация пропускает только администраторов (FR-001, FR-003). */
export async function assertCanRegister(env: Bindings, email: string): Promise<void> {
  if (adminEmails(env).has(email.toLowerCase())) return;
  if (await isRegistrationOpen(env.DB)) return;
  throw new APIError('FORBIDDEN', { code: REGISTRATION_CLOSED, message: 'Регистрация закрыта' });
}

export async function createLearner(db: D1Database, userId: string): Promise<void> {
  await db.prepare('INSERT OR IGNORE INTO learner (user_id, updated_at) VALUES (?, ?)').bind(userId, new Date().toISOString()).run();
}

export function createAuth(env: Bindings) {
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        prompt: 'select_account',
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 60,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: true, maxAge: 300 },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      // Проверка стоит 12 запросов к D1 на каждое обращение; миграции сверяет tests/worker/auth.test.ts
      database: { validateSchema: false },
    },
    telemetry: { enabled: false },
    plugins: env.DEV_LOGIN === '1' ? [devLoginPlugin] : [],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            await assertCanRegister(env, user.email);
          },
          after: async (user) => {
            await createLearner(env.DB, user.id);
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

const AUTH_BINDINGS = ['DB', 'BETTER_AUTH_URL', 'BETTER_AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ADMIN_EMAILS', 'DEV_LOGIN'] as const;

let shared: { env: Bindings; auth: Auth } | null = null;

/** Один экземпляр на изолят. После смены секрета Workers может оставить прежний изолят, поэтому привязки сверяются. */
export function getAuth(env: Bindings): Auth {
  const current = shared;
  if (current && AUTH_BINDINGS.every((key) => current.env[key] === env[key])) return current.auth;
  const auth = createAuth(env);
  shared = { env, auth };
  return auth;
}

/** Собирает экземпляр при запуске изолята: первая сборка не укладывается в 10 мс CPU на запрос. */
export async function warmUpAuth(env: Bindings): Promise<void> {
  try {
    await getAuth(env).api.getSession({ headers: new Headers() });
  } catch {
    // Без секретов запуск не должен падать: экземпляр соберёт первый запрос и сам сообщит об ошибке.
    shared = null;
  }
}
