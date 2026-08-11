# BDO Node War Score Reader Frontend

A Next.js frontend for the sibling Go screenshot parser. Players can upload a Black Desert Node War result screenshot anonymously or sign in with Supabase Auth before parsing. Anonymous results render as a scoreboard with CSV export; authenticated imports render the saved Node War summary.

## Configuration

Copy `.env.example` to `.env.local` and set:

- `NODEWAR_API_URL`: the Go service base URL
- `NEXT_PUBLIC_SUPABASE_URL`: your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: your public project key

Legacy projects can use `NEXT_PUBLIC_SUPABASE_ANON_KEY` instead.

Supabase email/password authentication must be enabled. `@supabase/ssr` stores the session in cookies and the Next.js request proxy refreshes expired tokens. `/api/parse` validates the cookie-backed identity and routes requests as follows:

- Anonymous uploads call `POST /v1/parse` without an authorization header.
- Authenticated uploads call `POST /v1/node-wars` with `Authorization: Bearer <access_token>`.

The browser and server clients live in `lib/supabase`. Email confirmation returns through `/auth/callback` so the PKCE code can be exchanged for a cookie-backed session.

Add these URLs to Supabase Auth's redirect allowlist:

- `http://localhost:3000/auth/callback`
- `https://your-production-domain/auth/callback`

## Development

Run the Go backend from `../BDO NW Score reader` on port `8081`, then:

```bash
npm install
npm run dev
```

The parser accepts PNG, JPEG, WebP, BMP, and TIFF files up to 15 MB with minimum dimensions of 960 × 540. Screenshots can be selected, dragged onto the upload panel, or pasted directly from the clipboard with `Ctrl+V`/`Cmd+V`.

## Parser response

Anonymous parse responses contain the complete OCR result. The score table uses the backend's `columns` list and object-based `rows`; `family_name` is placed first and the internal `y` coordinate is excluded from the table and CSV export. Legacy positional rows remain supported.

Authenticated `/v1/node-wars` uploads return a `202 Accepted` import job. The frontend polls the authenticated job-status endpoint until OCR and persistence complete, then requests `/v1/node-wars/:node_war_id` through its server-side proxy. The completed view displays the saved player scores and offers a CSV export. Queued, processing, completed, and failed job states are handled explicitly.

Signed-in users can open **Saved wars** from the account header. The frontend requests `GET /v1/node-wars` through the same authenticated proxy, shows the account's complete import history, and loads a selected record through the saved-score detail endpoint.

Backend errors use `{ "error": "..." }`. The frontend also shows the response's `X-Request-ID` so a failed request can be correlated with backend logs.
