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
| AI-ready: an MCP server any assistant or bot can use, with per-user keys | `supabase/functions/mcp`, `src/app/ai-assistants.tsx` |
| Bulgarian and English | `src/i18n/` |
| Account deletion (App Store rule) | Settings, `delete_account()` in the migration |

## Run it

1. `npm install`
2. Create a Supabase project, then copy `.env.example` to `.env` and fill in the URL and anon key.
3. Apply the schema: `supabase link --project-ref <ref>` then `supabase db push`
   (or paste `supabase/migrations/*.sql` into the SQL editor).
4. In Supabase Auth, enable Email (OTP), Apple and Google, and add
   `cookingmaster://**` to the redirect URLs. Email sign-in works with the
   default email's link (opened on the phone, it returns to the app at
   `/auth-callback`). With custom SMTP you can also add `{{ .Token }}` to the
   **Magic link** and **Confirm signup** templates so the email shows a code.
5. Deploy the functions and set their secrets:

   ```bash
   supabase secrets set ANTHROPIC_API_KEY=... TOKEN_ENCRYPTION_KEY=$(openssl rand -base64 32)
   supabase functions deploy import-recipe ebag-connect ebag-send-list
   supabase functions deploy ebag-callback mcp open-invite --no-verify-jwt
   ```

   Optional secrets: `IMPORTS_PER_DAY` (default 30), `SOCIAL_FETCH_URL` and
   `SOCIAL_FETCH_KEY` for an Instagram/TikTok fetching service that returns
   `{ caption, transcript, thumbnail_url }`. `INVITE_BASE_URL` makes invite
   links created by AI assistants use your web domain (default `cookingmaster://`).
6. The app uses native modules (speech recognition, Apple sign-in), so it needs
   a development build rather than Expo Go:
   `npx eas-cli build --profile development --platform ios|android`, then `npx expo start`.

## Connect an AI assistant (MCP)

The `mcp` function is a [Model Context Protocol](https://modelcontextprotocol.io)
server (Streamable HTTP, stateless). In the app, **Settings → AI assistants**
creates a key (`cm_…`, full or read-only; only a hash is stored) and shows the
server address, `https://<project>.supabase.co/functions/v1/mcp`. Any MCP client
that can send a header can connect, e.g. Claude Code:

```bash
claude mcp add --transport http cookingmaster https://<project>.supabase.co/functions/v1/mcp \
  --header "Authorization: Bearer cm_..."
```

Tools: `search_recipes`, `get_recipe`, `create_recipe`, `update_recipe`,
`delete_recipe`, `list_shopping_lists`, `get_shopping_list`,
`create_shopping_list`, `add_items_to_list`, `add_recipe_to_list`,
`check_items`, `remove_items`, `create_invite_link`, `send_list_to_ebag`
(preview first, then confirm; it fills the cart but never orders).

Every call runs in a database transaction as the key's owner (role
`authenticated`, `auth.uid()` set), so the same row-level security as the app
applies: an assistant sees exactly what its user sees. The app's own Supabase
session token is accepted too, for in-house agents.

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
- **MCP sign-in:** keys suit Claude Code, Claude Desktop, Cursor, n8n and
  custom bots. Connector directories in claude.ai and ChatGPT expect OAuth
  sign-in instead; that can be added later with Supabase Auth's OAuth server,
  since the function already accepts Supabase access tokens.
- **Invite links** use the `cookingmaster://` scheme until
  `EXPO_PUBLIC_INVITE_BASE_URL` points at a domain with universal/app links.
