# Project rules

- Cross-user aggregates over owner-private tables (for example save counts in `saved_posts`) are computed in a server function under `src/lib/*.functions.ts` with the admin client imported inside the handler; only the resulting ids/order leave it, never counts per user or who did what. Why: RLS hides those rows from browsers, and nothing may link a person to a save.
- Rule logic that decides what the app stores (for example `planShelfRows` in `src/lib/shelfFromPost.ts`) is a pure function with a vitest test in `src/test/`; run `bunx vitest run`. Why: route files cannot hold tests and the rules must stay checkable.
- Every schema change goes through the migration tool, is written idempotently, and gets a dated entry in `docs/db-changelog.md`. Why: the owner also applies changes by hand and needs one record.
- Toasts use `sonner`; `<Toaster />` is mounted once in `src/routes/__root.tsx`. Why: the template has no other toast system.
- Reaction and comment totals for Product Talk posts come from the `look_post_counts` RPC through `useLookSocial` in `src/lib/lookSocial.ts`; reaction rows are selectable only by their owner, and a total that has not loaded is `null`, never shown as 0. Why: totals are public, who reacted is not.
- The Look Tea slot list and its mapping to catalog `category` / `subcategory` values live only in `LOOK_SLOTS` in `src/lib/lookSlots.ts`; the composer, picker and product dropdown read it, and a slot key must also be allowed by the `product_post_items_slot_check` constraint. Why: one mapping to edit when the catalog gains categories.
- Look Tea dropdown catalog rows use one TanStack Link targeting the item's exact `product_id`; free-text rows remain noninteractive, and the dropdown never loads retailer data. Why: shade-specific navigation belongs to the row and shopping belongs on the product page.
- Hashtag suggestions and "Popular now" come from the `product_post_hashtags` RPC; an empty result renders nothing. Why: hashtags are never invented.

