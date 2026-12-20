# Выкат, вход через Google и секреты

Адрес программы: <https://english-coach.cycle-push.workers.dev>. Worker `english-coach` и база D1 `english-coach` уже
созданы в аккаунте Cloudflare владельца, миграции применены.

Чтобы заработал вход, владелец делает три шага: создаёт OAuth-клиент Google, задаёт секреты, проверяет вход.

## 1. OAuth-клиент Google

1. <https://console.cloud.google.com/> → создать проект (например, «English Coach») или выбрать существующий.
2. **APIs & Services → OAuth consent screen** (Google Auth Platform):
   - тип пользователей — **External**;
   - название приложения — «English Coach», почта поддержки — ваша;
   - области (scopes) — только базовые: `openid`, `email`, `profile`;
   - статус публикации оставить **Testing**: для базовых областей проверка Google не нужна, войти может любой
     пользователь Google.
3. **Credentials → Create credentials → OAuth client ID**:
   - тип — **Web application**;
   - **Authorized JavaScript origins**:
     - `https://english-coach.cycle-push.workers.dev`
     - `http://localhost:5173`
   - **Authorized redirect URIs**:
     - `https://english-coach.cycle-push.workers.dev/api/auth/callback/google`
     - `http://localhost:5173/api/auth/callback/google`
4. Сохранить **Client ID** и **Client secret** — они понадобятся в шаге 2.

## 2. Секреты Cloudflare

Секреты вводит только владелец, они не попадают в репозиторий. В PowerShell из корня проекта:

```powershell
npx wrangler whoami                                   # найти Account ID аккаунта на основной почте
$env:CLOUDFLARE_ACCOUNT_ID = '<Account ID из whoami>'

node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # случайная строка для секрета
npx wrangler secret put BETTER_AUTH_SECRET            # вставить случайную строку
npx wrangler secret put GOOGLE_CLIENT_ID              # Client ID из шага 1
npx wrangler secret put GOOGLE_CLIENT_SECRET          # Client secret из шага 1
npx wrangler secret put ADMIN_EMAILS                  # ваш email Google; несколько — через запятую
```

Для локальной разработки те же значения — в `.dev.vars` (файл не коммитится), плюс `DEV_LOGIN=1` для автотестов.

## 3. Проверка

1. Открыть <https://english-coach.cycle-push.workers.dev> и войти через Google.
2. На главном экране — «Следующее занятие: сегодня»; внизу — «Администратор» (виден только адресам из
   `ADMIN_EMAILS`).
3. Пройти одну порцию.

## Повторный выкат вручную

```powershell
$env:CLOUDFLARE_ACCOUNT_ID = '<Account ID>'
npm test
npx wrangler d1 migrations apply english-coach --remote   # если появились новые миграции
npm run deploy
```

## Автовыкат из GitHub (Workers Builds)

Панель Cloudflare → **Workers & Pages → english-coach → Settings → Builds → Connect**:

- репозиторий GitHub `english` (нужно установить GitHub App «Cloudflare Workers & Pages» и дать доступ к репозиторию);
- ветка выката — `main`;
- команда сборки — `npm run build`;
- команда выката — `npx wrangler deploy`;
- ветки, кроме `main`, — превью-версии (`npx wrangler versions upload`).

Миграции D1 Workers Builds не применяет — новые миграции нужно применить командой выше до выката.

## Ручная проверка на устройствах

Сценарии 9–11 и 16 из [quickstart](../specs/001-daily-speaking-mvp/quickstart.md):

- **iPhone**: Safari → «Поделиться» → «На экран Домой»; открыть с экрана «Домой», войти через Google, пройти порцию;
  проверить озвучку, вырез и «домашнюю» полосу, авиарежим посреди порции.
- **Android**: Chrome → «Установить приложение», пройти порцию.
- **Windows**: Edge → «Установить приложение», клавиши 1–4 и пробел.
- В обеих темах (светлой и тёмной) текст читается, кнопки легко нажимать.
