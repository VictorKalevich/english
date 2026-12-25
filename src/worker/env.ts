export interface Secrets {
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  ADMIN_EMAILS?: string;
  DEV_LOGIN?: string;
}

export type Bindings = Env & Secrets;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  image?: string | null;
}

export interface AppEnv {
  Bindings: Bindings;
  Variables: {
    user: SessionUser;
    isAdmin: boolean;
  };
}

export function adminEmails(env: Bindings): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}
