# CookingMaster

Recipes and shared shopping lists for iPhone and Android, built for Bulgaria:
save a recipe from anywhere, add its ingredients to a shared list, and send the
list to your eBag cart in one tap. Cook hands-free with voice commands.

**Stack:** Expo SDK 58 (React Native + TypeScript, Expo Router) · Supabase
(Postgres with row-level security, Auth, Storage, Realtime, Edge Functions) ·
Claude for AI recipe import · eBag MCP server for the cart.

## What's in v1

| Area | Where |
| --- | --- |
| Sign in with Apple, Google or an email code | `src/app/sign-in.tsx`, `src/data/auth.tsx` |
| Recipes: list, detail with servings scaling, notes, photos | `src/app/(tabs)/index.tsx`, `src/app/recipe/[id]/` |
| Create / edit (ingredients and steps as one-per-line text) | `src/components/RecipeEditor.tsx` |
| AI import from photo, camera, link (web, Instagram, TikTok) or pasted text | `src/app/import.tsx`, `supabase/functions/import-recipe` |
| Shopping lists: aisle grouping, merge duplicates, live sync, offline cache | `src/app/list/[id]/`, `src/data/lists.ts`, `src/lib/ingredients.ts` |
| Sharing lists and single recipes by invite link (editor / viewer) | `src/app/share.tsx`, `src/app/invite/[token].tsx` |
| Send to eBag: match products, remember choices, fill the cart | `src/app/list/[id]/ebag.tsx`, `supabase/functions/ebag-*` |
| Hands-free cooking: reads steps aloud, "next", "repeat", "timer 10 minutes", "how much flour?" | `src/app/recipe/[id]/cook.tsx`, `src/lib/voice-commands.ts` |
| Bulgarian and English | `src/i18n/` |
| Account deletion (App Store rule) | Settings, `delete_account()` in the migration |

## Run it

1. `npm install`
2. Create a Supabase project, then copy `.env.example` to `.env` and fill in the URL and anon key.
3. Apply the schema: `supabase link --project-ref <ref>` then `supabase db push`
   (or paste `supabase/migrations/*.sql` into the SQL editor).
4. In Supabase Auth, enable Email (OTP), Apple and Google, and add
   `cookingmaster://auth-callback` to the redirect URLs.
5. Deploy the functions and set their secrets:

   ```bash
   supabase secrets set ANTHROPIC_API_KEY=... TOKEN_ENCRYPTION_KEY=$(openssl rand -base64 32)
   supabase functions deploy import-recipe ebag-connect ebag-send-list
   supabase functions deploy ebag-callback --no-verify-jwt
   ```

   Optional secrets: `IMPORTS_PER_DAY` (default 30), `SOCIAL_FETCH_URL` and
   `SOCIAL_FETCH_KEY` for an Instagram/TikTok fetching service that returns
   `{ caption, transcript, thumbnail_url }`.
6. The app uses native modules (speech recognition, Apple sign-in), so it needs
   a development build rather than Expo Go:
   `npx eas-cli build --profile development --platform ios|android`, then `npx expo start`.

## Checks

```bash
npm test                    # ingredient parsing/merging and voice command tests
npm run typecheck
npx expo lint
supabase/tests/run.sh -U postgres -h localhost   # migration + row-level security checks on a local Postgres
cd supabase/functions && deno check --config deno.json */index.ts
```

## Notes

- **eBag:** one OAuth client is registered for the whole app on first use and
  stored in `oauth_clients`; user tokens are AES-GCM encrypted in `shop_links`
  and never reach the phone. eBag shows tool schemas only to signed-in
  clients, so argument names are read from `tools/list` at runtime. Check the
  match/add flow with a real eBag account before release, and confirm with
  eBag that a consumer app may use the MCP server.
- **Instagram/TikTok:** without a fetching service the import uses TikTok's
  public oEmbed caption and the page's Open Graph description; reels whose
  recipe is only spoken need the service (caption + transcript).
- **Invite links** use the `cookingmaster://` scheme until
  `EXPO_PUBLIC_INVITE_BASE_URL` points at a domain with universal/app links.
