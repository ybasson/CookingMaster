// The tools AI assistants can use. Each one runs as the signed-in user, so it
// can only see and change what that user can in the app.
import { z } from 'npm:zod@^4';
import {
  aisleFor,
  AISLE_ORDER,
  combineAmounts,
  findMergeTarget,
  formatAmount,
  normalizeName,
  parseIngredient,
  scaleQuantity,
  type Unit,
} from '../_shared/ingredients.ts';
import { accessToken, addToCart, EBAG, EbagMcp, searchProducts, type Product } from '../_shared/ebag.ts';
import { adminClient } from '../_shared/http.ts';
import { asUser, type Tx } from './db.ts';

export interface Ctx {
  userId: string;
  readOnly: boolean;
}

export class ToolError extends Error {}

interface Tool<S extends z.ZodType> {
  name: string;
  title: string;
  description: string;
  input: S;
  /** Changes nothing. Read-only tokens can only use these. */
  readOnly?: boolean;
  destructive?: boolean;
  run: (ctx: Ctx, args: z.infer<S>) => Promise<unknown>;
}

function tool<S extends z.ZodType>(t: Tool<S>): Tool<S> {
  return t;
}

// guid, not uuid: accepts any 8-4-4-4-12 hex id, as Postgres does.
const uuid = z.guid();
const OVEN_MODES = ['fan', 'conventional', 'grill', 'top_bottom', 'bottom'] as const;

const db = <T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>) => asUser(ctx.userId, fn);

function inviteUrl(token: string): string {
  const base = Deno.env.get('INVITE_BASE_URL') ?? 'cookingmaster://';
  return base.endsWith('://') ? `${base}invite/${token}` : `${base.replace(/\/$/, '')}/invite/${token}`;
}

function ingredientFromLine(line: string, section: string | null = null) {
  const p = parseIngredient(line);
  return { raw: p.raw.trim(), quantity: p.quantity, unit: p.unit, name: p.name, normalized_name: p.normalizedName, section };
}

const IngredientInput = z.union([
  z.string().describe('One ingredient line, e.g. "400 g filo pastry" or "2 яйца"'),
  z.object({ line: z.string(), section: z.string().optional().describe('e.g. "For the sauce"') }),
]);

const StepInput = z.union([
  z.string(),
  z.object({ text: z.string(), timer_minutes: z.number().int().positive().optional() }),
]);

const toIngredients = (list: z.infer<typeof IngredientInput>[]) =>
  list.map((i) => (typeof i === 'string' ? ingredientFromLine(i) : ingredientFromLine(i.line, i.section ?? null)));

const toSteps = (list: z.infer<typeof StepInput>[]) =>
  list.map((s) => (typeof s === 'string' ? { text: s, timer_minutes: null } : { text: s.text, timer_minutes: s.timer_minutes ?? null }));

// ---------------------------------------------------------------------------
// Lists: shared by several tools

interface ItemRow {
  id: string;
  name: string;
  normalized_name: string;
  quantity: number | null;
  unit: Unit | null;
  checked: boolean;
}

async function requireList(tx: Tx, listId: string) {
  const [list] = await tx`select id, name from lists where id = ${listId}`;
  if (!list) throw new ToolError('List not found, or you have no access to it.');
  return list as { id: string; name: string };
}

/** Adds items, merging with open items of the same ingredient (as the app does). */
async function addItems(
  tx: Tx,
  listId: string,
  items: { name: string; quantity: number | null; unit: Unit | null; from_recipe_id?: string | null }[],
) {
  const open = (await tx`
    select id, name, normalized_name, quantity::float8 as quantity, unit, checked
    from list_items where list_id = ${listId} and not checked`) as unknown as ItemRow[];
  const current = open.map((i) => ({ ...i, normalizedName: i.normalized_name }));
  const inserts: { name: string; normalized_name: string; quantity: number | null; unit: Unit | null; aisle: string; from_recipe_id: string | null }[] = [];
  const updated = new Map<string, { quantity: number | null; unit: Unit | null }>();

  for (const item of items) {
    const normalized = normalizeName(item.name);
    const incoming = { normalizedName: normalized, quantity: item.quantity, unit: item.unit };
    const target = findMergeTarget(current, incoming);
    if (target) {
      const merged = combineAmounts(target, incoming)!;
      Object.assign(target, merged);
      updated.set(target.id, merged);
      continue;
    }
    const pending = inserts.find((i) => i.normalized_name === normalized);
    const mergedPending = pending && combineAmounts(pending, incoming);
    if (pending && mergedPending) {
      Object.assign(pending, mergedPending);
      continue;
    }
    inserts.push({
      name: item.name,
      normalized_name: normalized,
      quantity: item.quantity,
      unit: item.unit,
      aisle: aisleFor(item.name),
      from_recipe_id: item.from_recipe_id ?? null,
    });
  }

  for (const [id, amount] of updated) {
    await tx`update list_items set quantity = ${amount.quantity}, unit = ${amount.unit} where id = ${id}`;
  }
  for (const row of inserts) {
    await tx`insert into list_items ${tx({ list_id: listId, ...row })}`;
  }
  return { added: inserts.length, merged: updated.size };
}

function showItem(i: ItemRow & { aisle?: string }) {
  const amount = formatAmount(i.quantity, i.unit, 'en');
  return { id: i.id, name: i.name, amount: amount || null, aisle: i.aisle, checked: i.checked };
}

// ---------------------------------------------------------------------------
// Tools

export const TOOLS = [
  tool({
    name: 'search_recipes',
    title: 'Search recipes',
    description:
      'Search the user\'s recipes and the recipes shared with them, by words in the title, description, ingredients or tags. Leave query empty to list the most recent ones.',
    readOnly: true,
    input: z.object({
      query: z.string().optional().describe('Words to look for, in any language, e.g. "banitsa" or "яйца"'),
      tag: z.string().optional().describe('Only recipes with this tag'),
      max_minutes: z.number().int().positive().optional().describe('Only recipes ready within this many minutes'),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        const q = a.query?.trim() ? `%${a.query.trim()}%` : null;
        const rows = await tx`
          select id, title, description, servings, total_minutes, tags, owner_id = auth.uid() as mine, updated_at
          from recipes r
          where (${q}::text is null
                 or r.title ilike ${q} or r.description ilike ${q}
                 or exists (select 1 from unnest(r.tags) t where t ilike ${q})
                 or exists (select 1 from jsonb_array_elements(r.ingredients) i where i->>'raw' ilike ${q}))
            and (${a.tag ?? null}::text is null or ${a.tag ?? null} = any (r.tags))
            and (${a.max_minutes ?? null}::int is null or r.total_minutes <= ${a.max_minutes ?? null})
          order by r.updated_at desc
          limit ${a.limit}`;
        return { recipes: rows };
      }),
  }),

  tool({
    name: 'get_recipe',
    title: 'Get a recipe',
    description:
      'Get a full recipe: ingredients, steps, oven settings and notes. Pass servings to scale the ingredient amounts.',
    readOnly: true,
    input: z.object({ recipe_id: uuid, servings: z.number().int().min(1).max(100).optional() }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        const [r] = await tx`
          select id, title, description, servings, total_minutes, oven_temp_c, oven_mode, oven_minutes,
                 source_url, ingredients, steps, notes, tags, owner_id = auth.uid() as mine
          from recipes where id = ${a.recipe_id}`;
        if (!r) throw new ToolError('Recipe not found, or you have no access to it.');
        const servings = a.servings ?? r.servings;
        return {
          ...r,
          servings,
          ingredients: (r.ingredients as { raw: string; quantity: number | null; unit: Unit | null; name: string; section?: string | null }[]).map(
            (i) => {
              const q = scaleQuantity(i.quantity, r.servings, servings);
              return {
                name: i.name,
                amount: servings === r.servings ? null : formatAmount(q, i.unit, 'en') || null,
                quantity: q,
                unit: i.unit,
                line: i.raw,
                section: i.section ?? null,
              };
            },
          ),
        };
      }),
  }),

  tool({
    name: 'create_recipe',
    title: 'Save a new recipe',
    description:
      'Save a new recipe for the user. Ingredient lines are parsed into amount, unit and name, e.g. "200 g sirene". Keep the recipe in its own language.',
    input: z.object({
      title: z.string().min(1),
      description: z.string().optional(),
      servings: z.number().int().min(1).max(100).default(4),
      total_minutes: z.number().int().positive().optional(),
      oven_temp_c: z.number().int().min(30).max(320).optional(),
      oven_mode: z.enum(OVEN_MODES).optional(),
      oven_minutes: z.number().int().positive().optional(),
      ingredients: z.array(IngredientInput).default([]),
      steps: z.array(StepInput).default([]),
      tags: z.array(z.string()).default([]),
      notes: z.string().optional(),
      source_url: z.string().url().optional(),
    }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        const [row] = await tx`
          insert into recipes ${tx({
            title: a.title,
            description: a.description ?? null,
            servings: a.servings,
            total_minutes: a.total_minutes ?? null,
            oven_temp_c: a.oven_temp_c ?? null,
            oven_mode: a.oven_mode ?? null,
            oven_minutes: a.oven_minutes ?? null,
            ingredients: tx.json(toIngredients(a.ingredients)),
            steps: tx.json(toSteps(a.steps)),
            tags: a.tags,
            notes: a.notes ?? null,
            source_url: a.source_url ?? null,
            source_type: a.source_url ? 'web' : 'manual',
          })}
          returning id, title`;
        return { recipe: row };
      }),
  }),

  tool({
    name: 'update_recipe',
    title: 'Edit a recipe',
    description:
      'Change a recipe the user owns or can edit. Only the fields you pass change; ingredients and steps, when passed, replace the whole list.',
    input: z.object({
      recipe_id: uuid,
      title: z.string().min(1).optional(),
      description: z.string().nullable().optional(),
      servings: z.number().int().min(1).max(100).optional(),
      total_minutes: z.number().int().positive().nullable().optional(),
      oven_temp_c: z.number().int().min(30).max(320).nullable().optional(),
      oven_mode: z.enum(OVEN_MODES).nullable().optional(),
      oven_minutes: z.number().int().positive().nullable().optional(),
      ingredients: z.array(IngredientInput).optional(),
      steps: z.array(StepInput).optional(),
      tags: z.array(z.string()).optional(),
      notes: z.string().nullable().optional(),
    }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        const { recipe_id, ingredients, steps, ...rest } = a;
        const patch: Record<string, unknown> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
        if (ingredients) patch.ingredients = tx.json(toIngredients(ingredients));
        if (steps) patch.steps = tx.json(toSteps(steps));
        if (!Object.keys(patch).length) throw new ToolError('Nothing to change.');
        const rows = await tx`update recipes set ${tx(patch)} where id = ${recipe_id} returning id, title`;
        if (!rows.length) throw new ToolError('Recipe not found, or you can only view it.');
        return { recipe: rows[0] };
      }),
  }),

  tool({
    name: 'delete_recipe',
    title: 'Delete a recipe',
    description: 'Delete a recipe the user owns. This cannot be undone, so confirm with the user first.',
    destructive: true,
    input: z.object({ recipe_id: uuid }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        const rows = await tx`delete from recipes where id = ${a.recipe_id} returning title`;
        if (!rows.length) throw new ToolError('Recipe not found, or it belongs to someone else.');
        return { deleted: rows[0].title };
      }),
  }),

  tool({
    name: 'list_shopping_lists',
    title: 'List shopping lists',
    description: 'All shopping lists the user owns or that were shared with them, with how many items are still to buy.',
    readOnly: true,
    input: z.object({}),
    run: (ctx) =>
      db(ctx, async (tx) => ({
        lists: await tx`
          select l.id, l.name, l.owner_id = auth.uid() as mine,
                 (select count(*)::int from list_items i where i.list_id = l.id and not i.checked) as to_buy,
                 l.updated_at
          from lists l order by l.updated_at desc`,
      })),
  }),

  tool({
    name: 'get_shopping_list',
    title: 'Get a shopping list',
    description: 'The items on a shopping list, in shop aisle order. Checked (already bought) items are left out unless asked for.',
    readOnly: true,
    input: z.object({ list_id: uuid, include_checked: z.boolean().default(false) }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        const list = await requireList(tx, a.list_id);
        const items = (await tx`
          select id, name, normalized_name, quantity::float8 as quantity, unit, aisle, checked
          from list_items
          where list_id = ${a.list_id} and (${a.include_checked} or not checked)
          order by checked, created_at`) as unknown as (ItemRow & { aisle: string })[];
        items.sort((x, y) => AISLE_ORDER.indexOf(x.aisle as never) - AISLE_ORDER.indexOf(y.aisle as never));
        return { list, items: items.map(showItem) };
      }),
  }),

  tool({
    name: 'create_shopping_list',
    title: 'Create a shopping list',
    description: 'Create a new, empty shopping list. Add items with add_items_to_list.',
    input: z.object({ name: z.string().min(1).max(80) }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        const [row] = await tx`insert into lists (name) values (${a.name}) returning id, name`;
        return { list: row };
      }),
  }),

  tool({
    name: 'add_items_to_list',
    title: 'Add items to a list',
    description:
      'Add items to a shopping list, e.g. ["2 l milk", "eggs", "500 g sirene"]. An item already on the list is merged ("1 l milk" + "1 l milk" = "2 l milk").',
    input: z.object({ list_id: uuid, items: z.array(z.string().min(1)).min(1).max(100) }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        await requireList(tx, a.list_id);
        const parsed = a.items.map((line) => {
          const p = parseIngredient(line);
          return { name: p.name, quantity: p.quantity, unit: p.unit };
        });
        return await addItems(tx, a.list_id, parsed);
      }),
  }),

  tool({
    name: 'add_recipe_to_list',
    title: 'Add a recipe\'s ingredients to a list',
    description:
      'Put a recipe\'s ingredients on a shopping list, scaled to the servings asked for. Skip things the user already has by passing their names in skip.',
    input: z.object({
      recipe_id: uuid,
      list_id: uuid,
      servings: z.number().int().min(1).max(100).optional(),
      skip: z.array(z.string()).default([]).describe('Ingredient names to leave out, e.g. ["salt", "olive oil"]'),
    }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        await requireList(tx, a.list_id);
        const [r] = await tx`select id, servings, ingredients from recipes where id = ${a.recipe_id}`;
        if (!r) throw new ToolError('Recipe not found, or you have no access to it.');
        const skip = new Set(a.skip.map(normalizeName));
        const items = (r.ingredients as { name: string; normalized_name?: string; quantity: number | null; unit: Unit | null }[])
          .filter((i) => !skip.has(i.normalized_name ?? normalizeName(i.name)))
          .map((i) => ({
            name: i.name,
            quantity: scaleQuantity(i.quantity, r.servings, a.servings ?? r.servings),
            unit: i.unit,
            from_recipe_id: r.id,
          }));
        return await addItems(tx, a.list_id, items);
      }),
  }),

  tool({
    name: 'check_items',
    title: 'Tick items off a list',
    description:
      'Mark items as bought (or not bought, with checked false). Name them by id from get_shopping_list, or by name.',
    input: z.object({
      list_id: uuid,
      item_ids: z.array(uuid).default([]),
      names: z.array(z.string()).default([]).describe('Item names, matched loosely, e.g. "milk"'),
      checked: z.boolean().default(true),
    }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        await requireList(tx, a.list_id);
        const names = a.names.map(normalizeName);
        const rows = await tx`
          update list_items set checked = ${a.checked}
          where list_id = ${a.list_id}
            and (id = any (${a.item_ids}::uuid[]) or normalized_name = any (${names}::text[]))
          returning name`;
        return { changed: rows.map((r) => r.name) };
      }),
  }),

  tool({
    name: 'remove_items',
    title: 'Remove items from a list',
    description: 'Delete items from a shopping list. Pass item_ids, or clear_checked to remove everything already bought.',
    destructive: true,
    input: z.object({ list_id: uuid, item_ids: z.array(uuid).default([]), clear_checked: z.boolean().default(false) }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        await requireList(tx, a.list_id);
        const rows = await tx`
          delete from list_items
          where list_id = ${a.list_id} and (id = any (${a.item_ids}::uuid[]) or (${a.clear_checked} and checked))
          returning name`;
        return { removed: rows.map((r) => r.name) };
      }),
  }),

  tool({
    name: 'create_invite_link',
    title: 'Share a list or recipe',
    description:
      'Make an invite link for a shopping list or recipe the user owns. Whoever opens it in the app joins it. Links expire after 14 days.',
    input: z.object({
      resource_type: z.enum(['list', 'recipe']),
      resource_id: uuid,
      role: z.enum(['editor', 'viewer']).default('editor').describe('editor can change it, viewer can only look'),
    }),
    run: (ctx, a) =>
      db(ctx, async (tx) => {
        try {
          const [row] = await tx`
            insert into invites (resource_type, resource_id, role)
            values (${a.resource_type}, ${a.resource_id}, ${a.role})
            returning token, expires_at`;
          return { url: inviteUrl(row.token), expires_at: row.expires_at };
        } catch (e) {
          if ((e as { code?: string }).code === '42501') throw new ToolError('Only the owner can share this.');
          throw e;
        }
      }),
  }),

  tool({
    name: 'send_list_to_ebag',
    title: 'Fill the eBag cart from a list',
    description:
      'Match the open items of a list to eBag products. First call without confirm to get a preview with prices; show it to the user. Then call again with confirm true (and any product swaps) to add them to the user\'s eBag cart. Nothing is ordered or paid: the user checks out on ebag.bg. The user must have linked eBag in the app first.',
    input: z.object({
      list_id: uuid,
      confirm: z.boolean().default(false),
      swaps: z
        .array(z.object({ item_id: uuid, product_id: z.string(), quantity: z.number().int().min(1).max(20).optional() }))
        .default([])
        .describe('Use these products instead of the suggested ones (from the preview alternatives)'),
      skip_item_ids: z.array(uuid).default([]),
    }),
    run: async (ctx, a) => {
      const items = await db(ctx, async (tx) => {
        await requireList(tx, a.list_id);
        return (await tx`
          select id, name, normalized_name, quantity::float8 as quantity, unit, checked
          from list_items where list_id = ${a.list_id} and not checked order by created_at`) as unknown as ItemRow[];
      });
      const admin = adminClient();
      let mcp: EbagMcp;
      try {
        mcp = new EbagMcp(await accessToken(admin, ctx.userId));
      } catch {
        throw new ToolError('eBag is not linked. Ask the user to open the list in the app and tap "Send to eBag" once to sign in.');
      }
      const choices = await db(ctx, (tx) => tx`select * from product_choices where shop = 'ebag'`);
      const remembered = new Map(choices.map((c) => [c.normalized_name, c]));
      const swaps = new Map(a.swaps.map((s) => [s.item_id, s]));
      const skip = new Set(a.skip_item_ids);

      const lines: { item: ItemRow; product: Product | null; alternatives: Product[]; quantity: number }[] = [];
      for (const item of items.filter((i) => !skip.has(i.id))) {
        const choice = remembered.get(item.normalized_name);
        const swap = swaps.get(item.id);
        let alternatives: Product[] = [];
        try {
          alternatives = await searchProducts(mcp, item.name, 5);
        } catch (e) {
          console.error('search failed', item.name, e);
        }
        let product: Product | null = alternatives[0] ?? null;
        if (choice) product = { id: choice.product_id, name: choice.product_name, price: choice.price, unit_label: null, image_url: choice.image_url };
        if (swap) product = alternatives.find((p) => p.id === swap.product_id) ?? { id: swap.product_id, name: swap.product_id, price: null, unit_label: null, image_url: null };
        lines.push({
          item,
          product,
          alternatives: alternatives.filter((p) => p.id !== product?.id).slice(0, 3),
          quantity: swap?.quantity ?? (choice ? Number(choice.quantity) : 1),
        });
      }

      if (!a.confirm) {
        return {
          preview: lines.map((l) => ({
            item_id: l.item.id,
            item: l.item.name,
            product: l.product && { id: l.product.id, name: l.product.name, price: l.product.price, pack: l.product.unit_label },
            quantity: l.quantity,
            alternatives: l.alternatives.map((p) => ({ id: p.id, name: p.name, price: p.price })),
          })),
          note: 'Nothing was added yet. Call again with confirm: true to add these to the eBag cart.',
        };
      }

      const added: string[] = [];
      const failed: string[] = [];
      for (const l of lines) {
        if (!l.product) {
          failed.push(l.item.name);
          continue;
        }
        try {
          await addToCart(mcp, l.product.id, l.quantity);
          added.push(l.item.name);
          await db(ctx, (tx) => tx`
            insert into product_choices ${tx({
              user_id: ctx.userId,
              shop: 'ebag',
              normalized_name: l.item.normalized_name,
              product_id: l.product!.id,
              product_name: l.product!.name,
              quantity: l.quantity,
              image_url: l.product!.image_url,
              price: l.product!.price,
            })}
            on conflict (user_id, shop, normalized_name) do update
              set product_id = excluded.product_id, product_name = excluded.product_name,
                  quantity = excluded.quantity, image_url = excluded.image_url, price = excluded.price, updated_at = now()`);
        } catch (e) {
          console.error('add failed', l.product.id, e);
          failed.push(l.item.name);
        }
      }
      return { added, failed, cart_url: EBAG.cartUrl, note: 'The user finishes the order and pays on ebag.bg.' };
    },
  }),
];

export type AnyTool = (typeof TOOLS)[number];

/** Tool list in MCP's format. */
export function describeTools(ctx: Ctx) {
  return TOOLS.filter((t) => !ctx.readOnly || t.readOnly).map((t) => {
    const { $schema: _, ...inputSchema } = z.toJSONSchema(t.input, { io: 'input' }) as Record<string, unknown>;
    return {
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema,
      annotations: {
        title: t.title,
        readOnlyHint: !!t.readOnly,
        destructiveHint: !!t.destructive,
        openWorldHint: t.name === 'send_list_to_ebag',
      },
    };
  });
}

export async function callTool(ctx: Ctx, name: string, args: unknown) {
  const t = TOOLS.find((x) => x.name === name) as Tool<z.ZodType> | undefined;
  if (!t) throw new ToolError(`Unknown tool: ${name}`);
  if (ctx.readOnly && !t.readOnly) throw new ToolError('This token is read-only.');
  const parsed = t.input.safeParse(args ?? {});
  if (!parsed.success) throw new ToolError(`Invalid arguments: ${z.prettifyError(parsed.error)}`);
  return await t.run(ctx, parsed.data);
}
