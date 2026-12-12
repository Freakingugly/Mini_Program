# Telegram Mini App authentication

This implementation verifies Telegram WebApp `initData` on a Supabase Edge Function. The bot token is server-only.

## 1. Database migration
Run `supabase/migrations/202612120001_telegram_identities.sql` in Supabase SQL Editor.

## 2. Edge Function secret
In Supabase Dashboard → Edge Functions → Secrets, add:
- `TELEGRAM_BOT_TOKEN`: token from @BotFather.

Never add this token to `index.html`, GitHub, or a chat message. Supabase provides the other `SUPABASE_*` environment variables to Edge Functions.

## 3. Deploy
Deploy the function named `telegram-auth` from this repository using Supabase CLI or the Supabase dashboard's function deployment flow.

## Request
POST `/functions/v1/telegram-auth` with JSON:
```json
{ "initData": "<Telegram.WebApp.initData>" }
```
The function validates Telegram's HMAC signature and auth_date, creates/maps a Supabase Auth user, and returns a Supabase session. The frontend must persist that session and refresh it using supabase-js.

## Security notes
- Do not use `initDataUnsafe` as proof of identity; send the raw `Telegram.WebApp.initData`.
- The bot token is never returned to the browser.
- The mapping table is inaccessible to anon/authenticated clients; only the Edge Function's service role can read or write it.
- The function currently accepts initData up to 5 minutes old. Telegram initData should be submitted immediately after Mini App launch.
- Add rate limiting and monitoring before public production use.
