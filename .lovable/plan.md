# Stage 2b: links shown as real media

## What I tested from this workspace (not the published server)
The published app runs on a different network than this workspace, so none of the results below are proof for production. They can only be confirmed there after a publish, which I will not do.

| Check | Result here |
| --- | --- |
| YouTube oEmbed (watch, youtu.be, shorts) | Works: title, author, `i.ytimg.com` thumbnail. A missing video answers 400, not 404. |
| TikTok oEmbed | Answers 200 but with no thumbnail, author or title for three public videos, and the same 200 for a made-up id. Not usable here for covers or for "removed". |
| TikTok video page read as a link-preview crawler | Works: `og:image` on `tiktokcdn-eu.com` and `og:title`. A made-up id returns a generic TikTok image and title. |
| Instagram page `og:image` / `og:title` | Worked for one public post when read as a link-preview crawler (image on `cdninstagram.com`, downloaded as JPEG). A plain browser-style read returned no tags. A made-up post returned 200 with no tags. |
| `vm.tiktok.com` short links | Not tested: I have no real short link. |
| Daily schedule | The database has no scheduler installed today. |

So: YouTube is solid. TikTok and Instagram covers depend on page reads that worked here but may be refused from the published server; I cannot verify that and do not claim it. When a cover cannot be read, the post still saves and the card falls back as described below.

## How it works
1. The post saves exactly as today. Then the browser calls a server function that fetches the link details for that post; a failure changes nothing visible.
2. Details per platform, in order: oEmbed, then the page's `og:` tags when oEmbed gives no thumbnail (TikTok, Instagram). `vm.tiktok.com` is resolved by following redirects on the server (TikTok hosts only, at most 3 hops) and the full address replaces the short one.
3. The cover is downloaded on the server (https only; hosts `tiktokcdn*.com`, `i.ytimg.com`, `cdninstagram.com`, `fbcdn.net`; image content type; 5 MB cap) and saved to `social-thumbnails` as `posts/<post id>.jpg`.
4. A daily check re-reads each link, retries posts whose details are still missing, updates the status, and deletes covers of removed originals and of deleted posts.
5. When a player reports an error in the browser, the browser only asks the server to re-check that post; the server decides.

## Status rules (pure, tested)
- `removed`: oEmbed answers 404, 401 or 403; YouTube also 400.
- `ok`: details were read.
- `unknown`: anything else (timeouts, 200 without details, blocks). An `unknown` link keeps its cover and is never treated as removed.
- Consequence to accept: with TikTok's and Instagram's current answers, a removed TikTok or Instagram original may stay `unknown` instead of `removed`. I will not mark a post removed on a guess.

## Card rules (pure `postMediaLayout`, tested)
- Own link only, cover present: cover as main media with a play mark, same 4:5 size as photos.
- Own photos + own link: photos first, video as the last slide.
- Own X or Threads link: photos if any, else the text tile, plus a small "from X ›" / "from Threads ›" link.
- Someone else's link: poster, skin type, title, caption; then a bordered box with cover, play mark, "@author · Platform" and the original title. Products heading "In this video" ("In this post" for an Instagram `/p/` link); a rated product shows the rating.
- Instagram without a cover: Instagram's official embed in the media area.
- Removed: own post shows own photos, else the text tile; someone else's shows the text tile with "Original post was removed". No cover, no player. Title, caption, products, ratings and order unchanged.
- The "Original on <Platform> ›" line is replaced by a small "Open on <Platform> ›" link under the media.
- Thumbnails in grids (product page looks, related looks, Saved Looks): own photo first, else the cover, else the text tile. Never a player.

## Playback
- TikTok: `https://www.tiktok.com/player/v1/<id>` with autoplay and muted. YouTube Shorts: embed with `autoplay=1&mute=1`.
- Only on the feed and the detail page, only while at least 60% on screen, one at a time (one shared IntersectionObserver controller; the most visible video plays, the others show their cover).
- YouTube long videos and Instagram: tap the cover to load the player.
- `prefers-reduced-motion`: never autoplay; tap to load.

## Schedule (proposal)
- New route `/api/public/check-post-links`, protected exactly like `cache-social-thumbnail`: `x-skintea-pipeline-key` compared with `SKINTEA_PIPELINE_KEY` in constant time. It handles at most 50 links per call, oldest check first.
- Option A (recommended): your existing pipeline, which already calls `cache-social-thumbnail` with that key, calls this route once a day. No new scheduler, no database cost.
- Option B: a once-a-day managed schedule in Lovable Cloud (1 run per day). It needs the scheduler turned on in the database and the route to exist on the published site, so it can only start after you publish.
- I will build the route and leave the schedule off until you pick A or B.

## Migration `shared_post_form_2b` (idempotent)
```sql
ALTER TABLE public.product_posts
  ADD COLUMN IF NOT EXISTS link_author text,
  ADD COLUMN IF NOT EXISTS link_title text,
  ADD COLUMN IF NOT EXISTS link_cover_path text,
  ADD COLUMN IF NOT EXISTS link_is_short boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS link_status text,
  ADD COLUMN IF NOT EXISTS link_checked_at timestamptz;

ALTER TABLE public.product_posts
  DROP CONSTRAINT IF EXISTS product_posts_link_status_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_cover_path_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_details_check;
ALTER TABLE public.product_posts
  ADD CONSTRAINT product_posts_link_status_check
    CHECK (link_status IS NULL OR link_status IN ('ok','removed','unknown')),
  ADD CONSTRAINT product_posts_link_cover_path_check
    CHECK (link_cover_path IS NULL OR link_cover_path = 'posts/' || id::text || '.jpg'),
  ADD CONSTRAINT product_posts_link_details_check
    CHECK (link_url IS NOT NULL OR (link_author IS NULL AND link_title IS NULL
      AND link_cover_path IS NULL AND link_status IS NULL AND NOT link_is_short));

CREATE INDEX IF NOT EXISTS product_posts_link_check_idx
  ON public.product_posts (link_checked_at NULLS FIRST) WHERE link_url IS NOT NULL;

-- Link details are written only by the server. A new post always starts without them.
CREATE OR REPLACE FUNCTION public.product_posts_reset_link_details() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  NEW.link_author := NULL;
  NEW.link_title := NULL;
  NEW.link_cover_path := NULL;
  NEW.link_is_short := false;
  NEW.link_checked_at := NULL;
  NEW.link_status := CASE WHEN NEW.link_url IS NULL THEN NULL ELSE 'unknown' END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS product_posts_reset_link_details ON public.product_posts;
CREATE TRIGGER product_posts_reset_link_details BEFORE INSERT ON public.product_posts
  FOR EACH ROW EXECUTE FUNCTION public.product_posts_reset_link_details();
```
No existing post has a link, so there is no backfill. Members still cannot edit posts; only the server writes these columns.

## Files
- `src/lib/postLink.ts`: `linkMediaRef(url, platform)` giving the video or post id, Shorts flag and Instagram `/p/` vs `/reel/`.
- New `src/lib/postMedia.ts`: `postMediaLayout`, `linkStatusFromCheck`, cover address, thumbnail choice.
- New `src/lib/postLinkMeta.server.ts`: oEmbed and `og:` reads, short-link resolving, cover download and delete, status decision.
- New `src/lib/postLinks.functions.ts`: `fetchPostLinkDetails` (signed-in author only) and `recheckPostLink` (anyone; post id only; skipped if checked in the last 10 minutes).
- New `src/routes/api/public/check-post-links.ts`.
- New `src/components/LookLinkMedia.tsx` (cover with play mark, players, quote box) and `src/lib/videoAutoplay.ts`.
- `src/components/LookTeaCard.tsx`, `src/routes/tea-products.tsx`, `src/routes/tea-products.$postId.tsx`: read the new columns, new layout, call the fetch after posting.
- `src/lib/lookThumbnails.ts`, `src/lib/looks.server.ts`, `src/lib/userPosts.ts`, `src/routes/product-detail.$id.tsx`, `src/routes/skin-profile.tsx`: cover as thumbnail.
- Tests: `postLink.test.ts` (TikTok, YouTube watch / youtu.be / shorts, Instagram `/p/` and `/reel/`, X and Threads give none), new `postMedia.test.ts` (every layout rule and removed rule above, grid thumbnail choice), new `postLinkMeta.test.ts` (status from 200 / 400 / 401 / 403 / 404 / timeout per platform, cover host allowlist incl. look-alike hosts, redirect allowlist), `lookThumbnails.test.ts`.
- `AGENTS.md`, `docs/db-changelog.md`, the Look Tea form memory file, regenerated database types.

## Checks after building
Unit tests; real fetches for one YouTube, one TikTok and one Instagram link run from the preview server without saving a post; cards at 390px with browser-only stand-ins for each layout and for the removed state. No test post is created, so the save-then-fetch chain and Storage upload will stay unexercised unless you post a real one.

## Unclear or conflicting, with what I will do
1. Spec says TikTok oEmbed gives the thumbnail; here it does not. I add the page-read fallback and report after building which one answered.
2. "404 / 401 / 403 means removed" does not cover YouTube's 400 for a missing video; I add 400 for YouTube only.
3. Browsers cannot see errors inside a cross-site player except through the messages the player sends. YouTube sends them. TikTok's are to be confirmed during the build. Instagram sends none, so Instagram relies on the daily check.
4. Instagram's embed has its own height; in the 4:5 media box it may be cropped. I will show it at 4:5 and report how it looks.
5. YouTube covers are landscape, also for Shorts; they are cropped to 4:5 like a photo.
6. Number pins stay on photos only; a video slide has none.
7. Deleting a post leaves its cover file until the daily check removes it.
