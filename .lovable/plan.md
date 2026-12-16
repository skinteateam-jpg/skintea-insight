# Stage 2a: one shared post form

## What was confirmed by reading the code and data
- `product_post_items.verdict` is NOT NULL today; its CHECK lists the five ratings and already lets null through once NOT NULL is dropped.
- `product_posts` has no UPDATE policy, so a post's link owner cannot be changed after posting.
- `profiles.skin_type` has no constraint; the stored values are lowercase `oily, dry, combination, sensitive, normal` (`SKIN_TYPES` in `src/lib/opinionAggregate.ts`, written by the quiz).
- `LookTeaCard` already hides its product list when a post has no products.
- Backfill result for the 4 existing rows (all own posts, no link):

| Post | Products | Kind |
| --- | --- | --- |
| "Test test test" (ad35e901) | 3 makeup, 2 skincare | B1 |
| "Nude look (Test)" (68062f8d) | 8 makeup, 3 skincare, 1 typed | B1 |
| "Sunday breakfast makeup" (a3ec5634) | 7 makeup incl. crewneck, 1 skincare, 1 typed | B1 |
| "Just got it the girl Toner pad" (322c1725) | 1 skincare | C1 |

## Build steps
1. Migration (below), then changelog entry in `docs/db-changelog.md`.
2. Pure rules and their tests: `classifyPost`, link parsing, posting requirements, shelf filter.
3. `ComposeSheet`: remove the type picker, Skin Tea and Spill stages and their submit paths; the sheet opens on the shared form. Quote preview and "Replying to" box sit at the top. `post_type` is always written as `'look-tea'` with a comment that it is an internal value, never shown.
4. Form additions in this order: skin type line (only when the profile has none), quote preview, "Replying to", photos, link field + "This is mine / Someone else's", title, caption, "This is a tip" chip, products, hashtags.
5. Rating step: optional ratings and the line "Only rate what you've used yourself." for someone else's link.
6. Card and detail page: "Original on TikTok ›" line under the title; unrated products show no rating.
7. Checks: `bunx vitest run`, then the form at 390px with every write blocked (no post is created).

## Files
- `src/routes/tea-products.tsx`: `ComposeSheet` rewrite as above; delete `TagPicker`, `VerdictPicker`, `StepBuilder`, Loved / Watch out / When to use / How much fields, product hot-pick search and other helpers once nothing else uses them; `ProductPostCard` untouched. Post read gains `link_url, link_platform`. Insert writes `link_url, link_platform, link_owner, is_tip, kind`. Sheet title "Spill the tea", button "Post".
- `src/components/LookComposerParts.tsx`: rating step and picked list accept "ratings optional"; an unrated product on someone else's link shows "Not rated" instead of the red "Pick a verdict"; helper text no longer says a product is required.
- `src/components/LookTeaCard.tsx`: link line; `verdict` type becomes nullable, rating chip rendered only when set.
- `src/routes/tea-products.$postId.tsx`: post read gains the link columns.
- `src/lib/lookSlots.ts`: `lookMissingRequirement` and `lookRatingMissing` updated (rules below).
- `src/lib/shelfFromPost.ts`: pure `ratedShelfSources(items)` that drops unrated items before `addLookItemsToShelf`.
- New `src/lib/postKind.ts` (`classifyPost`, `POST_KINDS`, `showTipChip`), `src/lib/postLink.ts` (`parsePostLink`, `PLATFORM_LABEL`, `linkProblem`).
- Tests: new `src/test/postKind.test.ts`, `src/test/postLink.test.ts`; updated `lookSlots.test.ts`, `shelfFromPost.test.ts`.
- `AGENTS.md` (one rule: post kind comes only from `classifyPost`, link rules only from `postLink.ts`), `docs/db-changelog.md`, the Look Tea form memory file, new migration file, regenerated database types.

## Rules in code
- Posting needs: no upload in progress, a title, a supported link if the link field has text, an owner answer if there is a link, not (someone else's + X/Threads), and for own posts a rating on every product. No product and no photo are needed.
- Link: host must be instagram.com, tiktok.com, vm.tiktok.com, youtube.com, youtu.be, x.com, twitter.com, threads.net or threads.com (`www.`, `m.`, `mobile.` prefixes accepted), with a path. Stored as `https://`, no fragment, all query parameters removed except YouTube's `v`. Anything else: "This link isn't supported yet".
- Tip chip shows only for: no link owner "other", zero products, and neither trimmed title nor caption ends in "?". `is_tip` is saved true only when the chip is visible and on.
- Skin type line: five chips; a tap saves to the profile (update, or insert when no profile row exists), then the line disappears and the new post carries that skin type.
- Shelf: only rated products are passed on; "Just got it" handling unchanged.

## Migration `shared_post_form_2a` (idempotent)
```sql
ALTER TABLE public.product_posts ADD COLUMN IF NOT EXISTS link_url text;
ALTER TABLE public.product_posts ADD COLUMN IF NOT EXISTS link_platform text;
ALTER TABLE public.product_posts ADD COLUMN IF NOT EXISTS link_owner text;
ALTER TABLE public.product_posts ADD COLUMN IF NOT EXISTS is_tip boolean NOT NULL DEFAULT false;
ALTER TABLE public.product_posts ADD COLUMN IF NOT EXISTS kind text;

ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_link_platform_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_link_platform_check
  CHECK (link_platform IS NULL OR link_platform IN ('instagram','tiktok','youtube','x','threads'));
ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_link_owner_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_link_owner_check
  CHECK (link_owner IS NULL OR link_owner IN ('mine','other'));
ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_kind_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_kind_check
  CHECK (kind IS NULL OR kind IN ('quote','B1','C1','C2','C5','D1','D2'));
ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_link_complete_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_link_complete_check
  CHECK ((link_url IS NULL AND link_platform IS NULL AND link_owner IS NULL)
      OR (link_url ~ '^https://' AND char_length(link_url) <= 2000
          AND link_platform IS NOT NULL AND link_owner IS NOT NULL));
ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_link_other_platform_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_link_other_platform_check
  CHECK (NOT (link_owner = 'other' AND link_platform IN ('x','threads')));
ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_kind_quote_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_kind_quote_check
  CHECK (kind IS NULL OR ((kind = 'quote') = (link_owner IS NOT DISTINCT FROM 'other')));
ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_tip_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_tip_check
  CHECK (NOT is_tip OR link_owner IS DISTINCT FROM 'other');

ALTER TABLE public.product_post_items ALTER COLUMN verdict DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.enforce_item_verdict_rule() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.verdict IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.product_posts p WHERE p.id = NEW.post_id AND p.link_owner = 'other'
  ) THEN
    RAISE EXCEPTION 'A product needs a rating unless the post shares someone else''s link';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS product_post_items_verdict_rule ON public.product_post_items;
CREATE TRIGGER product_post_items_verdict_rule
  BEFORE INSERT OR UPDATE OF verdict, post_id ON public.product_post_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_item_verdict_rule();

UPDATE public.product_posts p SET kind = CASE
  WHEN EXISTS (SELECT 1 FROM public.product_post_items i LEFT JOIN public.products pr ON pr.id = i.product_id
               WHERE i.post_id = p.id AND ((pr.id IS NOT NULL AND pr.category NOT IN ('Skincare','Suncare'))
                                        OR (pr.id IS NULL AND i.slot IS DISTINCT FROM 'skin_prep'))) THEN 'B1'
  WHEN (SELECT count(*) FROM public.product_post_items i WHERE i.post_id = p.id) = 1 THEN 'C1'
  WHEN (SELECT count(*) FROM public.product_post_items i WHERE i.post_id = p.id) >= 2 THEN 'C2'
  WHEN btrim(coalesce(p.title,'')) ~ '\?$' OR btrim(p.body) ~ '\?$' THEN 'D1'
  ELSE 'D2' END
WHERE p.kind IS NULL AND p.post_type = 'look-tea' AND p.link_owner IS NULL;
```
"Own posts need a verdict" is enforced twice: in the form (`lookMissingRequirement`) and by the trigger, which refuses an unrated product unless its post is someone else's link. Dropping NOT NULL is a change the platform will ask you to confirm when it runs. The database can check that `quote` matches the link owner; B1/C1/C2 cannot be checked there because products are saved after the post.

## `classifyPost` test cases
Input: `{ linkOwner, products: [{ category, slot, verdict }], title, caption, isTip }`; written as an ordered rule list so C3, C4, B2, B3 and "C5 tried" slot in later.
- someone else's link, no products → quote; with makeup → quote; with a "?" title → quote; with tip on → quote
- own, 1 Lip → B1; own link "mine" + 1 Lip → B1; 1 Lip + 3 Skincare → B1; Body, Fragrance, Hair or Tools alone → B1
- own, 1 Skincare → C1; 1 Suncare → C1; 2 Skincare → C2; Skincare + Suncare → C2; "?" title with 1 Skincare → C1
- typed product under the Skincare slot → C1; typed product under another slot → B1
- no products: title "…?" → D1; caption "…?  " (trailing spaces) → D1; "?" in the middle only → D2; "?" + tip on → D1; tip on → C5; nothing → D2
- every result is one of the 7 allowed values; ratings (incl. null, "Just got it") never change the result today

Link tests: each accepted host incl. `vm.tiktok.com`, `youtu.be`, `/shorts/`, `www.`/`m.`; tracking parameters removed, YouTube `v` kept; `http` upgraded; rejected: other hosts, look-alikes (`instagram.com.evil.com`, `notx.com`), bare homepage, non-URLs; someone else's + X or Threads blocked, own X/Threads allowed.

## Unclear or conflicting, with what I will do unless you say otherwise
1. Two meanings of "quote": the existing Quote tea (quoting a Skintea post) stays as is; kind `quote` means only someone else's link. A post can be both.
2. Typed products have no category. I will count one under the Skincare slot as skincare and any other as makeup. Literal reading of your rule would make every typed product makeup.
3. Body, Fragrance, Hair and Tools count as makeup (B1) under your rule. Kept literally.
4. "Last time" in Add products reads the newest post; once posts can have no products that tab would go empty. I will make it read the newest post that has products. This is the only touch to Add products.
5. The product page has its own review form that also creates posts (no type, no kind). Not touched in 2a.
6. The feed's tag chips filter on a tag the shared form no longer sets, so new posts show only under "All" (already true for Look Tea).
7. A full-width "？" at the end is treated like "?".
8. Link plus photos on one post is allowed; both show.

## Optional ideas (not built unless asked)
- Skin Profile still reads the quiz result saved in the browser, so a skin type picked in the form may not show there. One shared rule for the signed-in skin type would fix it.
