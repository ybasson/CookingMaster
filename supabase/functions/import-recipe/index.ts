// AI recipe import.
// POST { source: "photo", image_paths: string[] }       (uploaded to recipe-photos/imports/<uid>/)
// POST { source: "web" | "instagram" | "tiktok", url }  (any link; the source is re-detected)
// POST { source: "text", text }
// Returns { job_id } at once; the job row is updated when done (the app
// listens through Realtime and polls as a fallback).
import Anthropic from 'npm:@anthropic-ai/sdk@^1.20.0';
import { betaZodOutputFormat } from 'npm:@anthropic-ai/sdk@^1.20.0/helpers/beta/zod';
import { z } from 'npm:zod@^4';

import { adminClient, handler, HttpError, json, requireUser } from '../_shared/http.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const BUCKET = 'recipe-photos';
const MODEL = 'claude-opus-5-5';

const UNITS = ['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'cup', 'pc', 'pinch', 'clove', 'bunch', 'can', 'pack'] as const;

const RecipeSchema = z.object({
  is_recipe: z.boolean().describe('false if the input contains no recipe'),
  title: z.string(),
  description: z.string().nullable(),
  language: z.enum(['bg', 'en', 'he', 'other']),
  dish_photo_index: z
    .number()
    .int()
    .nullable()
    .describe('0-based index of an input photo that shows the finished dish itself (not just recipe text); null if none or no photos'),
  servings: z.number().int().nullable(),
  total_minutes: z.number().int().nullable(),
  oven_temp_c: z.number().int().nullable(),
  oven_mode: z.enum(['fan', 'conventional', 'grill', 'top_bottom', 'bottom']).nullable(),
  oven_minutes: z.number().int().nullable(),
  ingredients: z.array(
    z.object({
      raw: z.string().describe('the line as it should be shown, e.g. "400 g filo pastry"'),
      quantity: z.number().nullable(),
      unit: z.enum(UNITS).nullable(),
      name: z.string().describe('ingredient name only, e.g. "filo pastry"'),
      section: z.string().nullable().describe('e.g. "For the sauce", else null'),
      uncertain: z.boolean().describe('true if the amount was unclear, guessed or hard to read'),
    }),
  ),
  steps: z.array(
    z.object({
      text: z.string(),
      timer_minutes: z.number().int().nullable().describe('waiting/cooking time in this step, if any'),
    }),
  ),
  tags: z.array(z.string()).describe('2-5 short lowercase tags in the recipe language, e.g. baking, quick, vegetarian'),
});
type Extracted = z.infer<typeof RecipeSchema>;

const SYSTEM = `You turn recipes from photos, web pages, video captions and transcripts into structured data for a cooking app used in Bulgaria.
Rules:
- Keep the recipe's own language for every text field (Bulgarian stays Bulgarian). Do not translate.
- Convert amounts to metric where the source uses cups or ounces only when the conversion is exact enough for cooking; otherwise keep cups/tsp/tbsp.
- Oven: Celsius. Convert Fahrenheit. Map the mode: fan/convection/вентилатор → fan; top and bottom heat/горен и долен → top_bottom; grill/broil/грил → grill.
- Steps: one action per step, short and clear, numbered order, no numbering in the text.
- If a video transcript and a caption disagree, prefer the caption for amounts and the transcript for method.
- Mark an ingredient "uncertain" when its amount is missing, unreadable, "to taste", or inferred.
- If there is no recipe at all, set is_recipe false and leave lists empty.`;

const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') });

type Content = Anthropic.Beta.BetaContentBlockParam;

async function extract(content: Content[]): Promise<Extracted> {
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(RecipeSchema) },
    system: SYSTEM,
    messages: [{ role: 'user', content }],
  });
  if (response.stop_reason === 'refusal') throw new Error('The recipe could not be processed.');
  if (!response.parsed_output) throw new Error('The AI returned no recipe.');
  return response.parsed_output;
}

// ---------------------------------------------------------------------------
// Sources

function detectSource(url: string): 'instagram' | 'tiktok' | 'web' {
  const host = new URL(url).hostname;
  if (/(^|\.)instagram\.com$/.test(host)) return 'instagram';
  if (/(^|\.)tiktok\.com$/.test(host)) return 'tiktok';
  return 'web';
}

const UA = 'Mozilla/5.0 (compatible; CookingMasterBot/1.0; recipe import)';

// Instagram only serves a post's caption and cover image (Open Graph tags)
// to link-preview crawlers; other clients get a login page.
const PREVIEW_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

async function fetchText(url: string, userAgent = UA): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': userAgent, 'Accept-Language': 'bg,en;q=0.8' }, redirect: 'follow' });
  if (!res.ok) throw new Error(`Could not open the link (${res.status}).`);
  return res.text();
}

function meta(html: string, prop: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i');
  const v = (html.match(re) ?? html.match(re2))?.[1];
  return v ? decodeEntities(v) : null;
}

/** Decodes the HTML entities that appear in meta tag values (image URLs carry &amp;). */
function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** schema.org Recipe from JSON-LD, if the page has one. */
function jsonLdRecipe(html: string): any | null {
  const blocks = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  for (const b of blocks) {
    try {
      const data = JSON.parse(b.trim());
      const stack = Array.isArray(data) ? [...data] : [data];
      while (stack.length) {
        const node = stack.shift();
        if (!node || typeof node !== 'object') continue;
        const type = node['@type'];
        if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) return node;
        if (node['@graph']) stack.push(...node['@graph']);
      }
    } catch {
      // ignore malformed blocks
    }
  }
  return null;
}

function pageText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|li|h\d|div)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
    .slice(0, 60_000);
}

function imageFromLd(ld: any): string | null {
  const img = ld?.image;
  if (!img) return null;
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return typeof img[0] === 'string' ? img[0] : img[0]?.url ?? null;
  return img.url ?? null;
}

interface Gathered {
  content: Content[];
  imageUrl: string | null;
  sourceUrl: string | null;
}

async function gatherWeb(url: string): Promise<Gathered> {
  const html = await fetchText(url);
  const ld = jsonLdRecipe(html);
  const imageUrl = imageFromLd(ld) ?? meta(html, 'og:image');
  const text = ld
    ? `Structured recipe data from the page (JSON-LD):\n${JSON.stringify(ld).slice(0, 40_000)}`
    : `Web page text:\n${pageText(html)}`;
  return { content: [{ type: 'text', text: `Source: ${url}\n\n${text}` }], imageUrl, sourceUrl: url };
}

/**
 * Instagram and TikTok have no public API for post content. A pluggable
 * fetching service (SOCIAL_FETCH_URL) returns caption, transcript and a
 * thumbnail. Without it we fall back to TikTok's public oEmbed and the page's
 * Open Graph description, which usually carry the caption.
 */
async function gatherSocial(url: string, kind: 'instagram' | 'tiktok'): Promise<Gathered> {
  const service = Deno.env.get('SOCIAL_FETCH_URL');
  let caption = '';
  let transcript = '';
  let imageUrl: string | null = null;

  if (service) {
    const res = await fetch(service, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SOCIAL_FETCH_KEY') ?? ''}` },
      body: JSON.stringify({ url }),
    });
    if (res.ok) {
      const d = await res.json();
      caption = d.caption ?? '';
      transcript = d.transcript ?? '';
      imageUrl = d.thumbnail_url ?? null;
    }
  }
  if (!caption && kind === 'tiktok') {
    const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
    if (res.ok) {
      const d = await res.json();
      caption = d.title ?? '';
      imageUrl ??= d.thumbnail_url ?? null;
    }
  }
  if (!caption || !imageUrl) {
    try {
      const html = await fetchText(url, kind === 'instagram' ? PREVIEW_UA : UA);
      if (!caption) caption = meta(html, 'og:description') ?? meta(html, 'description') ?? '';
      imageUrl ??= meta(html, 'og:image');
    } catch {
      // ignore; handled below
    }
  }
  if (!caption && !transcript) {
    throw new Error('Could not read this post. Try a screenshot of the recipe instead.');
  }
  const parts = [`Source: ${kind} post ${url}`, `Caption:\n${caption}`];
  if (transcript) parts.push(`Video transcript:\n${transcript}`);
  return { content: [{ type: 'text', text: parts.join('\n\n') }], imageUrl, sourceUrl: url };
}

async function gatherPhotos(admin: ReturnType<typeof adminClient>, userId: string, paths: string[]): Promise<Gathered> {
  const content: Content[] = [];
  for (const path of paths.slice(0, 8)) {
    if (!path.startsWith(`imports/${userId}/`)) throw new HttpError(403, 'Not your upload');
    const { data, error } = await admin.storage.from(BUCKET).download(path);
    if (error) throw error;
    const bytes = new Uint8Array(await data.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: btoa(bin) } });
  }
  content.push({ type: 'text', text: 'These photos show one recipe (possibly over several pages). Extract it.' });
  return { content, imageUrl: null, sourceUrl: null };
}

/** Keeps a copy of the post/page image so the review screen and the saved recipe have a photo. */
async function saveCover(admin: ReturnType<typeof adminClient>, userId: string, imageUrl: string): Promise<string | null> {
  try {
    const res = await fetch(imageUrl, { headers: { 'User-Agent': UA } });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? 'image/jpeg';
    if (!type.startsWith('image/')) return null;
    const path = `imports/${userId}/${crypto.randomUUID()}.jpg`;
    const { error } = await admin.storage.from(BUCKET).upload(path, await res.arrayBuffer(), { contentType: type });
    return error ? null : path;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------

async function run(jobId: string, userId: string, input: any) {
  const admin = adminClient();
  await admin.from('import_jobs').update({ status: 'running' }).eq('id', jobId);
  try {
    let gathered: Gathered;
    let source = input.source as string;
    if (source === 'photo') {
      gathered = await gatherPhotos(admin, userId, input.image_paths ?? []);
    } else if (source === 'text') {
      gathered = { content: [{ type: 'text', text: String(input.text).slice(0, 60_000) }], imageUrl: null, sourceUrl: null };
    } else {
      source = detectSource(input.url);
      gathered = source === 'web' ? await gatherWeb(input.url) : await gatherSocial(input.url, source as 'instagram' | 'tiktok');
    }

    const r = await extract(gathered.content);
    if (!r.is_recipe || (!r.ingredients.length && !r.steps.length)) {
      throw new Error('We couldn’t find a recipe there.');
    }

    const photos: string[] = [];
    // Photo imports: only keep a photo that shows the dish, not a page of text.
    const paths: string[] = source === 'photo' ? (input.image_paths ?? []).slice(0, 8) : [];
    if (r.dish_photo_index != null && paths[r.dish_photo_index]) photos.push(paths[r.dish_photo_index]);
    if (gathered.imageUrl) {
      const cover = await saveCover(admin, userId, gathered.imageUrl);
      if (cover) photos.push(cover);
    }

    const result = {
      title: r.title,
      description: r.description,
      servings: r.servings ?? 4,
      total_minutes: r.total_minutes,
      oven_temp_c: r.oven_temp_c,
      oven_mode: r.oven_mode,
      oven_minutes: r.oven_minutes,
      source_url: gathered.sourceUrl,
      source_type: source,
      ingredients: r.ingredients.map((i) => ({ ...i, normalized_name: '' })),
      steps: r.steps,
      notes: null,
      tags: r.tags,
      photos,
      language: r.language,
    };
    await admin.from('import_jobs').update({ status: 'done', result }).eq('id', jobId);
  } catch (e) {
    console.error('import failed', jobId, e);
    const message =
      e instanceof Anthropic.APIError
        ? e.status === 429 || (e.status ?? 500) >= 500
          ? 'The AI service is busy. Try again in a minute.'
          : 'We couldn’t read this. Try another photo or link.'
        : e instanceof Error
          ? e.message
          : 'Import failed';
    await admin.from('import_jobs').update({ status: 'failed', error: message }).eq('id', jobId);
  }
}

Deno.serve(
  handler(async (req) => {
    const user = await requireUser(req);
    const input = await req.json();
    const source = input?.source;
    if (source === 'photo') {
      if (!Array.isArray(input.image_paths) || !input.image_paths.length) throw new HttpError(400, 'image_paths required');
    } else if (source === 'text') {
      if (typeof input.text !== 'string' || input.text.trim().length < 20) throw new HttpError(400, 'text too short');
    } else if (['web', 'instagram', 'tiktok'].includes(source)) {
      try {
        const u = new URL(input.url);
        if (!/^https?:$/.test(u.protocol)) throw new Error();
      } catch {
        throw new HttpError(400, 'A valid link is required');
      }
    } else {
      throw new HttpError(400, 'Unknown source');
    }

    const admin = adminClient();

    // Simple fair-use cap: imports per user per day (AI cost).
    const limit = Number(Deno.env.get('IMPORTS_PER_DAY') ?? 30);
    const { count } = await admin
      .from('import_jobs')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('created_at', new Date(Date.now() - 86_400_000).toISOString());
    if ((count ?? 0) >= limit) throw new HttpError(429, 'Daily import limit reached. Try again tomorrow.');

    const jobSource = source === 'photo' || source === 'text' ? source : detectSource(input.url);
    const { data: job, error } = await admin
      .from('import_jobs')
      .insert({ user_id: user.id, source: jobSource, input })
      .select('id')
      .single();
    if (error) throw error;

    EdgeRuntime.waitUntil(run(job.id, user.id, input));
    return json({ job_id: job.id });
  }),
);
