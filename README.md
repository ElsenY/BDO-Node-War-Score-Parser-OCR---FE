# BDO Node War Score Reader Frontend

A Next.js frontend for the sibling Go screenshot parser. Players can upload a Black Desert Node War result screenshot anonymously or sign in with Supabase Auth before parsing. The app displays a compact result preview and downloads the backend's CSV output.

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

The parser accepts PNG, JPEG, and WebP files up to 15 MB with minimum dimensions of 960 × 540.

## Parser response

The score table is built from the backend's positional `columns` and `rows` arrays. Known column keys receive readable labels, unknown keys remain visible with their underscore-separated names converted to words, and the internal `y` row coordinate is excluded from the table and CSV export.
