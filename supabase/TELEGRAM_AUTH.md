# Telegram authentication (Supabase Edge Function)

This implements a server-validated Telegram Mini App login bridge. It is not deployed automatically by GitHub.

## 1. Apply the SQL migration

In Supabase Dashboard → SQL Editor → New query, run the contents of:
`supabase/migrations/202612120001_telegram_accounts.sql`

The mapping table has RLS enabled and no client policies. Only the Edge Function's service-role client can read or write it.

## 2. Configure Supabase secrets

In Supabase Dashboard → Edge Functions → Secrets, add:

- `TELEGRAM_BOT_TOKEN`: the token from @BotFather (keep it secret; never put it in the frontend or GitHub).
- `SUPABASE_URL`: project URL.
- `SUPABASE_ANON_KEY`: publishable/anon key.
- `SUPABASE_SERVICE_ROLE_KEY`: service-role secret, only in Supabase Edge Function secrets.

Supabase normally supplies the three SUPABASE_* values to Edge Functions. Confirm they exist; do not expose the service-role key.

## 3. Deploy

Deploy function `telegram-auth` from this repository using Supabase CLI or the dashboard's supported deployment workflow.

## 4. Request contract

POST `/functions/v1/telegram-auth` with JSON:
```json
{ "initData": "<exact value of Telegram.WebApp.initData>" }
```

Headers: `Content-Type: application/json` and `apikey: <publishable key>`.

On success it returns `access_token`, `refresh_token`, `expires_at`, and a minimal user profile. The frontend must pass the exact raw `Telegram.WebApp.initData`; do not use `initDataUnsafe` as proof of identity.

The function rejects initData older than 10 minutes. Reopen the Mini App if it expires.

## Security notes

- Never commit bot token or service-role key.
- Telegram signature and auth_date are checked server-side.
- The database mapping table is inaccessible to anon/authenticated clients.
- This is the backend foundation only. The Mini App UI/session persistence still needs to be connected and tested after deploying the function.
