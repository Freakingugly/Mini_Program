# Supabase Edge Functions

## submit-test-attempt

Submits a guest or signed-in student's attempt. The function reads the private answer key on the server, computes the score itself, and inserts the result using the server-only service role.

### Request

POST `/functions/v1/submit-test-attempt`

Headers:
- `Content-Type: application/json`
- `apikey: <SUPABASE_ANON_KEY>`
- For signed-in students only: `Authorization: Bearer <USER_ACCESS_TOKEN>`

Guest JSON:
```json
{
  "share_token": "the-test-share-token",
  "guest_name": "Student",
  "guest_group": "Group A",
  "elapsed_seconds": 420,
  "answers": [
    { "question_index": 0, "selected_index": 2 },
    { "question_index": 1, "selected_index": null }
  ]
}
```

Signed-in JSON uses the same structure but omits `guest_name` and `guest_group`.

### Question data contract

Each element in `custom_tests.questions` must contain:
- `prompt`: question text
- `options`: array of answer strings
- `correct_index`: zero-based index of the correct option

Only `prompt` and `options` are returned by the public `get_published_test` RPC. The answer key stays server-side.

### Deploy

From the repository root with the Supabase CLI:
```sh
supabase functions deploy submit-test-attempt --no-verify-jwt
```

Set project secrets through the Supabase dashboard or CLI. The platform provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to deployed Edge Functions. Never put the service role key in browser code.

### Important before production

- Add per-IP/device rate limiting and abuse monitoring for guest submissions.
- Add idempotency protection to prevent accidental duplicate submissions.
- Validate that the frontend question ordering matches the stored question order.
- Add automated tests for malformed payloads, unauthorized users, disabled guest/account modes, and scoring.
- This function is not deployed by adding it to GitHub; it must separately be deployed to the Supabase project.


`submit-test-attempt` must be deployed with JWT gateway verification disabled because it accepts guest submissions. The function validates a supplied user token itself for signed-in attempts; guest attempts intentionally omit the Authorization header.
