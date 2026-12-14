# Shared post form, stage 1 (Look Tea)

Preview only. Nothing is published, no test posts or accounts, no existing rows changed.

## What was confirmed by reading the code and database

- The slot label "Skin prep" comes from one place (`LOOK_SLOTS` in `src/lib/lookSlots.ts`); composer, picker, rating step, card and detail page all read it.
- `product_post_items.verdict` has a CHECK allowing only the four current verdicts, so "Just got it" needs a migration. There is no `how_long` column. Table-level permissions already cover a new column.
- `product_posts` has no rule requiring a photo; only `lookMissingRequirement` and the "required" label on the photo field enforce it. All existing looks have a photo.
- No verdict count or percentage exists anywhere today: no database function or view reads `product_post_items.verdict`, and the product page and Fresh Tea only print a verdict as a chip. The four existing skin_prep rows are Eye Care, Mist, Serum, Toner (no primer), so the primer move touches no stored row.
- The feed card and the detail page are the same component (`LookTeaCard`, `feed` / `full`). Its title is currently below the photo in the sans font.
- The reminder shows today whenever a look has at least 1 product.

## Changes

1. **Label "Skincare"**: change the label of the `skin_prep` slot in `LOOK_SLOTS`; the stored key stays `skin_prep`. Update comments and tests that say "Skin prep". Slot order unchanged.
2. **Primer to Base**: `skin_prep` maps Skincare + Suncare only; `base` maps Base Makeup / Primer, Foundation, Concealer. `slotForProduct`, the browse view and search scoping follow automatically.
3. **Skincare step order**: new pure `SKINCARE_STEP_ORDER` and `sortSkincareSteps(items, subcategoryOf)` in `lookSlots.ts` (stable sort; unknown or null subcategory, typed products and Body Sunscreen go last in added order). Used inside the Skincare slot only by:
   - `groupPicksByStep` (All tab),
   - `orderBySlot` (rating step, form list, and the stored position / photo pin numbers of new posts),
   - `groupItemsBySlot` (detail page list) and the feed card's thumbnail strip.
   The card query adds `category, subcategory` to the joined product so older posts sort too. Stored positions of existing posts are not rewritten; their photo pin numbers stay as posted.
4. **Title above the photo** (`LookTeaCard`, both variants): author row, then title in `Georgia, serif`, then photo, icon row, caption, hashtags, products, comments.
5. **Photo optional**:
   - `lookMissingRequirement` drops "Add a photo" (still waits for an upload in progress; title and at least one product stay required).
   - Photo field label on the Look Tea form reads "optional"; posting with no photo saves an empty photo list.
   - With no photo, `LookTeaCard` shows a text tile in the photo's place: background #FFFCF8, 1px #E8DDD4 border, the title in Georgia, centred. The separate title line above is not repeated for these posts, so the title appears once.
   - Photo pins stay hidden without a photo (already the case).
6. **"Just got it"** (Look Tea items only; Skin Tea and the product page form keep their four):
   - Fifth entry in `LOOK_VERDICTS`, fifth chip in the rating step and the form's item editor, neutral colour.
   - Shelf: `shelfStatusForVerdict` already sends everything except "Wouldn't repurchase" to Using; comment and test make "Just got it" explicit.
   - New `src/lib/lookVerdicts.ts` holds the verdict list, `NOT_YET_USED_VERDICTS = ["Just got it"]` and `isCountedVerdict(verdict)`; `LookComposerParts`, `LookTeaCard`, `tea-products.tsx` (`PRODUCT_VERDICTS` / `NEGATIVE_VERDICTS`) and `product-detail.$id.tsx` import from it instead of repeating strings.
7. **"How long"**: `howLong` on the draft item; in the rating step a small "+ How long" link per product opens one row of chips (First try / 2 weeks / 1 month / 3+ months / Used it up); tapping the chosen chip clears it; once set the link shows the value. Saved to `product_post_items.how_long`. Card strip and detail list show "Would buy again · 3+ months" only when set; the form's picked list shows it too.
8. **Reminder**: new pure `lookReminderSteps(items)` returns nothing below 2 products, otherwise the empty steps as today; `LookPickedList` uses it.

## Files

- `src/lib/lookSlots.ts` (label, primer mapping, skincare order, requirement, reminder, `howLong` on the draft type)
- `src/lib/lookVerdicts.ts` (new)
- `src/lib/shelfFromPost.ts` (comment only)
- `src/components/LookComposerParts.tsx` (fifth verdict, How long chips, reminder, ordering in All tab and rating step)
- `src/components/LookTeaCard.tsx` (title position and font, text tile, how long, ordering, item columns and types)
- `src/routes/tea-products.tsx` (photo optional label and submit, `how_long` in the insert, shared verdict constants)
- `src/routes/product-detail.$id.tsx` (shared verdict constants only; no behaviour change)
- `src/test/lookSlots.test.ts`, `src/test/shelfFromPost.test.ts`, `src/test/lookVerdicts.test.ts` (new)
- `docs/db-changelog.md`, `AGENTS.md` (one rule: verdict vocabulary and `isCountedVerdict` live in `lookVerdicts.ts`), the Look Tea form and shelf notes in project memory
- `src/integrations/supabase/types.ts` is regenerated by the migration tool, not edited by hand

`src/routes/tea-products.$postId.tsx` needs no edit (it renders `LookTeaCard`).

## Migration (one, idempotent): `look_tea_just_got_it_how_long`

```sql
ALTER TABLE public.product_post_items DROP CONSTRAINT IF EXISTS product_post_items_verdict_check;
ALTER TABLE public.product_post_items ADD CONSTRAINT product_post_items_verdict_check
  CHECK (verdict = ANY (ARRAY['Repurchased','Would buy again','On the fence','Wouldn''t repurchase','Just got it']));

ALTER TABLE public.product_post_items ADD COLUMN IF NOT EXISTS how_long text;
ALTER TABLE public.product_post_items DROP CONSTRAINT IF EXISTS product_post_items_how_long_check;
ALTER TABLE public.product_post_items ADD CONSTRAINT product_post_items_how_long_check
  CHECK (how_long IS NULL OR how_long = ANY (ARRAY['First try','2 weeks','1 month','3+ months','Used it up']));
```

No existing row is changed; all 26 current items satisfy the widened verdict rule and get `how_long` NULL. The slot constraint is untouched (`skin_prep` stays). After applying: read the two constraints and the column back from the database.

## Tests (`bunx vitest run`)

- lookSlots: label is "Skincare" with key `skin_prep`; Primer is `base` (`slotForProduct`, `slotMatchesProduct`); skincare order for all 13 subcategories; unknown / null / typed last in added order; other slots keep added order; `groupPicksByStep`, `orderBySlot`, `groupItemsBySlot` apply it only to Skincare.
- `lookMissingRequirement`: no photo is fine; uploading, missing title, no product and missing verdict still block.
- `lookReminderSteps`: 0 and 1 product give nothing; 2+ give the empty steps; Tools and Other never listed.
- `shelfStatusForVerdict("Just got it")` is Using; `planShelfRows` gives status null.
- lookVerdicts: `isCountedVerdict` is false for "Just got it" and true for the other four; the five values match the migration list.

## How "Just got it" is kept out of every count

1. Today's state, re-checked after the change: a search of all code for verdict tallies and a database read of every function and view for `product_post_items` / `verdict` (currently none).
2. `isCountedVerdict` is the single gate, with a test; the AGENTS.md rule and the shelf memory say any future verdict count or percentage must filter through it (next to the existing PR exclusion rule).
3. `verdictStamp` and the Skin Tea / product page pickers keep four options, so "Just got it" cannot be written to `product_posts.verdict`.

## Checks in the preview at 390px (signed in, all writes blocked, no post created)

Skincare label in form, All tab, rating step and detail list; primer found under Base; skincare order in All tab and rating step; fifth verdict chip; How long open, pick, clear; reminder absent with 1 product and present with 2; Post enabled without a photo; title above the photo on the feed and on an existing look's page. The no-photo tile and the "· 3+ months" line have no real post to show them, so they are checked with read-only stand-ins in the browser only and reported as such.

## Optional ideas (not built unless asked)

- "How long" also editable from the form's item editor, not only the rating step.
- The same cream text tile in "Looks with this product" on the product page (it already falls back to the title) and in "More looks with these products" (no-photo looks get no tile there today).
