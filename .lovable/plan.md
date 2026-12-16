# Stage 2a: one shared post form

## What was confirmed by reading the code and data
- `product_post_items.verdict` is NOT NULL today; its CHECK lists the five ratings and already lets null through once NOT NULL is dropped.
- `product_posts` has no UPDATE policy, so a post's link owner cannot be changed after posting.
- `profiles.skin_type` values are lowercase `oily, dry, combination, sensitive, normal` (`SKIN_TYPES` in `src/lib/opinionAggregate.ts`).
- Backfill result for the 4 existing rows (all own posts, no link):

| Post | Products | Kind |
| --- | --- | --- |
| "Test test test" (ad35e901) | 3 Makeup, 2 Skincare | B1 |
| "Nude look (Test)" (68062f8d) | 8 Makeup, 3 Skincare, 1 typed under Brows (Makeup) | B1 |
| "Sunday breakfast makeup" (a3ec5634) | 5 Makeup, 1 Skincare, 1 typed under Brows (Makeup), 2 Goods | B1 |
| "Just got it the girl Toner pad" (322c1725) | 1 Skincare | C1 |

Re-checked with the department rule: same result for all four.

## Build steps
1. Migration (below), then the changelog entry.
2. Pure rules and their tests.
3. `ComposeSheet`: remove the type picker, Skin Tea and Spill stages and their submit paths; the sheet opens on the shared form. `post_type` is always written as `'look-tea'` with a comment that it is an internal value, never shown.
4. Form order: skin type line (only when the profile has none), quote preview, "Replying to", photos, link field + "This is mine / Someone else's", title, caption, "This is a tip" chip, products, hashtags.
5. Rating step: optional ratings and the line "Only rate what you've used yourself." for someone else's link.
6. Card and detail page: "Original on TikTok ›" under the title, opening in a new tab; unrated products show no rating.
7. Checks: `bunx vitest run`, then the form at 390px with every write blocked (no post created).

## Files
- `src/routes/tea-products.tsx`: `ComposeSheet` rewrite as above; delete `TagPicker`, `VerdictPicker`, `StepBuilder`, the Loved / Watch out / When to use / How much fields and helpers nothing else uses; `ProductPostCard` untouched. Reads the link columns, writes the five new columns. Sheet title "Spill the tea", button "Post".
- `src/components/LookComposerParts.tsx`: rating step and picked list accept "ratings optional"; an unrated product on someone else's link shows "Not rated" instead of the red "Pick a verdict"; helper text no longer says a product is required.
- `src/components/LookTeaCard.tsx`: link line; `verdict` becomes nullable, rating shown only when set.
- `src/routes/tea-products.$postId.tsx`: reads the link columns.
- `src/lib/lookSlots.ts`: `lookMissingRequirement` and `lookRatingMissing` updated (rules below).
- `src/lib/shelfFromPost.ts`: pure `ratedShelfSources(items)` dropping unrated items.
- New `src/lib/productDepartments.ts`: `departmentOf(category, subcategory)` and `departmentOfTyped(slot)`; `KNOWN_PRODUCT_CATEGORIES` lists the 10 catalog categories. Makeup: Lip, Base Makeup, Cheek & Contour, Eye Makeup, Nails. Skincare: Skincare, Suncare. Bath & Body: Body. Fragrance: Fragrance. Hair: Hair. Tools & Brushes: Device, and Goods only in its tool subcategories (Brush, Sponge, Makeup Tool, Spatula, Skincare Tool). Anything else, other Goods included: Other. Typed products: Skincare slot → Skincare; Base, Cheeks, Eyes, Brows, Lips, Setting → Makeup; Tools → Tools & Brushes; Other or no slot → Other. No catalog value is renamed.
- New `src/lib/postKind.ts` (`classifyPost`, `POST_KINDS`, `showTipChip`), `src/lib/postLink.ts` (`parsePostLink`, `PLATFORM_LABEL`, `linkProblem`).
- Tests: new `src/test/productDepartments.test.ts`, `src/test/postKind.test.ts`, `src/test/postLink.test.ts`; updated `lookSlots.test.ts`, `shelfFromPost.test.ts`.
- `AGENTS.md` (kind only from `classifyPost`, link rules only from `postLink.ts`; "a new products.category must be added to productDepartments.ts"), `docs/db-changelog.md`, the Look Tea form memory file, the migration file, regenerated database types.

## Rules in code
- Posting needs: no upload in progress, a title, a supported link if the link field has text, an owner answer if there is a link, not (someone else's + X/Threads), and for own posts a rating on every product. No product and no photo are needed.
- Link: host must be instagram.com, tiktok.com, vm.tiktok.com, youtube.com, youtu.be, x.com, twitter.com, threads.net or threads.com (`www.`, `m.`, `mobile.` prefixes accepted), with a path. Stored as `https://`, no fragment, all query parameters removed except YouTube's `v`. Anything else: "This link isn't supported yet".
- Tip chip shows only for: no link owner "other", zero products, and neither trimmed title nor caption ends in "?". `is_tip` is saved true only when the chip is visible and on.
- Skin type line: five chips; a tap saves to the profile, the line disappears and the new post carries that skin type.
- Shelf: only rated products are passed on.

## Migration `shared_post_form_2a` (idempotent)
```sql
ALTER TABLE public.product_posts
  ADD COLUMN IF NOT EXISTS link_url text,
  ADD COLUMN IF NOT EXISTS link_platform text,
  ADD COLUMN IF NOT EXISTS link_owner text,
  ADD COLUMN IF NOT EXISTS is_tip boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS kind text;

ALTER TABLE public.product_posts
  DROP CONSTRAINT IF EXISTS product_posts_link_platform_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_owner_check,
  DROP CONSTRAINT IF EXISTS product_posts_kind_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_complete_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_other_platform_check,
  DROP CONSTRAINT IF EXISTS product_posts_kind_quote_check,
  DROP CONSTRAINT IF EXISTS product_posts_tip_check;
ALTER TABLE public.product_posts
  ADD CONSTRAINT product_posts_link_platform_check
    CHECK (link_platform IS NULL OR link_platform IN ('instagram','tiktok','youtube','x','threads')),
  ADD CONSTRAINT product_posts_link_owner_check
    CHECK (link_owner IS NULL OR link_owner IN ('mine','other')),
  ADD CONSTRAINT product_posts_kind_check
    CHECK (kind IS NULL OR kind IN ('quote','B1','C1','C2','C5','D1','D2')),
  ADD CONSTRAINT product_posts_link_complete_check
    CHECK ((link_url IS NULL AND link_platform IS NULL AND link_owner IS NULL)
        OR (link_url ~ '^https://' AND char_length(link_url) <= 2000
            AND link_platform IS NOT NULL AND link_owner IS NOT NULL)),
  ADD CONSTRAINT product_posts_link_other_platform_check
    CHECK (NOT (link_owner = 'other' AND link_platform IN ('x','threads'))),
  ADD CONSTRAINT product_posts_kind_quote_check
    CHECK (kind IS NULL OR ((kind = 'quote') = (link_owner IS NOT DISTINCT FROM 'other'))),
  ADD CONSTRAINT product_posts_tip_check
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
               WHERE i.post_id = p.id AND (pr.category IN ('Lip','Base Makeup','Cheek & Contour','Eye Makeup','Nails')
                 OR (pr.id IS NULL AND i.slot IN ('base','cheeks','eyes','brows','lips','setting')))) THEN 'B1'
  WHEN (SELECT count(*) FROM public.product_post_items i WHERE i.post_id = p.id) = 1 THEN 'C1'
  WHEN (SELECT count(*) FROM public.product_post_items i WHERE i.post_id = p.id) >= 2 THEN 'C2'
  WHEN btrim(coalesce(p.title,'')) ~ '[?？]$' OR btrim(p.body) ~ '[?？]$' THEN 'D1'
  ELSE 'D2' END
WHERE p.kind IS NULL AND p.post_type = 'look-tea' AND p.link_owner IS NULL;
```
Own posts need a verdict: enforced in the form (`lookMissingRequirement`) and by the trigger, which refuses an unrated product unless its post is someone else's link. Dropping NOT NULL may ask for your confirmation when it runs. The database checks that `quote` matches the link owner; B1/C1/C2 cannot be checked there because products are saved after the post.

## `classifyPost` test cases
Input: `{ linkOwner, products: [{ category, slot, verdict }], title, caption, isTip }`; written as an ordered rule list so C3, C4, B2, B3 and "C5 tried" slot in later.
- someone else's link: no products, with makeup, with a "?" title → quote
- own, 1 Lip → B1; own link "mine" + 1 Lip → B1; Lip + 3 Skincare → B1; Lip + Body → B1
- own, no Makeup: 1 Skincare → C1; 1 Suncare → C1; Body alone → C1; Device alone → C1; unknown category alone → C1; Fragrance + Body → C2; Skincare + Suncare → C2; "?" title with 1 Skincare → C1
- typed product: Skincare slot → C1; Brows slot → B1; Tools or Other slot → C1
- no products: title "…?" → D1; caption "…?  " (trailing spaces) → D1; "?" in the middle only → D2; "?" + tip on → D1; tip on → C5; nothing → D2
- ratings (incl. null, "Just got it") never change the result today

Department tests: every entry of `KNOWN_PRODUCT_CATEGORIES`, every category named in `LOOK_SLOTS` and Hair must have a department other than Other (Goods: tool subcategories only), so a category added without a department fails the test; an unknown category → Other, never Makeup.

Link tests: every accepted host incl. `vm.tiktok.com`, `youtu.be`, `/shorts/`, `www.`/`m.`; tracking parameters removed, YouTube `v` kept; rejected: other hosts, look-alikes (`instagram.com.evil.com`, `notx.com`), bare homepage, non-URLs; someone else's X or Threads blocked, own allowed.

## Unclear or conflicting, with what I will do unless you say otherwise
1. Two meanings of "quote": the existing Quote tea (quoting a Skintea post) stays as is; kind `quote` means only someone else's link. A post can be both.
2. Goods is not fully excluded today: its tool subcategories (brushes, sponges, tools) are pickable under Tools. They map to Tools & Brushes; all other Goods stay unpickable and, on older posts, count as Other.
3. The unit test cannot read the live catalog, so it checks the category list kept in code; the AGENTS.md line covers a category added only in the database.
4. "Last time" in Add products reads the newest post; once posts can have no products that tab would go empty. I will make it read the newest post that has products. This is the only touch to Add products.
5. The product page's own review form also creates posts (no type, no kind). Not touched in 2a.
6. The feed's tag chips filter on a tag the shared form does not set, so new posts show only under "All" (as Look Tea does today).
7. A full-width "？" at the end is treated like "?".

## Optional ideas (not built unless asked)
- Skin Profile still reads the quiz result saved in the browser, so a skin type picked in the form may not show there. One shared rule for the signed-in skin type would fix it.
