// "Send to eBag".
// POST { list_id, action: "match" }  → a product match per unchecked item
//   (the user's remembered choice first, else the top search results).
// POST { list_id, action: "add", lines: [{ item_id, normalized_name, product, quantity }] }
//   → adds confirmed lines to the eBag cart and remembers each choice.
import { accessToken, addToCart, EBAG, EbagMcp, searchProducts, type Product } from '../_shared/ebag.ts';
import { adminClient, handler, HttpError, json, requireUser, userClient } from '../_shared/http.ts';

interface Line {
  item_id: string;
  normalized_name: string;
  product: Product;
  quantity: number;
}

/** Packs needed for an amount, when the product's pack size is readable ("400 g", "1 л"). */
function packsFor(quantity: number | null, unit: string | null, packLabel: string | null): number {
  if (!quantity || !unit || !packLabel) return 1;
  const m = packLabel.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(kg|кг|g|г|гр|l|л|ml|мл)\b/);
  if (!m) return unit === 'pc' ? Math.max(1, Math.round(quantity)) : 1;
  const size = parseFloat(m[1].replace(',', '.'));
  const toBase: Record<string, number> = { kg: 1000, кг: 1000, g: 1, г: 1, гр: 1, l: 1000, л: 1000, ml: 1, мл: 1 };
  const need = quantity * ({ kg: 1000, l: 1000 }[unit] ?? 1);
  const pack = size * (toBase[m[2]] ?? 1);
  if (!pack) return 1;
  return Math.min(20, Math.max(1, Math.ceil(need / pack - 0.05)));
}

Deno.serve(
  handler(async (req) => {
    const user = await requireUser(req);
    const body = await req.json();
    const db = userClient(req);
    const admin = adminClient();

    // RLS check: the caller must be able to see the list.
    const { data: list, error: listErr } = await db.from('lists').select('id').eq('id', body.list_id).maybeSingle();
    if (listErr || !list) throw new HttpError(404, 'List not found');

    const mcp = new EbagMcp(await accessToken(admin, user.id));

    if (body.action === 'match') {
      const { data: items, error } = await db
        .from('list_items')
        .select('id, name, normalized_name, quantity, unit')
        .eq('list_id', body.list_id)
        .eq('checked', false)
        .order('created_at');
      if (error) throw error;
      const { data: choices } = await db.from('product_choices').select('*').eq('shop', 'ebag');
      const remembered = new Map((choices ?? []).map((c) => [c.normalized_name, c]));

      // Respect eBag's 120 requests/minute: search a few at a time.
      const matches = [];
      const queue = [...(items ?? [])];
      while (queue.length) {
        const batch = queue.splice(0, 4);
        matches.push(
          ...(await Promise.all(
            batch.map(async (item) => {
              const choice = remembered.get(item.normalized_name);
              let alternatives: Product[] = [];
              try {
                alternatives = await searchProducts(mcp, item.name, 5);
              } catch (e) {
                console.error('search failed', item.name, e);
              }
              const product: Product | null = choice
                ? {
                    id: choice.product_id,
                    name: choice.product_name,
                    price: choice.price,
                    unit_label: null,
                    image_url: choice.image_url,
                  }
                : alternatives[0] ?? null;
              return {
                item_id: item.id,
                item_name: item.name,
                normalized_name: item.normalized_name,
                remembered: !!choice,
                product,
                alternatives: alternatives.filter((a) => a.id !== product?.id),
                quantity: choice ? Number(choice.quantity) : packsFor(item.quantity, item.unit, product?.unit_label ?? null),
              };
            }),
          )),
        );
      }
      return json({ matches });
    }

    if (body.action === 'search') {
      return json({ products: await searchProducts(mcp, String(body.query ?? ''), 10) });
    }

    if (body.action === 'add') {
      const lines = (body.lines ?? []) as Line[];
      const failed: string[] = [];
      for (const line of lines) {
        try {
          await addToCart(mcp, line.product.id, line.quantity);
        } catch (e) {
          console.error('add failed', line.product.id, e);
          failed.push(line.item_id);
          continue;
        }
        await db.from('product_choices').upsert({
          user_id: user.id,
          shop: 'ebag',
          normalized_name: line.normalized_name,
          product_id: line.product.id,
          product_name: line.product.name,
          quantity: line.quantity,
          image_url: line.product.image_url,
          price: line.product.price,
          updated_at: new Date().toISOString(),
        });
      }
      return json({ added: lines.length - failed.length, failed, cart_url: EBAG.cartUrl });
    }

    throw new HttpError(400, 'Unknown action');
  }),
);
