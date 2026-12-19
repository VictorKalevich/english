// Только для генерации migrations/0001_auth.sql командой
//   npx auth@1.7.31 generate --config scripts/auth-schema.config.ts --output migrations/0001_auth.sql -y
// В рантайме не используется: настоящая конфигурация — src/worker/auth.ts. Поля, влияющие на схему, должны совпадать.
import { betterAuth } from 'better-auth';
import { DatabaseSync } from 'node:sqlite';

export const auth = betterAuth({
  database: new DatabaseSync(':memory:'),
  socialProviders: {
    google: { clientId: 'schema-only', clientSecret: 'schema-only' },
  },
});
