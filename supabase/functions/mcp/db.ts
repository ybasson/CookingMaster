// Database access for the MCP server. Every query runs inside a transaction
// that takes on the caller's identity, so the same row-level security that
// protects the app also protects AI assistants.
import postgres from 'npm:postgres@^3.4';

export type Tx = postgres.TransactionSql;

let pool: postgres.Sql | null = null;

function sql(): postgres.Sql {
  // prepare: false keeps it working through Supabase's transaction pooler.
  pool ??= postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 4, idle_timeout: 20 });
  return pool;
}

/** Runs fn as the given user: role "authenticated" with auth.uid() = userId. */
export function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql().begin(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: 'authenticated' });
    await tx`select set_config('role', 'authenticated', true),
                    set_config('request.jwt.claim.sub', ${userId}, true),
                    set_config('request.jwt.claims', ${claims}, true)`;
    return fn(tx);
  }) as Promise<T>;
}

export interface TokenOwner {
  userId: string;
  readOnly: boolean;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Looks up a personal access token ("cm_…"). Runs as the database owner. */
export async function tokenOwner(token: string): Promise<TokenOwner | null> {
  const hash = await sha256Hex(token);
  const rows = await sql()`
    update public.api_tokens set last_used_at = now()
    where token_hash = ${hash}
    returning user_id, read_only`;
  if (!rows.length) return null;
  return { userId: rows[0].user_id, readOnly: rows[0].read_only };
}
