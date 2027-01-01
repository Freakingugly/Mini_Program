# Supabase Edge Functions

All functions use server-side environment variables. Never put `SUPABASE_SERVICE_ROLE_KEY` or Telegram bot secrets in browser code.

## Custom teacher tests

### start-test-attempt

Creates a server-issued session for a published teacher test.

POST `/functions/v1/start-test-attempt`

Guest request:
```json
{
  "share_token": "the-test-share-token",
  "guest_name": "Student",
  "guest_group": "Group A"
}
```

Signed-in request uses the same body with optional guest fields omitted and an Authorization Bearer user access token.

The function validates the test's publication/moderation state, the allowed audience, and active account status. It returns a random `session.id` and server-generated `started_at`. Sessions expire after 25 hours so a test with the maximum 24-hour limit still has time to submit within the server grace period. Browser roles have no direct access to `test_attempt_sessions`.

Deploy:
```sh
supabase functions deploy start-test-attempt --no-verify-jwt
```

### submit-test-attempt

Grades and saves a teacher-test attempt using the private answer key on the server.

POST `/functions/v1/submit-test-attempt`

Request:
```json
{
  "share_token": "the-test-share-token",
  "submission_id": "client-generated-uuid",
  "attempt_session_id": "server-issued-session-uuid",
  "answers": [
    { "question_index": 0, "selected_index": 2 },
    { "question_index": 1, "selected_index": null }
  ]
}
```

Do not send `elapsed_seconds`, `guest_name` or `guest_group` when submitting. The server reads participant identity and start time from the session, computes elapsed time itself, enforces the test time limit, and allows only one saved attempt per session. A retry returns the original result.

Deploy:
```sh
supabase functions deploy submit-test-attempt --no-verify-jwt
```

### Question data contract

Each element in `custom_tests.questions` contains:
- `prompt`: question text
- `options`: array of answer strings
- `correct_index`: zero-based index of the correct option

The public `get_published_test` RPC returns only `prompt` and `options`; answer keys remain server-side.

## Other functions

- `telegram-auth` — validates Telegram WebApp init data and creates the application session.
- `telegram-contact-webhook` — validates Telegram contact verification using its secret webhook header.
- `teacher-role` — teacher-role requests and administration.
- `teacher-tests` — teacher test and question-bank management; the bank is accessed with server-side service role.
- `verified-standard-quiz` — server-side grading for the standard question bank.
- `moderation-admin` — protected user administration and content moderation.
- `account-data-reset` — clears the current user's personal learning statistics and progress; JWT gateway verification is enabled.

## Deployment and testing

The GitHub Actions workflow **Deploy All Supabase Edge Functions** deploys the full set of functions. After deployment, confirm all nine functions are ACTIVE and their `verify_jwt` settings match `supabase/config.toml`.

The **Validate Mini Program** workflow runs browser-script smoke checks, security regression checks, and Deno type-checking for all Edge Functions.

Before release, test guest and signed-in flows, timed and untimed tests, expiry, duplicate submissions, unauthorized access, and disabled audience modes using a disposable test account.
