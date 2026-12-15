/**
 * eBag MCP client (https://ebag.bg/mcp): OAuth with PKCE + dynamic client
 * registration, token storage and refresh, and plain JSON-RPC tool calls.
 * No AI is involved; MCP is used here as an HTTP API.
 *
 * eBag publishes tool input schemas only to signed-in clients, so argument
 * names are taken from tools/list at runtime instead of being hard-coded.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { decrypt, encrypt } from './crypto.ts';
import { HttpError } from './http.ts';

export const EBAG = {
  mcp: 'https://ebag.bg/mcp',
  authorize: 'https://ebag.bg/mcp/oauth/authorize/',
  token: 'https://ebag.bg/mcp/oauth/token/',
  register: 'https://ebag.bg/mcp/oauth/register/',
  revoke: 'https://ebag.bg/mcp/oauth/revoke/',
  scope: 'shopping',
  cartUrl: 'https://ebag.bg/cart',
};

export function callbackUrl(): string {
  return `${Deno.env.get('SUPABASE_URL')}/functions/v1/ebag-callback`;
}

/** One registration for the whole app, stored in oauth_clients (eBag limits registrations per IP). */
export async function getClient(admin: SupabaseClient): Promise<{ client_id: string; client_secret: string | null }> {
  const redirect = callbackUrl();
  const { data } = await admin.from('oauth_clients').select('*').eq('shop', 'ebag').maybeSingle();
  if (data && data.redirect_uri === redirect) return data;

  const res = await fetch(EBAG.register, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'CookingMaster',
      redirect_uris: [redirect],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: EBAG.scope,
    }),
  });
  if (!res.ok) throw new Error(`eBag client registration failed: ${res.status} ${await res.text()}`);
  const reg = await res.json();
  const row = { shop: 'ebag', client_id: reg.client_id, client_secret: reg.client_secret ?? null, redirect_uri: redirect };
  const { error } = await admin.from('oauth_clients').upsert(row);
  if (error) throw error;
  return row;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

export async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(EBAG.token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(params),
  });
  if (!res.ok) throw new HttpError(res.status === 400 ? 401 : 502, `eBag token request failed: ${await res.text()}`);
  return res.json();
}

export async function saveTokens(admin: SupabaseClient, userId: string, t: TokenResponse, previousRefresh?: string) {
  const refresh = t.refresh_token ?? previousRefresh;
  const { error } = await admin.from('shop_links').upsert({
    user_id: userId,
    shop: 'ebag',
    access_token_enc: await encrypt(t.access_token),
    refresh_token_enc: refresh ? await encrypt(refresh) : null,
    expires_at: new Date(Date.now() + (t.expires_in ?? 3600) * 1000).toISOString(),
  });
  if (error) throw error;
}

/** A valid access token for the user, refreshing (with rotation) when it is about to expire. */
export async function accessToken(admin: SupabaseClient, userId: string): Promise<string> {
  const { data: link } = await admin.from('shop_links').select('*').eq('user_id', userId).eq('shop', 'ebag').maybeSingle();
  if (!link) throw new HttpError(409, 'ebag_not_linked');
  if (new Date(link.expires_at).getTime() - Date.now() > 60_000) return decrypt(link.access_token_enc);
  if (!link.refresh_token_enc) throw new HttpError(409, 'ebag_not_linked');

  const client = await getClient(admin);
  const refresh = await decrypt(link.refresh_token_enc);
  try {
    const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh, client_id: client.client_id });
    await saveTokens(admin, userId, t, refresh);
    return t.access_token;
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) {
      await admin.from('shop_links').delete().eq('user_id', userId).eq('shop', 'ebag');
      throw new HttpError(409, 'ebag_not_linked');
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------
// JSON-RPC over Streamable HTTP

export class EbagMcp {
  private id = 0;
  private tools: Map<string, { inputSchema?: { properties?: Record<string, { type?: string }>; required?: string[] } }> | null = null;

  constructor(private token: string) {}

  private async rpc(method: string, params?: unknown): Promise<any> {
    const res = await fetch(EBAG.mcp, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method, params }),
    });
    if (res.status === 401) throw new HttpError(409, 'ebag_not_linked');
    if (res.status === 429) throw new HttpError(429, 'eBag is busy, try again in a minute');
    if (!res.ok) throw new Error(`eBag MCP ${method} failed: ${res.status} ${await res.text()}`);
    const type = res.headers.get('content-type') ?? '';
    let msg: any;
    if (type.includes('text/event-stream')) {
      const text = await res.text();
      const data = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).pop();
      msg = data ? JSON.parse(data) : {};
    } else {
      msg = await res.json();
    }
    if (msg.error) throw new Error(`eBag MCP ${method}: ${msg.error.message ?? JSON.stringify(msg.error)}`);
    return msg.result;
  }

  async listTools() {
    if (!this.tools) {
      const result = await this.rpc('tools/list');
      this.tools = new Map((result.tools ?? []).map((t: any) => [t.name, t]));
    }
    return this.tools!;
  }

  /** Picks the argument name the tool really uses from a list of likely names. */
  async argName(tool: string, candidates: string[]): Promise<string> {
    const props = (await this.listTools()).get(tool)?.inputSchema?.properties ?? {};
    return candidates.find((c) => c in props) ?? candidates[0];
  }

  /** Calls a tool and returns its structured result (or parsed JSON text). */
  async call(name: string, args: Record<string, unknown>): Promise<any> {
    const result = await this.rpc('tools/call', { name, arguments: args });
    if (result.isError) {
      const text = (result.content ?? []).map((c: any) => c.text).join(' ');
      throw new Error(`eBag ${name}: ${text}`);
    }
    if (result.structuredContent) return result.structuredContent;
    const text = (result.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
}

export interface Product {
  id: string;
  name: string;
  price: number | null;
  unit_label: string | null;
  image_url: string | null;
}

/** Normalizes eBag product objects whatever their exact field names. */
export function toProducts(raw: any): Product[] {
  const arr: any[] = Array.isArray(raw)
    ? raw
    : raw?.products ?? raw?.results ?? raw?.items ?? raw?.data ?? [];
  return arr
    .map((p) => ({
      id: String(p.id ?? p.product_id ?? p.productId ?? ''),
      name: String(p.name ?? p.title ?? p.product_name ?? ''),
      price: num(p.price ?? p.price_bgn ?? p.price_eur ?? p.current_price ?? p.prices?.current),
      unit_label: p.unit ?? p.unit_label ?? p.quantity_label ?? p.package ?? null,
      image_url: p.image ?? p.image_url ?? p.imageUrl ?? p.images?.[0] ?? p.thumbnail ?? null,
    }))
    .filter((p) => p.id && p.name);
}

function num(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export async function searchProducts(mcp: EbagMcp, query: string, limit = 5): Promise<Product[]> {
  const q = await mcp.argName('search_products', ['query', 'q', 'search', 'text', 'term']);
  const l = await mcp.argName('search_products', ['limit', 'page_size', 'per_page', 'size']);
  const props = (await mcp.listTools()).get('search_products')?.inputSchema?.properties ?? {};
  const args: Record<string, unknown> = { [q]: query };
  if (l in props) args[l] = limit;
  return toProducts(await mcp.call('search_products', args)).slice(0, limit);
}

export async function addToCart(mcp: EbagMcp, productId: string, quantity: number) {
  const idArg = await mcp.argName('update_cart_item', ['product_id', 'productId', 'id']);
  const qtyArg = await mcp.argName('update_cart_item', ['quantity', 'qty', 'amount']);
  const props = (await mcp.listTools()).get('update_cart_item')?.inputSchema?.properties ?? {};
  const args: Record<string, unknown> = { [idArg]: isNaN(Number(productId)) ? productId : Number(productId), [qtyArg]: quantity };
  const actionArg = ['action', 'operation', 'mode'].find((a) => a in props);
  if (actionArg) args[actionArg] = 'add';
  return mcp.call('update_cart_item', args);
}
