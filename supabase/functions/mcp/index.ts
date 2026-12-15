// MCP server: lets any AI assistant or bot use CookingMaster on the user's behalf
// (search recipes, manage shopping lists, share, fill the eBag cart).
//
// Transport: MCP Streamable HTTP, stateless, JSON responses.
//   POST /functions/v1/mcp   Authorization: Bearer cm_…   (token from Settings → AI assistants)
// A Supabase session token (the app's own sign-in) is accepted too.
import { adminClient, corsHeaders } from '../_shared/http.ts';
import { tokenOwner } from './db.ts';
import { callTool, describeTools, ToolError, type Ctx } from './tools.ts';

const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'cookingmaster', title: 'CookingMaster', version: '1.0.0' };
const INSTRUCTIONS = `CookingMaster holds the user's recipes and shopping lists, including ones shared with family and friends.
- Find recipes with search_recipes, then get_recipe for details. Recipes are often in Bulgarian; search in the recipe's language too.
- To plan shopping, use add_recipe_to_list (it scales and merges amounts) rather than adding ingredients one by one.
- send_list_to_ebag only fills the cart after a preview the user has seen; it never orders or pays.
- Ask before deleting anything.`;

interface RpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const headers = {
  ...corsHeaders,
  'Access-Control-Allow-Headers': `${corsHeaders['Access-Control-Allow-Headers']}, mcp-protocol-version, mcp-session-id`,
  'Access-Control-Expose-Headers': 'mcp-session-id, www-authenticate',
  'Content-Type': 'application/json',
};

function reply(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...headers, ...extra } });
}

function unauthorized(message: string) {
  return reply({ jsonrpc: '2.0', id: null, error: { code: -32001, message } }, 401, {
    'WWW-Authenticate': `Bearer realm="cookingmaster", error="invalid_token", error_description="Missing or invalid token"`,
  });
}

async function authenticate(req: Request): Promise<Ctx | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  if (token.startsWith('cm_')) {
    const owner = await tokenOwner(token);
    return owner && { userId: owner.userId, readOnly: owner.readOnly };
  }
  const { data, error } = await adminClient().auth.getUser(token);
  if (error || !data.user) return null;
  return { userId: data.user.id, readOnly: false };
}

async function handle(ctx: Ctx, msg: RpcRequest) {
  switch (msg.method) {
    case 'initialize': {
      const asked = String(msg.params?.protocolVersion ?? '');
      return {
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: describeTools(ctx) };
    case 'tools/call': {
      const name = String(msg.params?.name ?? '');
      try {
        const result = await callTool(ctx, name, msg.params?.arguments);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          structuredContent: result,
        };
      } catch (e) {
        // Tool problems go back to the model so it can fix its call or tell the user.
        const known = e instanceof ToolError || (e as { code?: string }).code === '42501';
        if (!known) console.error('tool failed', name, e);
        const text = known ? (e as Error).message : 'Something went wrong on our side. Try again later.';
        return { content: [{ type: 'text', text }], isError: true };
      }
    }
    default:
      throw Object.assign(new Error(`Method not found: ${msg.method}`), { rpcCode: -32601 });
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  // No server-initiated stream and no sessions, so only POST is used.
  if (req.method !== 'POST') return reply({ error: 'Use POST' }, 405, { Allow: 'POST, OPTIONS' });

  const ctx = await authenticate(req).catch((e) => {
    console.error('auth failed', e);
    return null;
  });
  if (!ctx) return unauthorized('Missing or invalid token. Create one in the app under Settings → AI assistants.');

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return reply({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
  }

  const batch = Array.isArray(body);
  const messages = (batch ? body : [body]) as RpcRequest[];
  const responses = [];
  for (const msg of messages) {
    if (!msg || typeof msg.method !== 'string') {
      responses.push({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid request' } });
      continue;
    }
    if (msg.id === undefined || msg.id === null) continue; // notification: nothing to send back
    try {
      responses.push({ jsonrpc: '2.0', id: msg.id, result: await handle(ctx, msg) });
    } catch (e) {
      const code = (e as { rpcCode?: number }).rpcCode ?? -32603;
      if (code === -32603) console.error(e);
      responses.push({ jsonrpc: '2.0', id: msg.id, error: { code, message: code === -32603 ? 'Internal error' : (e as Error).message } });
    }
  }
  if (!responses.length) return reply(null, 202);
  return reply(batch ? responses : responses[0]);
});
