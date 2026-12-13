# Telegram contact webhook setup

This is a one-time setup for the preassigned-role flow. Do not configure the webhook until you have checked whether the bot already uses one: Telegram supports one webhook per bot, and `setWebhook` replaces the previous URL.

## 1. Check the bot's current webhook

Run `getWebhookInfo` using the existing bot token in a private terminal. Do not paste the token into chat, GitHub files, or the browser console.

```bash
curl "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getWebhookInfo"
```

If the returned `url` is non-empty and points to another service, stop here. That service must be integrated or migrated first; replacing it may break the bot's existing features.

## 2. Create a webhook secret

Generate a random secret locally:

```bash
openssl rand -hex 32
```

Store the exact same value as a Supabase Edge Function secret:

```bash
supabase secrets set TELEGRAM_CONTACT_WEBHOOK_SECRET="<GENERATED_SECRET>" --project-ref ispgwamqnlkqlnjpxtuo
```

Never commit this value to the repository.

## 3. Configure Telegram after confirming the old webhook can be replaced

The new endpoint is:

`https://ispgwamqnlkqlnjpxtuo.supabase.co/functions/v1/telegram-contact-webhook`

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  --data-urlencode "url=https://ispgwamqnlkqlnjpxtuo.supabase.co/functions/v1/telegram-contact-webhook" \
  --data-urlencode "secret_token=<GENERATED_SECRET>" \
  --data-urlencode 'allowed_updates=["message"]'
```

Use the same secret generated in step 2. Telegram sends it in the `X-Telegram-Bot-Api-Secret-Token` header.

## 4. Verify

Check `getWebhookInfo` again and confirm the URL is the Supabase endpoint. Then open the Mini App in Telegram, go to **Мій профіль → Підтвердження номера телефону**, and approve the native Telegram contact prompt.

The backend accepts a contact only when Telegram includes the sender's own Telegram user ID in that contact. A contact shared for another person is ignored. A verified phone confirmation expires for role-claim purposes after 10 minutes; if the role is not applied in that period, the user can share the contact again.

## Important

- The Supabase migration must be applied and the `telegram-contact-webhook` Edge Function deployed before configuring Telegram.
- Do not send the bot token or generated secret to anyone.
- If the existing bot webhook is already used by another bot backend, do not replace it. Merge this contact-processing logic into that existing webhook instead.
