# Database changelog

Every session that changes the database appends an entry here: schema, SQL functions,
views, constraints, grants, or row deletions. Newest entries at the bottom of each day.

Each entry records **what changed**, **why**, **who** (which session or person), and, for row
deletions, **the exact session_ids (or row ids) deleted**. If you did not create a row, do not
delete it: write it down here and ask.

## Standing rules

1. Never delete rows belonging to a session you did not create.
2. Never change a `lead_*` SQL function or the `lead_funnel_daily` view from the app side.
   Report the needed change instead.

Why these exist: on 2026-09-14 two sessions independently "fixed" each other's correct
behaviour, and one session wiped rows another session was investigating.

## Entry template

```
### YYYY-MM-DD HH:MM UTC — short title
- Who: <person / session description>
- What: <schema / function / view / constraint / rows>
- Why: <reason>
- Deleted session_ids: <list, or "none">
```

---

## 2026-09-14

Backfilled at the end of the day from the task lists and DATABASE STATE notes the owner wrote,
plus what the app session observed with SELECT queries. Where a time was not recorded it says so.
Nothing below was reconstructed from memory without a source.

### (time not recorded) — lead capture tables and RPCs created
- Who: owner
- What: tables `leads`, `lead_events`, `lead_treatments` (RLS on, zero policies, all table grants
  revoked from anon and authenticated); RPCs `lead_upsert` and `lead_event_add` as the only write
  path; `consultation_clicks.lead_id` (nullable, FK to `leads`, ON DELETE SET NULL); view
  `lead_funnel_daily`; `treatments.slug` and `category` filled on all 17 rows.
- Why: lead-capture instrumentation.
- Deleted session_ids: none

### (time not recorded) — quiz_response_save
- Who: owner
- What: RPC `quiz_response_save` (calls `lead_upsert`, inserts `quiz_responses`, fires `quiz_completed`).
- Why: quiz rewrite (7-question flow).
- Deleted session_ids: none

### (time not recorded, between 07:45 and 18:26 UTC) — lead rules, constraints, fabricated data removed, test rows deleted
- Who: owner
- What:
  - `treatments.majority_pct`, `results_pct`, `minority_opinion` set to NULL on all 17 rows.
  - `lead_event_add`: `clinic_view` promotes to stage 1 only when the lead has viewed 2+ distinct
    clinics or already has a `field_set` event.
  - `leads.intent_stage_version` default changed to 2.
  - CHECK constraints on `leads`: `session_id` 16–64 chars, `zip` `^[0-9]{5}$`, `skin_type` in
    (oily, dry, combination, sensitive, normal), `email` format and length ≤ 254.
  - The older `lead_upsert` overload (without `p_treatment_ids`) no longer exists.
  - Rows deleted: all test `leads`, `lead_events`, `quiz_responses`, `consultation_clicks`.
- Why: the five non-NULL treatment percentages had 0 reviews behind them; single clinic page loads
  (crawlers) were inflating stage 1; invalid values were being stored silently.
- Deleted session_ids: not recorded by the owner. Sessions known (by SELECT) to exist shortly before:
  `1188eebf-827b-4a42-ae7a-4839b70c4f6b`, `278c9dfe-7ca0-45aa-abd5-1d1405bbe9db`,
  `dcf0cee1-6b8a-41d5-908d-de50cbd68eba`.

### 18:58 UTC — storage object deleted
- Who: another app session (Lovable agent, on request)
- What: `clinic-submissions/pending/e21416bf-b9ca-4a32-b364-3d58de0b7d6f/01-test-pixel.png` (70 bytes)
  removed through the Storage API; bucket left with 0 objects.
- Why: leftover automated test file whose database row was already deleted.
- Deleted session_ids: none (storage object only)

### shortly after 19:31 UTC (exact time not recorded) — lead-instrumentation walkthrough test rows deleted
- Who: app session (lead instrumentation pass 2)
- What: guarded delete (count-checked, clicks first) of 4 leads, 29 lead_events, 2 quiz_responses,
  2 lead_treatments, 1 consultation_click.
- Why: rows created by that session's own UI walkthrough.
- Deleted session_ids: `4acff35d-b523-46f1-87eb-ef26194693e8`, `b9427a01-ab8a-42ad-9b2f-ff1a626ca9ef`,
  `2e44cec7-307f-49eb-8024-475057282e75`, `393407ac-1567-4769-b61d-3c00399e683d`

### (time not recorded, after 19:31 and before 20:17 UTC) — 22 stage-0 leads removed
- Who: not recorded
- What: 22 stage-0 leads, each a single `clinic_view`, created 18:58–19:26 UTC by a repeated fresh-context
  page load (very likely an image-verification loop). They were present at 19:31 UTC and gone by the
  next check. This entry exists because the deletion was not logged.
- Why: not recorded
- Deleted session_ids (as observed at 19:31 UTC): `0fa7304b-ea65-4d18-bd68-646b904b698f`,
  `022907fc-6f3e-47c1-843b-ed8c3d136250`, `41325a70-9203-44f6-a637-849b1aa5a241`,
  `02647fac-ed14-4eb3-963b-ad047638f5d7`, `c5787269-8f38-4c52-8c40-ddd55b6ef9ff`,
  `7a99c86c-16b5-4701-adf5-40ddb0df809b`, `a6b50f24-e79c-4bfa-b72c-b759383352b0`,
  `64300cf1-6c76-4f2e-8b2e-f15367e8c5e3`, `e467e1d6-9e13-4534-b55a-e9bc2bb3464a`,
  `f3efbe39-46da-4a3a-8aa1-9adf633781c4`, `2325e2ab-7f34-472d-bcb5-0a6b003738ae`,
  `a0e8f3ff-6dfe-4d28-90e4-fae1fd70782b`, `d7179ab1-d6e6-48a6-a733-eea0f3bd7cc4`,
  `9b9b63c7-279f-4e1a-b1fd-41170c20581f`, `9e27e2a3-959a-45b2-8ae8-98d9c495cf27`,
  `d4e922b8-7601-4503-8900-ad10d7d97ce5`, `ae14ca34-7d71-4b9b-99ad-aebc48de257a`,
  `5e753b93-6de1-4704-a141-6621f731e6f1`, `6abf29e9-97a0-44f4-a14f-b9c06c62c49b`,
  `c3a28278-704a-4f3f-b77c-1a4221e86d95`, `621fcc6b-a7c3-4484-bd40-ee2035ceb3e2`,
  `159ebbb3-9130-402d-aec4-249b76d950d2`

### (time not recorded, before 20:17 UTC) — listing filter, treatment reviews schema, funnel view, stage rule
- Who: owner
- What:
  - `treatments`: "Laser" (slug `laser`) set `active = false` (16 active, 1 inactive).
  - `clinics.listing_filter`: 'passed' 240, 'unsure' 86, 'dropped' 135.
  - `treatment_reviews` (0 rows) gained columns `verdict` (worth_it | not_worth_it | mixed),
    `is_first_time`, `sensitive_skin`, `regret_reason` (downtime | pain | cost | sessions_needed |
    no_result | side_effect | wrong_provider | none), `age_bracket`, `cost_paid_usd`,
    `tag_confidence` (high | medium | low), `tagged_at`.
  - `lead_event_add`: a `field_set` with `field = 'user_id'` no longer qualifies a lead for stage 1.
  - `lead_funnel_daily`: added `qualified_leads` and `drive_by_sessions`. `leads_created` is a raw
    session count and is not the tracked metric.
- Why: "Laser" is a category, not a treatment; 221 of 461 clinic rows are not aesthetic clinics
  (vets, dentists, pharmacies, rehab centres, one law firm); treatments need a breakdown axis
  reviewers actually state; signed-in visitors need a real action to qualify; raw session counts
  include crawler traffic.
- Deleted session_ids: none recorded
- Baseline left in place: 4 stage-0 leads created 20:17–20:25 UTC by single clinic page loads
  (crawler traffic): `e3c6bee0-323c-4c82-aaab-b664244e22eb`, `184e935f-37f9-4370-b67a-113ff3b22b20`,
  `b5d2805a-ee88-4be6-8e2b-b7c51927933a`, `c55b8397-469c-4d56-b8fb-8303bfb237ed`.

### after 21:47 UTC (exact time not recorded) — final-pass walkthrough test rows deleted
- Who: app session (final pass: privacy wording, email/consent split, held clinic views, treatment breakdown)
- What: guarded delete (count-checked, consultation_clicks first) of 5 leads, 24 lead_events,
  2 quiz_responses, 2 lead_treatments, 0 consultation_clicks. No schema, function or view changes.
- Why: rows created by that session's own UI walkthrough (Runs A2, C/D, E and two failed quiz-script
  attempts). Runs A (first attempt) and B created no rows, by design.
- Deleted session_ids: `e97a7b8c-7c32-4582-867d-e017cfc55986`, `d614e1ba-dd0f-42eb-8383-a4891f389470`,
  `528ad80e-9896-4fbe-92e4-a30e0bc31bee`, `604d029a-3a65-49a6-8f00-3aaaedeebd13`,
  `48016c4b-dad7-4a5a-b40a-6eb7c75cbc6b`
- Left in place: the 4 baseline rows (`e3c6bee0…`, `184e935f…`, `b5d2805a…`, `c55b8397…`).

### 07:44 UTC — seeded clinics cleaned (pipeline session)
- Who: skintea-pipeline session (Claude Code), `sql/2026-09-14_seeded_clinics_cleanup.sql` in skintea-pipeline
- What: created `seed_clinic_archive` (RLS on, no anon/authenticated access); archived then deleted the placeholder
  clinic Glow Studio LA and every seeded child row of the 17 pre-August clinics: `clinic_treatments` 71,
  `clinic_skin_scores` 85, `clinic_reviews` 28, `clinic_practitioners` 24, `clinic_who_visited` 3; unsourced fields on the
  16 real businesses set NULL.
- Why: invented prices, percentages, reviews and practitioners about real businesses.
- Deleted session_ids: none (row ids are in `seed_clinic_archive`, reason "seeded child row; cleanup 2026-09-14")

### 18:25–18:33 UTC — Google Places import (pipeline session)
- Who: skintea-pipeline session, `sql/2026-09-14_google_import_*.sql`
- What: staging table `google_import_staging`; `clinics` columns `google_categories`, `listing_filter`, `business_status`;
  `clinic_photos_valid` accepts `google_places_scrape`; 282 existing rows filled where NULL, 161 rows inserted, every field
  with `field_provenance` (`google_maps_scrape`).
- Why: development use of the scrape (CLAUDE.md "Google-derived data is development-only").
- Deleted session_ids: none

### 18:32 UTC — fabricated content archived and removed (pipeline session)
- Who: skintea-pipeline session, `sql/2026-09-14_fabrication_cleanup.sql`
- What: archived then deleted 6 `surgery_posts` and 6 `treatment_logs` authored by the two admin accounts, 2
  `clinic_practitioners` and 10 `clinic_treatments` on IVE MEDICAL SPA / Shiny Laser; cleared unsourced `treatments`
  cost/downtime/sessions/skin-fit/celebrity handles (5 rows); `trending_treatments` set `is_active = false` (6); Skintea
  Pick / Verified / known_for / price tier cleared on 2 clinics.
- Why: unsourced or invented claims naming real businesses and people.
- Deleted session_ids: none (row ids in `seed_clinic_archive`, reason "... audit 2026-09-14")

### 18:33–18:38 UTC — provenance guards, private visits, replacement list (pipeline session)
- Who: skintea-pipeline session, `sql/2026-09-14_provenance_guards.sql`, `..._clinic_who_visited_private.sql`,
  `..._publish_replacement_list.sql`
- What: `field_provenance` column + `enforce_field_provenance(<cols>)` triggers on treatments, clinic_treatments,
  clinic_practitioners, clinic_skin_scores, trending_treatments, treatment_reviews, treatment_before_afters,
  treatment_influencers, celebrity_mentions, clinic_videos, products; `enforce_signed_in_author` on clinic_reviews,
  product_posts, posts, surgery_posts, surgery_comments, treatment_logs; `clinic_who_visited` SELECT limited to the
  visitor, anon revoked; view `publish_replacement_list` (not readable by anon/authenticated).
- Why: no user-facing number, review or claim without a recorded source.
- Deleted session_ids: none

### 20:09–20:15 UTC — clinic_treatments rebuilt from sources; review and skin-score guards (pipeline session)
- Who: skintea-pipeline session, `sql/2026-09-14_clinic_treatments_rebuild.sql`, `..._clinic_guards_and_rebuild_policy.sql`
- What: 85 `clinic_treatments` rows inserted (no prices; website crawl sample 50, Google category 31, business name 4),
  through a temporary sandbox_exec INSERT policy that was dropped after the load; `clinic_reviews.field_provenance` +
  trigger `enforce_review_integrity`; `clinic_skin_scores` trigger `enforce_skin_score_measured`
  (`skintea_measured`, n ≥ 10).
- Why: the treatment pages were empty after the seeded rows were removed; rebuild only from recorded sources.
- Deleted session_ids: none

### 21:25 UTC — celebrity mention removed; first-person guard (pipeline session)
- Who: skintea-pipeline session, `sql/2026-09-14_celebrity_first_person.sql`
- What: archived then deleted `celebrity_mentions` row `a56204ef-cd84-4309-ac77-2ba33d3c1b45` (Kylie Jenner, Fillers);
  trigger `enforce_celebrity_first_person` on `celebrity_mentions` (a named person needs a verbatim quote with
  `speaker = celeb_name`, `verbatim: true`, `url = source_url`) and on `treatments` (`celebrity_handles` needs a
  verifiable first-person statement).
- Why: the row was a journalist's paraphrase displayed in quote marks as "On the record".
- Deleted session_ids: none (row archived in `seed_clinic_archive`)

### 22:07–22:11 UTC — full clinic-website crawl loaded (pipeline session)
- Who: skintea-pipeline session, `sql/2026-09-14_clinic_treatments_full_crawl.sql`, `..._crawl_field_staging.sql`, `..._full_crawl_provenance.sql`
- What: 419 `clinic_treatments` rows inserted (source `clinic_website_crawl`, no prices), through a temporary
  sandbox_exec INSERT policy dropped after the load; staging table `crawl_field_staging` created, loaded (267 rows) and
  dropped; `clinics.field_provenance.phone` switched to `clinic_website_crawl` on 141 rows and `.address` on 119 rows
  where the clinic's own site shows the same value (previous provenance kept under `previous`). No clinic values changed.
- Why: the clinic's own website is a legitimate source and replaces Google provenance where it agrees.
- Deleted session_ids: none

## 2026-09-15

### shortly before 07:40 UTC (exact time not recorded) — laser links re-resolved or deleted (pipeline session)
- Who: skintea-pipeline session, `sql/2026-09-15_clinic_treatments_laser_reresolve.sql` (pipeline commit `8d46949`,
  payload md5 `cad5e73f401d5f5c5d4d0fe5ff17b8d8`), run through `query_database` as one guarded DO block.
- What: the 86 `clinic_treatments` rows pointing at the inactive `laser` treatment were cleared. `clinic_treatments`
  504 → 437; laser links 86 → 0.
  - 17 `clinic_website_crawl` rows re-pointed in place, plus 2 new rows where the same page names a second modality:
    `laser-resurfacing` +11, `rf-microneedling` +8, `morpheus8` / `potenza` / `lumecca` +0. Each carries
    `field_provenance.treatment_id` = `clinic_website_crawl` with `url`, `dataset`, `evidence_term`, `original_url`,
    `re_resolved_from: 'laser'` and the old provenance under `previous`.
  - 69 rows deleted: 36 `clinic_website_crawl` (page said only "laser", hair removal, a non-target device, or the named
    modality was already linked), 31 `google_maps_scrape` (Google category only), 2 `manual_web_check` (business
    name only; no modality evidence).
- Why: `laser` is a category, not a treatment; a link is kept only where the clinic's own page names a device or
  modality. Decisions: `data/clinics/laser_reresolve_decisions_2026-09-15.json` in the pipeline repo.
- Deleted session_ids: none (not session rows). Deleted row ids:
  - clinic_website_crawl (36): `04ea73e2-38dc-4cdd-a434-b0c92b7d6e69`, `102d9e7d-d8f0-4ab7-b13e-870d5f9534ac`, `3ae90f9b-1ad9-4c95-abcd-cc6e40b68bfd`, `e6c49b1b-2a9d-4150-90a4-ea1930971ccf`, `1805173b-1917-4171-b33f-a07a875c94c4`, `ac8edc40-b412-495c-945e-87a47dd71354`, `a382f02a-fbba-4a89-bf56-aec79b0c63ca`, `aaa829a9-a4f4-4810-85a9-0eef409bf6c4`, `3dfd2a96-2f5c-4743-b207-1994a1afeb3c`, `9a3e9a9d-93fc-40ed-b8a0-0b2b0ebe6886`, `4f784ae9-397c-4d34-816d-7d4660c87497`, `83820cdf-2d73-447f-846b-7cd0776f82a7`, `93cb6807-ae2f-4aa1-a95d-56df3a69fcd6`, `ac5c742c-cea7-47a7-a787-77b68496200c`, `c58aa5ff-f2cc-47ce-91fd-9db7036b377f`, `284235d0-df74-4971-bf80-216225d19cba`, `f9874143-a913-44b8-a679-939281488a22`, `363739d6-f5f5-4988-9a2e-d6627282ff3d`, `274ae155-849b-4c9b-b372-098025f900d9`, `1c72fbdb-1587-449c-9f4f-8c0be43a8e9c`, `02a58d13-67ff-42dc-9299-08f6768284e1`, `54c0b838-0ba4-41ea-a911-2408c9850be4`, `e71dbd5f-c69e-4f50-b206-3d65048561b6`, `3e277e7c-fedd-420f-8960-f2b54b939d59`, `3a7c2fe2-f272-44a0-8ab1-6a6703d70fef`, `efd17ac6-54ba-4b7a-8606-d7413f84763d`, `5a8efa71-a4e7-43a5-8762-dc509e61baec`, `c956bcfe-2a6b-405c-971a-4cb5d381eb3d`, `4bc084c9-7388-4d3f-83a9-ffbb1338068c`, `ac6ced8b-d926-479d-8043-c1111e3b4c9c`, `df646d63-5e95-49cd-b743-f66c9c23596d`, `606563fc-8753-4495-adab-0c23e54e2951`, `fe0ce5f5-7831-418d-a508-0cddcbb984d7`, `f00eb2fa-7bf6-45cb-810c-ebc6bd033049`, `6c71d90b-f21f-4b28-8544-467239674bac`, `e0a11dc6-75af-46af-80e0-47b442385965`
  - google_maps_scrape (31): `26e61262-7cc9-4897-8fc9-27a02f412a00`, `6acf27ec-8c11-4bb5-9bee-454b023fbd3c`, `a8554793-9a44-4f66-a8c3-01a2cb2e430c`, `68da370f-8ea3-427e-b643-1527baca42b8`, `f0b2d1a8-922f-4e84-8e3a-2b86c2c69d2b`, `50a4f68b-022b-4454-bc43-4330dbc4dcd8`, `84a46b4a-e822-469f-9429-5ae5b0a803dc`, `01bc23b4-1121-40c4-a566-5ae6a4d12052`, `2a89cdb2-b440-462a-9c81-669604d79498`, `e48d71f5-e3a6-4c24-b291-de80b8c3c685`, `79315851-8d43-40f4-a1ed-16c172c2d8a9`, `aa06041a-ae35-4068-a5a1-dc229328abbd`, `8143f100-6814-40a6-8adb-a6d00aad807a`, `781ca531-2ac4-451d-9d9a-db32eb5d3d3e`, `851d4e29-cbf9-4f08-9cc5-88ada58c9231`, `2de7425f-d5c9-427f-863f-4e7546b7af7f`, `9dc245ca-02ac-4f2e-907f-3f6579a53673`, `cdbaadd8-9b0d-498f-8671-38d39f98e1cc`, `6fb2de79-1f5e-4701-9378-cc862d0ff973`, `377a93fa-56af-4037-9f1e-3718020df9e2`, `6ff416e2-8382-4be6-9e6c-7b22f091cb20`, `5da3a956-16b6-4e38-b674-bd2f69883a65`, `cb0568b8-9507-454a-81bb-d81e6937087a`, `19926f94-8222-4c09-9942-18bcdad4f45d`, `823b1850-6b15-41f7-b8ac-14468ae52c7f`, `083090d2-d138-4dbe-bd85-3a793c4e9c04`, `1ef2e1a8-628b-47d6-897b-50566382e155`, `b151e9c6-f886-4f82-a748-7e2feb23da42`, `fafaf8a3-bffb-4431-9a11-f47f849b9945`, `5764d9db-a5cf-4f62-8038-cce2c16e7349`, `0232a2da-78d4-461c-a86c-1b3208dfb8d4`
  - manual_web_check (2): `7a644f2b-2a7c-4878-af31-28882f8abbae`, `a940f2c8-c33b-4bc5-944f-d537c08687d6`

### 07:40–07:50 UTC — contact values from clinic websites (pipeline session, clinic layer)
- Who: skintea-pipeline session, `sql/2026-09-15_contact_replacements_a.sql` and `..._b.sql` (pipeline commit `ce7c183`),
  run through `query_database`, each UPDATE guarded by `google_place_id` AND the current Google value.
- What: `clinics` values replaced where the clinic's own site publishes a different one for this location: `phone` on 8
  rows (Sculpt Med Spa DTLA and Silverlake, California Detox and Recovery Center, The Icelandic Esthetician, DR SKIN
  CLINIC, Body Sculpt LA, Rebecca Fitzgerald MD, Inspired Smiles), `address` on 5 rows (Epineu, From Head To Toe Spa
  Studio, LA Eve Skin, Skin Sanctuary, Beauty Date With Nate). `field_provenance.address` switched to
  `clinic_website_crawl` on 19 rows where the site shows Google's address spelled differently (value unchanged). Every
  change keeps the Google provenance under `previous`. Latitude, longitude and neighborhood were not changed.
- Why: the clinic's own website is authoritative over the Google Maps scrape; every disagreement was read
  (`scripts/clinics/gen_contact_replacements.py` lists the 57 not replaced and why: templates, portals, parent
  organisations, chains, other locations).
- Deleted session_ids: none

### 2026-09-15 07:2x–07:5x UTC — celebrity / influencer evidence layer (pipeline session)
- Who: skintea-pipeline session (Claude Code), `sql/2026-09-15_celebrity_evidence_layer.sql` in skintea-pipeline
  (branch `claude/claude-md-tagging-rules-j058m5`, commit `f9f56d8`), run through `query_database`, each DDL statement
  as its own call and verified afterwards with `pg_catalog`.
- What:
  - `celebrity_mentions` gained `platform`, `embed_url`, `evidence_type`, `said_on`, `verified_at`, `tier`,
    `instagram_handle`, `profile_url`, `profile_photo_url`, `follower_count`, `follower_count_at`.
  - `quote` NOT NULL dropped. NOT NULL added on `platform`, `evidence_type`, `tier`, `said_on`.
  - CHECKs: `evidence_type` in (spoken_video, spoken_audio, own_written_post); `tier` in (celebrity, influencer);
    `platform` in (youtube, instagram, tiktok, podcast, x, threads, other); and a tier/follower rule —
    `influencer` requires `follower_count >= 100000` and `follower_count_at`, `celebrity` requires both NULL.
  - UNIQUE `(treatment_id, source_url)`.
  - `enforce_celebrity_first_person` rewritten to have TWO accepted paths. **Path A is the original rule, unchanged:**
    a non-empty `quote` still needs `field_provenance.quote {source: published_source, url = source_url, recorded_at,
    verbatim: true, speaker = celeb_name}`. **Path B is new:** `quote` may be NULL only when `evidence_type` is
    `spoken_video` or `spoken_audio`, `embed_url` is set, `source_url` matches `^https?://`, `verified_at` is set, and
    `field_provenance.source_url {source: primary_source, url = source_url, recorded_at, speaker = celeb_name}`.
    `own_written_post` is excluded from path B and still requires a quote.
  - 8 rows inserted (7 `own_written_post` TikTok, 1 `spoken_video` YouTube) across 7 of the 16 active treatments:
    Fillers, Hydrafacial x2, IPL Photofacial, Juvelook, Lumecca, PRF Injection, PRP.
- Why: treatment pages needed a "who has talked about having this" layer that cannot repeat the removed Kylie Jenner
  defect. Path B exists because nobody on this pipeline can play video or audio, so a verbatim quote from a spoken
  source could only come from someone else's transcription — the exact route that Kylie row took. For spoken sources
  the guard therefore moves from "the person's exact words" to "the person's own primary source, verified", which is
  harder to fake, not looser. The original written path was not weakened.
- Not changed: RLS on `celebrity_mentions` was already correct (SELECT only, anon + authenticated, `USING (active)`).
  `treatment_influencers` was left completely alone and is still empty — the clinic detail page renders it per
  treatment as "<name> did this" on a clinic page, which is the same false-association class as the removed Kylie row.
  `treatments.celebrity_handles` was deliberately NOT dropped: it is a tracked column of `treatments_enforce_provenance`,
  so dropping it means recreating that trigger while the clinic session is writing mappings. Follow-up: drop it and
  recreate the trigger without it once that session is done.
- Deleted session_ids: none. No rows were deleted by this session.

### 20:08–20:10 UTC — Reddit treatment reviews inserted; treatment page gate (pipeline session)
- Who: skintea-pipeline session. App files `src/lib/treatmentReviews.ts` + `src/routes/treatments.$slug.tsx`
  (Lovable `d533f51`), then `sql/2026-09-15_treatment_reviews_reddit.sql` (pipeline commit `f753dc2`, md5
  `e85807829807e9530cec8f1d7ce7c5a1`) run by the agent (sandbox_exec, INSERT only, one transaction).
- What: 139 rows inserted into `treatment_reviews`: botox 29, fillers 23, hydrafacial 31, morpheus8 24, rejuran 13,
  skin-boosters 19. Verbatim Reddit excerpts, `author_handle` NULL, every row with `source_url` and provenance. No
  deletions, no schema change.
- Why: first sourced opinion data for the treatment pages.
- Deleted session_ids: none

#### Method note — treatment review percentages are HELD (SUPERSEDED the same day by the sensitivity test, 20:45 UTC entry below)
- **Low confidence never counts.** Rows with `tag_confidence = 'low'` are shown as quotes only. They are excluded
  from every percentage, count, median and floor check (`isCountedReview` in `src/lib/treatmentReviews.ts`).
- **Held cells.** Three verdict percentages show "Not enough data yet" whatever the volume: Worth it?, First time vs
  repeat, and Sensitive skin. The switch is `VERDICT_PERCENTAGES_HELD = true`.
- **Why: the sample is biased by construction, not thin.** The batch was collected with five query shapes per
  treatment, and one of them is "<treatment> regret" (plus a "lip filler regret" top-up). Regret-seeking threads
  skew the worth-it / not-worth-it ratio toward negative before anyone tags anything. The 10-review floor guards
  volume, not bias.
  - Share of inserted rows that came from regret queries: botox 8/29, fillers 10/23, hydrafacial 3/31, morpheus8 2/24,
    rejuran 1/13, skin-boosters 0/19.
- **Shown from this batch:** the quotes with source links, top regret reasons as counts (never shares), and price paid
  (median and range, only at 5 or more counted values). Price is the one field immune to query-shape bias.
- **To lift the hold:**
  1. Run a rebalanced batch where regret-seeking shapes are at most 20% of runs. Add neutral shapes such as
     "<treatment> results", "first time", "follow up" and "one year later".
  2. Re-report the per-treatment composition: confidence, verdicts, prices, regrets and rows per query shape.
  3. Get the owner's explicit decision.
  - Only after all three, set `VERDICT_PERCENTAGES_HELD = false`. Do not lift it because a cell passes the review floor.

### 20:10–20:35 UTC — clinic names, Census coordinates, location guard, dead photo links (pipeline session, clinic layer)
- Who: skintea-pipeline session; statements in `sql/2026-09-15_names_geocode_photos_querydb_log.sql`, INSERT files
  `sql/2026-09-15_name_staging.sql` and `sql/2026-09-15_photo_dead_staging.sql` (loaded by the Lovable agent), geocoder
  `scripts/clinics/geocode_census.py` (run in the sandbox).
- What:
  - `clinics.name`: 92 values replaced with the name the clinic's own website states, 143 provenance-only switches where
    the stored name appears on the site; source `clinic_website_crawl`, Google provenance kept under `previous`.
  - `clinics.latitude` / `longitude`: 147 rows set from the US Census Bureau Geocoder (public domain) for every address that
    is not Google-sourced; source `census_geocoder`, Google coordinates kept under `previous`. 7 addresses did not match
    (4 seeded rows without city/ZIP keep NULL coordinates).
  - `clinics_enforce_provenance()`: coordinates may be sourced `census_geocoder` (and only coordinates).
  - New trigger `clinics_enforce_location_consistency`: rejects an address change that leaves the old coordinates, a
    non-Google address with Google coordinates, and latitude/longitude from different sources.
  - `clinics.photos`: 4,744 Google Places photo entries removed from 344 rows — every URL returned HTTP 403 from a US
    GitHub runner and locally (expired signed links); 1 live entry kept.
  - Staging tables `geocode_staging`, `name_staging`, `photo_dead_staging` created (RLS on, sandbox_exec SELECT/INSERT only),
    used and dropped.
- Why: publishable clinic listings need a name, location and contact that do not depend on Google; dead image links render
  as broken photos instead of the category placeholder.
- Deleted session_ids: none (no rows deleted; photo array entries removed, list of URLs in the committed INSERT file)

### 20:45–20:50 UTC — clinic prices from clinic websites; fillers rebalancing batch (pipeline session)
- Who: skintea-pipeline session. App: `src/lib/treatmentReviews.ts`, new `src/lib/clinicPrices.ts`,
  `src/routes/treatments.$slug.tsx`, `src/routes/clinics/$id.tsx` (Lovable `7deda0d`). Database:
  - `sql/2026-09-15_clinic_treatments_prices.sql` (pipeline `fc5c9de`, payload md5 `bed341e8…`), UPDATE through
    `query_database`.
  - `sql/2026-09-15_treatment_reviews_reddit_fillers_neutral.sql` (md5 `dd2d5439…`), INSERT through the agent
    (sandbox_exec).
- What:
  - **Clinic prices:** `price_from` / `price_unit` set on 14 `clinic_treatments` rows (0 before). The units are
    per_unit, per_session, per_area and starting_from.
    - Each row carries `field_provenance.price_from` and `.price_unit` = {source clinic_website_crawl, recorded_at,
      url, dataset, quote (the price string as it appears on the page), detail}. `field_provenance.treatment_id` is
      unchanged.
    - 29 other price mentions were read and left NULL, with reasons in
      `data/clinics/clinic_prices_decisions_2026-09-15.json`: packages, promotions, bundles, column layouts that lost
      the name-to-price pairing, a unit the page does not state, and a device priced on another treatment's page.
    - Jubilee Aesthetics Botox "$12.50 / unit" is not stored because `price_from` is an integer. Rounding was refused.
      A numeric column is a schema change and was not made.
  - **Fillers rebalancing batch:** 23 fillers rows inserted into `treatment_reviews` from five neutral-shape Reddit
    queries: results, "first time", "one year later" (0 items), "follow up", honest experience.
- Why: prices come from the clinic's own website, not Reddit; fillers was the only treatment failing the sensitivity
  test.
- Deleted session_ids: none. No deletions.

#### Method note — the sensitivity test (replaces the held-percentages note above)
- **The rule (in `verdictCell`, `src/lib/treatmentReviews.ts`, computed from the rows at render time).** A verdict
  percentage (Worth it?, first time, had it before, sensitive skin) shows only when its own cell passes both:
  - (a) at least 10 counted rows: tag_confidence high or medium, verdict worth_it or not_worth_it;
  - (b) recomputing Worth it with every regret-seeking row removed moves it by 10 percentage points or less. A row
    is regret-seeking when `field_provenance->'detail'->>'query'` contains "regret". The difference is taken
    unrounded.
- **What is displayed.** The figure comes from ALL counted rows. (b) is a sensitivity check, not a filter: if dropping
  the suspect rows barely moves the number, the number is robust and every real row stays in it.
  - Every percentage renders with its sample size ("64% · based on 22 reviews").
  - A held cell says why: too few rows; the removal moves it by N points; or every row came from a regret query.
- **Why share-based rules were rejected.** Neither "regret shapes ≤ 20% of runs" nor "≤ 20% of counted rows"
  predicts bias. Measured on the 139 rows:
  - botox: 32% regret share, but the figure moves only 4 points (63.6% → 60.0%);
  - fillers: 33% regret share, and it moves 21 points (41.7% → 62.5%).
  - Similar shares, opposite effects: sensitivity, not share, is what matters.
- **Result on 2026-09-15 before the fillers batch.**
  - Worth it? opened for botox, skin-boosters, morpheus8, hydrafacial and rejuran.
  - Had it before opened for botox (60%, n 15, 6.2 pts) and morpheus8 (80%, n 10, 8.9 pts).
  - Fillers was held at a 20.8-point delta.
- **Result after the fillers batch.** Fillers: n 12 → 28, Worth it 46.4% (54.2% without regret rows), delta 7.7 →
  the gate opens.
- **Prices.** Treatment prices come from clinic_website_crawl evidence on `clinic_treatments`; Reddit supplies quotes
  and regret reasons, not prices.
  - A clinic price range shows per unit only with at least 3 listed clinics in that unit, and units are never mixed.
    No treatment reaches that today; the most is 2 clinics in one unit (botox per unit, fillers starting from,
    rejuran per session).
  - What Reddit users said they paid (`cost_paid_usd`, 5-value floor) is a separate, differently labelled figure
    below it.

### 20:38–22:07 UTC — clinic social links table, deep-crawl treatment mappings, crawl status staging (pipeline session, clinic layer)
- Who: skintea-pipeline session; direct statements in `sql/2026-09-15_clinic_page_querydb_log.sql`; INSERT files
  `sql/2026-09-15_crawl_status_staging.sql` and `sql/2026-09-15_clinic_treatments_deep_crawl.sql` (md5 `47efb259…`, loaded by
  the Lovable agent); generator `scripts/clinics/gen_clinic_treatments_deep.py`.
- What:
  - New table `public.clinic_social_links` (clinic_id, platform in instagram/tiktok/facebook/youtube/x/pinterest/linkedin,
    https url, handle, `field_provenance.url.source` required, unique per clinic/platform/url). RLS on; anon/authenticated
    SELECT only; policy "Clinic social links are public". 249 rows copied from `clinic_contacts.social_profiles` (URLs
    normalised, single-post/video links excluded; provenance carried with `copied_from`). Emails stay in the private
    `clinic_contacts`. Verified as anon: links readable, `clinic_contacts` "permission denied", INSERT rejected.
  - `clinic_treatments`: +110 mappings on 17 clinics (15 passed clinics that had none), priceless, source
    `clinic_website_crawl`, each pair read in context. Loaded through a temporary policy
    "sandbox inserts deep crawl treatments (temporary)" (INSERT TO sandbox_exec), created 22:04 and dropped 22:06.
    clinic_treatments 437 → 547.
  - Staging table `crawl_status_staging` (RLS on, sandbox_exec SELECT/INSERT only) created 20:38, used for the coverage
    breakdown, dropped 22:07.
- Why: the clinic page showed empty Treatments for 149 of 240 listed clinics; social profiles belong on the page, emails do not.
- Deleted session_ids: none (no rows deleted).

## 2026-09-16

### 04:20–05:20 UTC — targeted price crawl: 53 clinic prices, dated and linked (pipeline session)
- Who: skintea-pipeline session. Database: `sql/2026-09-16_clinic_treatments_prices.sql` (pipeline `a7b1b7d`, payload md5
  `cc72214ca47e1b15bb3abc5551462403`), UPDATE through `query_database`. App: `src/lib/clinicPrices.ts`,
  `src/routes/treatments.$slug.tsx`, `src/routes/clinics/$id.tsx` (Lovable `636d8f7`, date format `d1d5e79`).
- What:
  - **Prices.** `clinic_treatments.price_from` / `price_unit` set on 53 more links: **14 → 67 priced links, 7 → 25
    clinics** (66 of the 67 are listed clinics). Units: per_session 27, per_unit 13, starting_from 12, per_syringe 8,
    per_area 7. Jubilee Aesthetics Botox $12.50/unit is now stored, the column having become numeric(10,2).
  - **Every priced row carries the crawl date** in `field_provenance.price_from.recorded_at` (2026-09-15 on the first
    14, 2026-09-16 on the 53), with the evidence page URL, the dataset and the price string as quoted.
  - **Display.** A price renders with its date and a link to the page it was read from ("$450 per session · as listed
    on their site, 16 Sep 2026"), on both the treatment page and the clinic page.
  - **Staleness.** `MAX_PRICE_AGE_DAYS = 120` in `src/lib/clinicPrices.ts`: a price recorded more than 120 days ago, or
    with no readable date, is hidden everywhere — the per-clinic line and the range across clinics alike — until it is
    re-verified. Nothing re-crawls automatically. A published price that is wrong damages the clinic relationship.
  - **Ranges** (per unit, minimum 3 listed clinics, units never mixed): botox $8–$15 per unit across 13; fillers
    $450–$900 per syringe across 8, $600–$1,350 per area across 3, starting prices $325–$600 across 3; peels $129–$350
    per session across 6; hydrafacial $200–$350 per session across 4; rejuran $450–$778 per session across 4; potenza
    $750–$800 per session across 3.
  - No schema change, no deletions, no other table touched.
- Why: the earlier crawls looked for treatment names and only reached shallow pages, so dollar amounts appeared on 31
  of 93 sites. Med spas publish prices on a dedicated page.
- Evidence: 128 clinic sites crawled (apify/website-content-crawler, root + 16 pricing paths, depth 2, 1,926 pages,
  $1.24). 160 links had a dollar amount near their treatment; every one was read in context. Decisions and every
  rejection with its reason: `data/clinics/clinic_prices_decisions_2026-09-16.json`. Each accepted quote was checked
  mechanically against the crawled page it cites (`scripts/clinics/verify_price_decisions.py`).
- Deleted session_ids: none.

#### Method note — clinic prices
- **Accepted only when the clinic's own page states that price for that treatment.** Left NULL: call-for-pricing,
  packages and series, promotions and first-visit or loyalty rates, another location's menu, another treatment's price
  (a device with its own page prices only that page), shop and membership and consult fees, column layouts whose
  name-to-price pairing the crawl lost, and units the page does not state. Never average, never divide a package,
  never round, never carry a price across clinics.
- **A site that contradicts itself publishes nothing.** BHRC's own pages give different figures for hydrafacial, peels,
  morpheus8, fillers and sculptra (price-list vs the service pages vs packages), so those ten links stay unpriced.
  Botox and IPL, where every BHRC page agrees, are stored.
- **Chain price pages** (LaserAway, BHRC) are the clinic's own site and are accepted, with `caution` recording that the
  figure is chain-wide rather than location-specific.
- **A second source is allowed: `clinic_supplied`.** When a clinic sends its own price list, the row records
  `field_provenance.price_from = {source: 'clinic_supplied', recorded_at, detail: who sent it and when}` plus the
  price string as received. It is subject to the same 120-day rule and renders the same way, with the date; there is no
  evidence URL, so no link is shown. **No clinic_supplied row exists yet**; none was inserted in this pass.
- **Price menus that are images or PDFs are not read.** This pass does not OCR them; the files it found are listed in
  the 2026-09-16 report and in `work/r9/price_menu_files.json`.

### 05:40 UTC — two prices cleared after a hand check (pipeline session)
- Who: skintea-pipeline session, guarded DO block through `query_database` (no file; the block is quoted in the
  2026-09-16 report and reproduced below in substance).
- What: `price_from` and `price_unit` set to NULL on 3 links, **67 → 64 priced links**. The old
  `field_provenance.price_from` / `.price_unit` entries were removed and replaced by a `price_cleared` record holding
  the date, the reason and the previous price and URL, so the removal is auditable.
  - **LaserAway rejuran, both locations** (Los Feliz, South Park), was $778 per session. The page does name Rejuran,
    but it prices **"Rejuran Healing Essence" applied topically** during LaserAway's SkinPen "Salmon DNA Facial"
    ("Rejuran Healing Essence is then applied", "applied topically post-treatment"). The Rejuran treatment page is the
    **injectable**; `a3/reddit/TREATMENT_TAGGING_RULES.md` already excludes topical PDRN and Rejuran-brand products
    from that treatment. A topical price does not price the injection.
    - Consequence: rejuran per session drops from 4 priced clinics to 2, so **no rejuran range renders**.
    - Open question for the owner, not acted on: the two LaserAway → rejuran *mappings* rest on the same topical
      evidence, so they may not belong on the rejuran page either. The links were left in place.
  - **Viora MedSpa botox**, was $70 starting_from. The injectables page lists "Daxxify $70.00+" with **no unit**
    (not per unit, per area or per session) and states no Botox price at all: the unit-not-stated rule applies.
- Why: a wrong price on a clinic page damages the relationship this layer exists to start.
- Deleted session_ids: none. No rows deleted; two fields cleared on three rows.

### 2026-09-16 06:45–07:30 UTC — person-named listings out of the public list, badge/score provenance guards, products.is_top_pick (pipeline session, clinic layer)
- Who: skintea-pipeline session; statements in `sql/2026-09-16_fake_data_removal_querydb_log.sql`, name list in
  `sql/2026-09-16_person_listings_out_of_passed.sql` (both in the pipeline repo).
- What:
  - `clinics.listing_filter`: 54 person-named listings moved `passed` → `dropped` (rows kept, `field_provenance.listing_filter`
    = `{source: manual_web_check, recorded_at: 2026-09-16, detail: person-named listing…, previous: …}`). A named individual is
    not a clinic. Business names built on a person's first name ("Skin by Carla", "Nancy's Skin Care", "Michael Kim
    Dermatology") stay. Passed clinics 240 → 186.
  - `clinics.listing_filter`: "Vermont Health Care" (7af8dced…) moved `passed` → `dropped` as a duplicate of "Vermont Med spa"
    (same address, same website). Passed 186 → 185.
  - `clinic_treatments`: 2 Hydrafacial mappings deleted (Dr. Hrak Jalian, Helen Fincher (MD)) — the evidence was a different
    practice's website (rebeccafitzgeraldmd.com). 547 → 545.
  - `clinics_enforce_provenance()`: tracked set extended with `is_verified`, `is_featured`, `badges`, `best_for`,
    `distance_miles`, `travel_minutes`; null/false/empty-array/empty-string now count as "nothing shown" and need no source
    (445 rows carry `badges = '{}'`, which would otherwise have blocked every update). Tested: `is_verified = true` and
    `trust_score = 91` rejected without provenance; accepted with it; unrelated updates unaffected.
  - `enforce_field_provenance()` (shared by treatments, clinic_treatments, products, …): same null/false/empty rule.
  - `products.is_top_pick boolean NOT NULL DEFAULT false` added, and `products_enforce_provenance` now covers
    `('skintea_score', 'is_top_pick')`. This is the column the "★ TOP PICK" row on /skin-profile reads; it was querying a
    column that did not exist (HTTP 400) and falling back to the three highest-scoring products, badged as picks. A pick now
    needs `field_provenance.is_top_pick = {source, recorded_at}`. Tested both ways.
- Why: the audit found real people listed as bookable clinics, a duplicate listing, and badge/score columns that would start
  rendering unsourced values the moment anything wrote to them. Rows and columns are kept so each feature returns with real data.
- Deleted session_ids: none. Rows deleted: 2 `clinic_treatments` mappings (listed above). No other deletions.

### 07:00–07:40 UTC — chain prices count once; LaserAway Rejuran removed; clinic-page sections restored (pipeline session)
- Who: skintea-pipeline session. App: `src/lib/clinicPrices.ts`, `src/routes/clinics/$id.tsx` (Lovable `0f19921`,
  re-cut on top of the same-day "Fake data out, features kept" commit after its md5 guard correctly rejected the first
  attempt). Database: one guarded DO block through `query_database`.
- What:
  - **A chain counts once.** LaserAway and BHRC each publish ONE price page for every location, so their locations are
    not independent price sources. Rows whose `field_provenance.price_from.caution` says the price is chain-wide are
    now collapsed to one source per brand (the evidence page's host) for BOTH the 3-source minimum and the displayed
    count; the chain's price still counts in the range. Every row stays in the database and each location keeps its own
    price on its own clinic page. The range line says so: "across 11 listed clinics (a chain's locations count once)".
  - **Two `clinic_treatments` rows deleted** (LaserAway → rejuran, both locations):
    `f4f9a998-ef5f-4f47-9aca-c1c883aa6243` (Los Feliz) and `6cd46736-d0ea-43a4-a8db-052be7a56c63` (South Park).
    Reason: the evidence page sells **Rejuran Healing Essence applied topically** after SkinPen microneedling
    (LaserAway's "Salmon DNA Facial"). `a3/reddit/TREATMENT_TAGGING_RULES.md` excludes topical PDRN and Rejuran-brand
    products from the Rejuran treatment, which is the injectable, so the mapping fails the same test its price failed
    at 05:40. LaserAway no longer appears on the Rejuran page. clinic_treatments 545 → 543.
  - **Range state after both changes** (listed, active, fresh prices; sources after collapsing):
    botox per unit 11 sources $8–$15 · fillers per syringe 6 $450–$900 · fillers per area 3 $600–$1,350 · fillers
    starting from 3 $325–$600 · peels per session 5 $129–$350 · hydrafacial per session 3 $200–$350 — all shown.
    **potenza per session: 3 clinic rows but 2 sources (one chain + one clinic), so it is now HELD.** Do not re-open it
    by counting LaserAway's two locations again. **rejuran: 2 sources, held**, after the deletion above.
  - **Clinic page sections restored, each with the treatment page's honest empty state** (header and frame always
    render; the frame says what the section will hold and that there is not enough yet; never hidden, never filled with
    placeholder): The tea (`clinics.tea_quote`), What it's best for (`clinics.best_for`), Known for
    (`clinics.known_for`), Who goes here (`clinic_who_visited`), Works for your skin? (`clinic_skin_scores`), What
    people say (`clinic_reviews`), Video (`clinic_videos`), Trust & Skintea score (`clinics.trust_score`,
    `clinics.skintea_score`). No column or table was missing; all eight sources exist.
  - **Visitor submission.** The three sections that only a visitor can fill (Who goes here, Works for your skin?, What
    people say) carry one line: "Been here? Tell us what actually happened." It opens a short form that inserts into
    `clinic_reviews` as the signed-in author. **No schema or policy change was needed or made:** the existing policy
    "Users can create reviews" (`auth.uid() = user_id`) plus `enforce_signed_in_author` and `enforce_review_integrity`
    already allow exactly that, `agree_count` keeps its default 0, and an anonymous insert is refused by the database,
    not just by the UI. A signed-out visitor is pointed at `/login`.
- Why: deleting fabricated rows was right; removing the sections was not, and left the clinic page indistinguishable
  from a directory listing.
- Deleted session_ids: none. Rows deleted: the 2 `clinic_treatments` ids listed above.

#### What these sections are waiting for (so nobody re-fills them by hand)
- **`clinics.best_for` is non-null on 445 clinics but every one of them is an empty array** (`{}`), so the section
  renders its empty state today. There is no archived content to restore: `seed_clinic_archive` holds no `best_for`
  value. It needs a real source (the clinic's own site, or `/for-clinics`) before anything renders.
- **`tea_quote`, `known_for`, `trust_score`, `skintea_score` are empty on every clinic** (0 rows each), and
  `clinic_reviews`, `clinic_skin_scores`, `clinic_who_visited`, `clinic_videos` hold 0 rows.
- **"Who goes here" can never show an aggregate under the current policy.** `clinic_who_visited`'s SELECT policy is
  "Users see only their own visits" (`auth.uid() = user_id`), so a visitor can only ever see their own rows. Showing
  who else goes there would need a new policy or an aggregate view — neither was created; reported instead.
- **No lead event fires from the new line.** `lead_events.event_type` allows only stage_change, field_set,
  quiz_completed, clinic_view, consultation_click, booking_link_click and email_submitted. None describes "a visitor
  offered to tell us what happened", and adding one is a schema change, so nothing is recorded for that click.

### 2026-09-16 18:10–18:50 UTC — listing second pass: solo practices back, non-clinics out (pipeline session, clinic layer)
- Who: skintea-pipeline session; statements in `sql/2026-09-16_listings_second_pass_querydb_log.sql` (pipeline repo).
- What (`clinics.listing_filter`, rows kept, reason in `field_provenance.listing_filter`, source `manual_web_check`):
  - `dropped` → `passed` (3): Dennis Bang MD, Dr. Sean Satey, Rebecca Fitzgerald MD Inc. — solo practices with their own
    website and booking. A practice under the practitioner's name is a business. Names kept as listed.
  - `passed` → `dropped` (4): VI Peel (the product brand's corporate shop), "MY Doctor | Dermatologists"
    (medical-marijuana card telehealth site), Luxe Naturals (product shop), Young's Gift & Cosmetic (retail store).
  - The other 51 person-named rows stay `dropped`: hospital/directory provider pages (Kaiser, CHLA, Keck, Adventist,
    Portrait Collective, a jany.io microsite), rows with no website, staff of practices listed separately, and one listing
    at a hospital address whose own practice is in another city.
  - Passed clinics 185 → 184.
- Why: owner's rule — a solo practice with its own site and booking is a business; a physician page inside a hospital
  group or directory is not; a product brand, shop or telehealth service is not a clinic.
- Deleted session_ids: none. No rows deleted.

### 2026-09-16 19:00–19:45 UTC — clinic intent logging table, admin report function (pipeline session, clinic layer)
- Who: skintea-pipeline session; statements in `sql/2026-09-16_clinic_intent_events_querydb_log.sql` (pipeline repo).
- What:
  - New table `public.clinic_intent_events` (clinic_id FK, action call/book/directions/website/social, channel, page
    clinic_page/treatment_page/clinics_index, surface, treatment_id FK, anonymous session_id, user_id, occurred_at).
    NOT NULL + CHECK on action and page; at least one of session_id/user_id; index (clinic_id, occurred_at).
  - Trigger `clinic_intent_events_guard`: occurred_at forced to now(); a user_id other than auth.uid() is rejected;
    page treatment_page requires treatment_id.
  - RLS on. anon/authenticated: column-level INSERT on the eight client columns only, policy "Visitors log clinic intent"
    (user_id null or own). authenticated: SELECT granted, policy "Admins read clinic intent" (profiles.is_admin). anon has
    no SELECT.
  - New function `public.clinic_intent_report(p_from, p_to)`, SECURITY INVOKER; EXECUTE revoked from PUBLIC/anon, granted
    to authenticated (non-admins get 0 rows through RLS).
  - Guard tests (valid insert accepted; missing action, fake clinic, spoofed user, bad action, backdated occurred_at,
    no identity, treatment_page without treatment, anon read all rejected; report: admin rows, non-admin 0, anon denied)
    ran inside rolled-back blocks.
- Why: attribution evidence for the B2B layer before any clinic signs — each outbound tap on a listing is logged, the
  link follows at once.
- Deleted session_ids: `fb06a078-951d-471c-8e2a-23f567724a55`, `6051a502-711c-4467-83c8-ada46ad77acd` — 6 production
  smoke-test rows from this session's "Intent smoke test" workflow runs. Table held 0 rows afterwards.

### 2026-09-16 20:10-20:40 UTC - clinics.best_for filled from the website crawl already on disk (pipeline session)
- Who: skintea-pipeline session. Database only: `sql/2026-09-16_clinics_best_for.sql` (pipeline commit `ed29421`),
  six guarded DO blocks through `query_database`. No app file changed, no new Apify run, $0 spent.
- What: **`clinics.best_for` 0 -> 352 chips on 107 clinics**, all of them `listing_filter = 'passed'`. Of the 184 listed
  clinics, 138 have a `website_url`; 107 of those now carry 1-5 chips (average 3.3) and 31 keep the empty array on
  purpose. The 46 with no website were never in scope. Every row also gained
  `field_provenance.best_for = {source: clinic_website_crawl, recorded_at: 2026-09-16, url, detail}`.
  - **The detail carries the evidence for every chip**: the exact phrase, the page it was read from and the Apify
    dataset id, chip by chip.
  - Chips per clinic: 5 on 9 clinics, 4 on 48, 3 on 25, 2 on 16, 1 on 9.
  - Guards: payload md5, the batch id count, a listed-clinic count, a before-count of 0 clinics already carrying
    `best_for`, a per-row `GET DIAGNOSTICS` check and an after-count. The batch-2 guard fired once on a wrong md5
    constant and wrote nothing, which is the guard doing its job; it was re-run with the file's constant.
  - Verified after the run: 107 rows, 352 chips, all listed, all sourced, and the chip set hashes identically in the
    database and in the local decision file (`c829440601eb0f0055df015210850be9`).
  - Rendered check (Playwright, localhost:8080): Shiny Laser Skin Clinic shows the five chips; Viora MedSpa shows the
    honest empty state, "Nothing recorded for this clinic yet."
- Why: the section existed with nothing to render. It now renders what each clinic says about itself, and nothing else.
- Deleted session_ids: none. No rows deleted, no schema, function, view, policy or grant changed.

#### Method note - what earns a chip, and what does not
- **Source: the clinic's own crawled pages only** (price pass, full crawl, deep crawl, names crawl and the two samples;
  dataset list in `scripts/clinics/best_for_evidence.py`). Nothing is derived from `clinic_treatments`, from a Google
  category, from review or social text, or from the clinic's name.
- **Earns a chip:** what the page says it specialises in, focuses on or is known for; who it serves; the languages it
  speaks; and how it operates (walk-ins, memberships, at-home visits, insurance accepted, payment plans, appointment
  only). Concerns and audiences are preferred over modality names - "acne scars", "melasma", "Korean-speaking staff",
  "teen acne", not "Botox".
- **Rejected, by reason:** marketing superlatives ("#1 best med spa", "premier", "luxury", "award-winning",
  "world-class"); outcome and safety claims ("painless", "guaranteed", "safe for every skin tone"); keyword-stuffed meta
  descriptions; quoted customer reviews and embedded TikTok/Instagram captions; device-manufacturer marketing copy; and
  any page that is not the clinic's own site - parent organisations (keckmedicine.org), portals (koreaportal.com),
  link shorteners (bit.ly), platform pages (Instagram, Square, Mailchimp) and a parked host page (Bluehost).
- **An empty array is a correct answer.** 31 listed clinics with a website have none, each with a recorded reason in
  `data/clinics/best_for_decisions_2026-09-16.json`: 11 state only generic marketing, 9 have a website that is a
  platform/portal/shortener rather than their own site, 4 have no crawled pages, 3 name only bare modalities or a single
  menu item, 2 are parent-organisation sites, 1 site carries unfinished template text from another business, and 1
  belongs to the hair salon the esthetician works inside.
- **Chains carry a caution.** LaserAway (2 locations), BHRC (2), Heyday (2), Skin Laundry and Schweiger publish one
  site for every location, so their chips record that the statement is chain-wide, not specific to that location - the
  same rule already used for chain prices.
- **Nothing is written from memory.** `scripts/clinics/verify_best_for.py` requires each chip's phrase to be an exact
  substring of that clinic's own crawled page, fails the run otherwise, and supplies the evidence URL and dataset id, so
  no URL is ever hand-transcribed.
- **Re-verification.** These chips have no expiry rule today (unlike prices, which die at 120 days). A clinic that
  rewrites its site will drift; re-run the evidence, verification and generator scripts against a fresh crawl to refresh.

### 2026-09-16 21:50 UTC — treatment page copy with sources, provenance trigger extended, save-table uniqueness, test data removed
- Who: "get the site ready to show people" session (pipeline repo `scripts/treatments/gen_treatment_copy.py`).
- What (schema):
  - `treatments` gained `who_its_not_for text` and `results_duration text` (ADD COLUMN IF NOT EXISTS).
  - `shelf_items` UNIQUE `(user_id, product_id)` (`shelf_items_user_id_product_id_key`) and `gift_wishlist` UNIQUE
    `(user_id, product_id)` (`gift_wishlist_user_id_product_id_key`). 0 duplicates existed. Before this the same product
    could be added to a shelf twice (found by a rolled-back RLS simulation).
  - Trigger `treatments_enforce_provenance` replaced: `enforce_field_provenance` now covers `subtitle`, `description`,
    `what_it_is`, `how_it_works`, `who_its_for`, `who_its_not_for`, `downtime`, `results_duration`, `average_cost`,
    `sessions_recommended`, `best_for_skin`, `celebrity_handles`, `majority_pct`, `results_pct`, `minority_opinion`
    (was 8 columns). Tested in a rolled-back block: unsourced value rejected, change without a new provenance entry
    rejected, `published_source` without url rejected, unrelated update accepted. `treatments_celebrity_first_person`
    untouched. **Consequence:** `/admin/treatments` can no longer save a non-empty description or copy field without
    provenance.
  - Temporary `public.treatment_copy_staging` (RLS on, sandbox_exec SELECT/INSERT only) created, loaded by the Lovable
    agent from `sql/2026-09-16_treatment_copy_staging.sql` (md5 `e674a884…`, 144 rows, 124 filled), then dropped.
- What (rows): the 16 active treatments' copy fields were replaced from staging in one guarded UPDATE (16 rows).
  124 fields filled, each with `field_provenance.<field> = {source: published_source, url, recorded_at, sources[{url,
  publisher, title, quote}]}`; sources are FDA labelling / 510(k) / PMA documents, manufacturer clinical documentation,
  peer-reviewed literature and AAD / ASDS / ASPS pages. Empty (NULL, hidden on the page): `average_cost` on all 16 (no
  dated professional-body fee), `results_duration` on hydrafacial, ipl-photofacial, potenza, rejuran. The previous
  unsourced subtitle / what_it_is / how_it_works / who_its_for text on botox, hydrafacial, ipl-photofacial,
  laser-resurfacing and prf-injection was overwritten.
- Why: treatment pages must carry sourced copy only ("sourced or absent"); the trigger stops unsourced copy returning.
- Deleted (this session's own anonymous E2E test data, run tag e2e1, 20:54 UTC): lead `2f5fca5e-3bf4-4d7a-acf1-3809f11b2d67`
  (session_id `269378b8-c21a-429a-924c-bb204ae68d27`, email skintea-e2e+e2e1@example.com) with its 10 lead_events,
  1 lead_treatments and 1 quiz_responses row; clinic_submissions `0060c3b4-8c9d-42eb-b2dc-7c98c5a400ac`
  ("E2E TEST CLINIC e2e1 (delete me)"). Storage object `clinic-submissions/pending/0060c3b4-8c9d-42eb-b2dc-7c98c5a400ac/01-test-photo.png`
  (id `0148cfdd-e7d0-43e1-a616-7ddde379e7ee`) must be removed through the Storage API (direct SQL delete is blocked).
- Deleted session_ids: `269378b8-c21a-429a-924c-bb204ae68d27`

### 2026-09-16 21:00-22:20 UTC - clinic social URLs, menu-based treatment mappings, dead links cleared (pipeline session, clinic layer)
- Who: skintea-pipeline session (Claude Code). Guarded DO blocks through `query_database`; files in the pipeline repo
  (commits `63b48f3`, `e521b6c`, `f228fe4`). No schema, function, view, trigger, policy or grant changed.
- What:
  - `clinics.instagram_url` / `tiktok_url`: set on 104 of 184 listed clinics (101 Instagram, 36 TikTok) from the website
    crawl datasets already on disk. Only a handle the clinic's own page links to; each re-verified against the cited page.
    28 candidates rejected with reasons (platform boilerplate, embedded creators, theme vendor, other locations, a staff
    account, a parent organisation, a broken link to someone else's account). Sculpt Med Spa Instagram left empty: its
    homepage links three handles of equal standing. Provenance `field_provenance.instagram_url` / `.tiktok_url` =
    {source clinic_website_crawl, recorded_at, url (evidence page), detail (href, link text, dataset)}.
    `sql/2026-09-16_clinics_social_urls.sql`; decisions `data/clinics/social_decisions_2026-09-16.json`.
  - Four of those links cleared the same evening because the accounts do not exist (TikTok @socalsurgerycenter,
    @blossommedla, @msclinic5; Instagram massage_laser_moodspa). Old value kept under `field_provenance.*_cleared`.
    Now: Instagram 100, TikTok 33, either 104. `sql/2026-09-16_clinics_social_urls_dead_cleared.sql`.
  - `clinic_treatments`: +52 mappings on 21 listed clinics (543 -> 595), no prices, from the service menus in the same
    crawl. All 112 unmapped (clinic, treatment) pairs named on the clinics' own pages were read; 60 rejected with reasons
    (contraindication lists, FAQ and comparison copy, quoted reviews, template logins, topical Rejuran, devices already
    mapped). `sql/2026-09-16_clinic_treatments_menus.sql`; decisions
    `data/clinics/clinic_treatments_menus_decisions_2026-09-16.json`.
- Why: clinic page content from sources already paid for; no new crawl.
- Not applied: `sql/2026-09-16_clinic_videos_01..28.sql` (1,056 official videos). A parallel session had already
  inserted 1,366 `clinic_videos` rows at 22:06 UTC; applying these would duplicate them.
- Deleted session_ids: none. No rows deleted.

### 2026-09-16 21:50–22:30 UTC — clinic page structure: social links reconciled, official clinic videos, last Google photo cleared
- Who: skintea-pipeline session "clinic detail page: restore the structure, then fill it". No schema, function, view,
  trigger, grant or policy was created or changed. Deletions: only this session's own rows, listed below.
- `clinic_social_links` +47 rows (249 → 296, then −1 below: 295): every `clinics.instagram_url` /
  `clinics.tiktok_url` value with no link for that clinic and platform (38 Instagram, 9 TikTok; the other 90 already
  matched, 0 disagreed). One guarded DO block through `query_database` (expected count 47, source check, before/after
  count). Provenance copied from `clinics.field_provenance.<platform>_url` with `evidence_url`, `copied_from`,
  `copied_at`. `clinic_social_links` is now the one source of truth; no app code reads the two `clinics` columns (checked
  in `skinteateam-jpg/skintea-insight` at 7ae8f94), so they can be dropped by an owner decision. Not dropped.
- `clinic_videos` 0 → 1,366 → **1,087 rows** (854 Instagram videos on 85 clinics, 233 TikTok on 23; one listing per video),
  all `relationship = 'official'`. Source: each listed clinic's own account from `clinic_social_links`, Apify
  `apify/instagram-reel-scraper` run `knJozUzUpE5DHRBfR` (dataset `YvIK8njwhWHUFUuaF`, $2.6391) and
  `clockworks/tiktok-scraper` run `7vQJ77ioi0UnrRI9c` (dataset `9EuB4gAiLSK0LzLmF`, $1.09), 12 per profile. Generator
  `scripts/clinics/gen_clinic_videos_official.py` → `sql/2026-09-16_clinic_videos_official.sql` (md5 `ae86b7fb…`), INSERT
  only, run by the Lovable agent at 22:06 UTC (1,366 rows; distinct-URL md5 Instagram `397bdabb…`, TikTok `5673d7a6…`,
  equal to the local files). Not collected: 179 reels owned by another account (collabs/creators), 51 TikTok slideshows,
  14 profile errors. 15 TikTok rows carry `field_provenance.disclosure.platform_ad` (labelled "Ad"); `disclosed_paid` 0.
- **Deleted, this session's own rows only** (provenance run ids above), adopting the multi-location HELD rule of the
  parallel session (pipeline commit `8bb6ac2`): a video from an account that speaks for several locations cannot be tied to
  this listing. 231 rows for laseraway, heydayskincare, joinbhrc, schweigerderm, schweigerdermofficial, moov.health,
  skinlaundry, skinlaundryusa, metropolisdermatology, formulafig, sculptdtla, drseansatey, blossommedav, lineps_irvine
  (ids md5 in the query_database NOTICE), then 48 rows for drpearlgrimes and sculpt.medspa (one account, two listings).
  No session's rows but this one's were touched. The parallel session's 28 batches (`sql/2026-09-16_clinic_videos_NN.sql`)
  are not applied and must not be: the same videos are now stored.
- `clinic_social_links` −1, this session's own row: `massage_laser_moodspa` (account does not exist; both scrapes). Three
  other dead links (socalsurgerycenter, blossommedla, msclinic5 on TikTok) predate this session and were not touched.
- `clinics.photos` on Blo Blow Dry Bar (`12ef7214…`, listing_filter dropped): its single remaining
  `google_places_scrape` photo was cleared to `[]` (guarded: exactly one such clinic, one row updated). No clinic now holds a
  Google Places photo.
- Read-only findings reported, not changed: `clinic_photos_valid` still accepts `google_places_scrape` and has no
  per-section / results rule; no source value exists for a photo taken from a clinic's own website; `clinic_who_visited`
  rows that are not public cannot be counted below 5 visitors (only `clinic_visitor_profile` counts them); no table or
  column exists for a clinic's reply to a review; `enforce_review_integrity` does not cover `surprised_by` / `wish_known`
  on UPDATE; anon and authenticated hold INSERT/UPDATE/DELETE grants on `clinic_videos` and on the
  `clinic_visitor_profile` view (blocked by RLS / not updatable, but broader than needed).
- Apify spend: account cycle 2026-09-14 at 15.71 of 180 before these two runs (caps 5.00 + 3.00 USD), 22.59 after (other sessions ran in between); these runs 3.73.

### 2026-09-16 23:00 UTC — publish blockers, posting paths, Before & After consent, Derm verification
- Who: "publish-blockers and the dead posting paths" session.
- Schema:
  - `treatment_before_afters` CHECK `treatment_before_afters_consent_required`: a row with a before or after photo URL
    needs `field_provenance.consent.recorded_at` and `field_provenance.consent.granted_by` in (`patient`,
    `clinic_with_patient_consent`). Table had 0 rows. Tested (rolled back): sourced but no consent rejected; consent but no
    photo source rejected by the existing provenance trigger; sourced + consent accepted.
  - `profiles.field_provenance jsonb NOT NULL DEFAULT '{}'`; trigger `profiles_enforce_provenance` =
    `enforce_field_provenance('is_derm')`; `GRANT SELECT (field_provenance) ON profiles TO anon, authenticated` (no
    INSERT/UPDATE grant, so users cannot write it). 0 profiles had `is_derm = true`. Tested (rolled back): `is_derm = true`
    without provenance rejected, with provenance accepted, unrelated update accepted, a user writing their own
    `field_provenance` rejected. Keep verification detail free of personal identifiers (licence numbers etc.): anon reads it.
- No rows written or deleted. Composer checks (posts, saved_posts, surgery_posts + saves/likes/comments, product_posts)
  ran as a signed-in user inside a block that raised at the end, so nothing persisted.
- App changes in other sessions' files, kept minimal (skintea-insight `b48c6ab`, `3565fe6`, `be09c88`):
  `src/components/ClinicImage.tsx` (no category stock image in a clinic photo slot), `src/routes/clinics.index.tsx` (Top Rated
  / Most Reviewed disabled: Google-ordered), `src/routes/clinics/$id.tsx` (no clinic_who_visited query for anonymous
  visitors; the What people say video tabs had already been removed by the clinic-page session), `src/routes/surgery-talk.tsx`
  (Derm badge gate).
- Deleted session_ids: none.

### 2026-09-16 23:15 UTC — clinic_submissions.results_patient_authorization_at (Results photos need patient authorization)
- Who: pipeline session, /for-clinics photo categories (owner-approved).
- Why: /for-clinics now asks for a category per photo (Outside, Interior, Results, Staff, Parking; the category is in the
  stored file name, `pending/<id>/NN-<category>-<name>`, which the existing path regexes already accept). Results photos
  show patients, so the clinic must attest that every patient shown gave written authorization. No existing column fit.
- Schema (via query_database, one statement each; file `sql/2026-09-16_clinic_submissions_results_authorization.sql` in
  skintea-pipeline):
  - `ALTER TABLE public.clinic_submissions ADD COLUMN results_patient_authorization_at timestamptz` (nullable).
  - `GRANT INSERT (results_patient_authorization_at) ON public.clinic_submissions TO anon, authenticated`.
  - `ALTER POLICY "Anyone can submit a clinic intake"`: every existing clause kept verbatim, two added: the value is NULL or
    within 15 minutes of the server clock, and a photo path matching `/NN-results-` requires a non-NULL value.
- Verified in pg_catalog: column timestamptz nullable; INSERT column grant for anon and authenticated; policy expression
  contains the original four clauses plus the two new ones. Tested as `anon` inside a block that raised at the end: results
  photo without attestation rejected (42501); results photo attested now accepted; parking photo without attestation
  accepted; attestation 2 hours old rejected; a path without a category accepted. 0 rows persisted (checked).
- Note: the timestamp is the sender's clock at submission, bounded by the policy to ±15 minutes of the server; `created_at`
  and `permission_granted_at` remain the server times.
- Deleted session_ids: none.

### 2026-09-17 00:10 UTC — sign-up names off the API, author delete cleanup, saved_posts types, profiles DELETE grant
- Who: "last blockers before the owner click-through" session.
- `CREATE FUNCTION public.clinic_public_visitor_names(p_clinic uuid)` (SECURITY DEFINER, search_path public): user_id,
  name, username, avatar_url only for people with `clinic_who_visited.is_public` for that clinic (the "Show my name on
  this clinic's page" opt-in). EXECUTE revoked from PUBLIC and anon, granted to authenticated.
- `CREATE FUNCTION public.saved_posts_cleanup_on_post_delete()` + `AFTER DELETE` trigger on `posts`: removes
  `saved_posts` rows (post_type 'treatment') for the deleted post. `surgery_saves`, `surgery_likes`, `surgery_comments`
  already cascade from `surgery_posts`.
- `saved_posts_post_type_check` replaced: `post_type = 'treatment'` only (was skin_tea, look_tea, spill, treatment; 0 rows).
- `REVOKE DELETE ON public.profiles FROM anon, authenticated` (RLS already blocked it; no policy used it).
- Applied 00:20 UTC, before the app deploy (which is held behind another session's unreleased clinic-page work):
  `REVOKE SELECT (name) ON public.profiles FROM anon, authenticated`. The sign-up name is now readable only by the service
  role, by the user through their own auth record, and through `clinic_public_visitor_names` for the opt-in. The code still
  live selected `name` in four places; each degrades to no name (checked on production: Surgery Talk, a clinic page,
  Treatment Talk, a product page all load with no console error). INSERT/UPDATE (name) for authenticated are unchanged.
- Tested (rolled back): another user deleting an author's treatment / surgery / product post affects 0 rows; the author
  deletes each (1 row); the other user's saved treatment copy, surgery save and comment are gone afterwards; saved_posts
  type 'spill' rejected; deleting a profiles row denied.
- Deleted session_ids: none. No rows written.

### 2026-09-16 23:40 UTC (rows to 2026-09-17 00:05) — `treatment_videos` table (TikTok videos for treatment pages)
- Who: treatment-page video session (owner-approved schema, 2026-09-16).
- What: `CREATE TABLE public.treatment_videos` — videos showing what a treatment looks like, display material only.
  Columns: id, treatment_id (FK treatments), platform (`tiktok` only), platform_video_id (digits, unique per platform),
  source_url (GENERATED from the video id, so no handle can be stored), posted_at (platform's own time, nullable),
  disclosure text[] (allowlist ad, sponsored, gifted, pr_sample, brand_program, brand_owned, states_no_ad, invited,
  discount_code — this table only; social_review_tags unchanged), evidence (not null, rejects `@`, max 500), source
  (`scrape` | `owner_link`; scrape_run_id required for scrape, null for owner_link), display_approved (default false),
  display_slot (1–6), display_approved_at, created_at. Checks: approval, slot and approval time set together; unique
  (treatment_id, display_slot) where approved, so at most 6 displayed per treatment.
- No handle, username, display name, caption, follower, view or profile column. Clinic, injector and provider accounts
  are excluded before insert; their videos stay on clinic pages (`clinic_videos`, untouched).
- RLS enabled. `REVOKE ALL` from anon, authenticated; column SELECT (id, treatment_id, platform, platform_video_id,
  source_url, posted_at, disclosure, display_slot) to anon, authenticated; policy "Public reads approved treatment
  videos" (SELECT, using display_approved). No app-side write path. `sandbox_exec` keeps its default SELECT+INSERT.
- Not read by `treatmentReviews.ts`, `opinionAggregate.ts` or any count; never enters Worth it, floors or medians.
- Verified in pg_catalog (columns, 11 constraints, 3 indexes, policy, relacl, column ACLs). Tested in a block that
  raised at the end: duplicate slot, slot 7, `@` in evidence, scrape without run id, owner_link with run id, unknown
  disclosure and half approval rejected; invited/discount_code accepted; anon saw only the approved test row, was denied
  `evidence` and INSERT. 0 rows persisted (checked).
- Rows: 81 inserted, all display_approved = false (51 from the pilot on botox/morpheus8/hydrafacial, 30 from fillers,
  rejuran, skin-boosters), verified by md5 over every stored field. Video ids are kept out of this public file; the
  classification record is in the private pipeline repo.
- Deleted session_ids: none.

### 2026-09-16 (applied from Claude chat; recorded 2026-09-17) — clinic_intent_events checks for the restructured clinic page, server-stamped Results attestation
- Who: owner (Chi) via Claude chat. Recorded by the creator-videos session. Live and verified in pg_catalog; do NOT re-run.
- `clinic_intent_events_channel_check`: added `'youtube'` (Contact and links YouTube profile).
- `clinic_intent_events_surface_check`: added `'contact_links'` (Contact and links section) and `'clinic_posts'` (Videos
  section and its player).
- `clinic_intent_events_action_check`: added `'video_play'` (a tap that plays a clinic video inside Skintea).
- Function + trigger `clinic_submissions_stamp_results_authorization` (BEFORE INSERT on `clinic_submissions`): when
  `results_patient_authorization_at` is not null it is overwritten with `now()`. The client clock is never trusted.
  Verified: an anon insert with a client time 2 hours off was accepted and stored within 1 second of `now()`; rolled back,
  0 rows left. SQL: `sql/2026-09-16_clinic_submissions_results_authorization.sql` step 4 (pipeline repo).
- Deleted session_ids: none. No rows written.

### 2026-09-17 00:35–00:43 UTC — `clinic_videos` creator rows for Koreatown (70), thumbnails cached
- Who: creator-videos session (Chi's brief: fill "About this clinic" for the 52 listed Koreatown clinics).
- Rows: `clinic_videos` 1,087 → **1,157**: +70 `relationship = 'creator'` (51 Instagram, 19 TikTok; 15 clinics; 5
  `disclosed_paid`). INSERT only, run by the Lovable agent from `sql/2026-09-17_clinic_videos_creator_ktown.sql` (pipeline
  repo, md5 `bdee3433…`, upload ETag equal). Verified by query: key md5 over (clinic_id|source_url) Instagram `ee52600d…`,
  TikTok `f97fa585…` (equal to the local file); every row on a `passed` Koreatown clinic; official rows still 1,087.
- Source: Apify `apify/instagram-scraper` mentions feed of each clinic Instagram handle (run `cnek1tun2mNgvxLyj`, $0.49)
  and `clockworks/tiktok-scraper` video search by clinic name / name + LA / TikTok handle (run `CsDysdpha2jFVQr10`, $5.04);
  one-clinic tests $0.26. 350 candidates with a mechanical tie, every one read and decided
  (`data/clinics/clinic_videos_creator_ktown_decisions_2026-09-17.json`).
- `field_provenance`: views/likes/caption/author_handle `{published_source, url, recorded_at, detail}` (the shape the
  official rows use); `relationship {source: post_attribution, actor, run, dataset, signals[handle_tag|location_tag|caption_name]}`;
  `disclosure {paid_partnership_flag, signal, platform_ad}`; `thumbnail {source: platform_cdn, cdn_url}`.
- New server route `src/routes/api/public/cache-clinic-video-thumbnail.ts` (Lovable `dd528be`, allowlist fix `41a99bc`,
  md5 `34248142…`): pipeline-key only; stores creator-video thumbnails at `social-thumbnails/clinic-videos/<id>.<ext>` and
  UPDATEs `clinic_videos.thumbnail_url` (not a provenance-tracked column) to the public object. Run on the preview host:
  70 of 70 cached. Verified by JOIN against `storage.objects`: 70 objects exist, all non-empty (smallest 22,471 bytes),
  object name = row id.
- Deleted session_ids: none. No rows deleted.

### 2026-09-17 ~01:40 UTC — clinics: missing address / phone / hours / neighborhood / coordinates filled (15 listed clinics)
- Who: contact-fill session (Chi's brief "Fill missing address, phone, hours for listed clinics").
- What: guarded UPDATEs on 15 `passed` clinics, each only where the field was still empty, all-or-nothing, through
  `query_database` (postgres): `sql/2026-09-17_clinics_contact_fill_querydb.sql` (pipeline repo, md5 `0d6a904d…`).
  - 8 clinics had no address, phone, hours, neighborhood or coordinates: Beverly Wilshire Aesthetics, BHRC West Hollywood,
    BHRC West Los Angeles, Dr. Refresh Med Spa, Laureate Aesthetics, Me.LosAngeles Aesthetics, Skin Verse Medical Spa,
    The Skin Agency Beverly Hills. All five fields set; address, phone and neighborhood from each clinic's own page
    (`manual_web_check`, url + verbatim quote), coordinates from the US Census geocoder (`census_geocoder`, all exact
    matches with the same ZIP), hours as below.
  - 7 more got hours (and phone where it was empty): Seoul Clinic, Marina Medspa (+phone), NassifMD Medical Spa, Glow
    Aesthetic Center (+phone), My Botox LA Med Spa (+phone), True Jewel Cosmetic Center (+phone), Your Laser Skin Care (+phone).
  - Hours `[{day, hours}]`: from the clinic's own page; a day the site does not state (BWA Sat, Dr. Refresh Sun, NassifMD
    Sat/Sun) or states twice with different values (Glow Mon) was filled from Google Places, recorded in
    `field_provenance.hours.google_filled_days`. Your Laser Skin Care's site states no hours: all days `google_maps_scrape`
    (development-only).
- Google Places: Apify `compass/crawler-google-places`, 5 runs, $0.18 total (datasets in
  `data/clinics/contact_fill_2026-09-17/raw/`).
- Verified by query: md5 over id, every value written and every new provenance source/detail equals the local file
  (`595fb6de…`). Passed clinics without an address: 0. Without hours: 27 → 12 (no source states them; reasons in
  `data/clinics/contact_fill_2026-09-17/decisions.json`).
- Deleted session_ids: none. No rows deleted.

### 2026-09-17 20:25 UTC — clinic_treatments: 18 prices and 8 mappings read from the clinics' own websites
- Who: menu+price session (Chi's brief "Fill treatment menus and prices from clinic websites").
- What: one all-or-nothing `DO` block through `query_database` (postgres), 26 guarded statements —
  `sql/2026-09-17_clinic_treatments_menu_price.sql` in the pipeline repo, md5 `cc36e480…`, run exactly as committed.
  - 18 prices onto existing mappings (17 `UPDATE ... WHERE price_from IS NULL`) and 1 new mapping inserted with its
    price (R&J Medspa / laser-resurfacing). 7 clinics: Chungdam MS Clinic (botox $10/unit, PRP $400, RF microneedling
    $600, skin booster $300), Irene's Skintopia (laser resurfacing and Rejuran $650/session), Marina Medspa (botox
    $15/unit, HydraFacial $250/session — the non-member prices), NassifMD Medical Spa (PRP $700), R&J Medspa (CO2
    $500/session), Revive & Rejuvenate (botox $15/unit, filler $800/syringe), Skin Verse Medical Spa (botox $150,
    filler $750, IPL $250, CO2 $800 per area; peel $250 and PRP $650 per session).
  - 8 mappings with no price, each because the site names the treatment but publishes no standing price for it:
    BeyondSkin MedSpa, Giffen Health, Marina Medspa (IPL), Misarang Beauty & M Clinic, Polaris Medical Aesthetics,
    The Skin Agency Beverly Hills (chain-wide page, recorded as such), VIP Aesthetics, Vermont Med spa.
  - `field_provenance` per field: `{source: clinic_website_crawl, url, quote, detail, dataset, recorded_at}` — the exact
    page URL, the exact phrase the price came from, and the crawl date, as the price rules require. No price was written
    without an exact phrase on that clinic's own page.
  - Not written, recorded with the reason in `scripts/clinics/gen_menu_price_sql.py` `REJECT`: promotional and
    limited-time prices (Cleopatra, Sienna, Dermaster, Michelle's, Re:Lune, Sculpt), package- and membership-only
    pricing (IVE, Giffen, VIP, Formula Fig), unstated units (R&J botox "From $6"), general cost statements that are not
    the clinic's own price (NassifMD botox average, Skin Verse HydraFacial range, Vermont's Burlington VT quote), a
    booking-widget microsite (Viora), a site that contradicts itself (Irene's Scarlet SRF $750 vs $800), facial menu
    items that merely contain a peel or booster step, and template text.
- Source: Apify `apify/website-content-crawler`, cheerio, clinic sites only, 2026-09-17, dataset `Iuz9QJobeDAQR8Onb`,
  $0.40. No directory, no Google, no booking aggregator price, no other location of a chain.
- Verified by query, not by the tool's self-report: the 26 rows read back and md5-compared per row against the committed
  file (key, source, url, quote, detail, dataset, recorded_at) — all 26 identical; duplicate `(clinic_id, treatment_id)`
  pairs: 0. 9 rows inserted and 17 updated; `clinic_treatments` now 604 rows, 82 of them priced (was 64).
  Passed clinics with at least one price 22 → 29; with at least one mapping 98 → 100.
- Deleted session_ids: none. No rows deleted, no schema change.

### 2026-09-17 23:35 UTC — product_posts: three columns so Product Talk's composer stores what it asks for

- Who: pipeline session (Product Talk posting / one shared Talk card).
- What: `alter table public.product_posts add column if not exists when_to_use text, how_much text, watch_out text;`
  Three nullable text columns, no default, no constraint, no trigger change.
- Why: Product Talk posting was switched on in this session (`POSTING_ENABLED` and the localStorage store are gone;
  `src/routes/tea-products.tsx` now inserts into `product_posts` as the signed-in author). The Skin Tea composer already
  asked for "When to use" (AM / PM / AM + PM), "How much" and a warning line, and had nowhere to put them. The rule is
  that a form which can be filled in and saves nothing is never shown, so the choice was to delete the three fields or
  give them columns; the owner chose the columns (2026-09-17). Everything else the composer collects already had a home:
  `usage_duration` (the timeline choice), `post_type`, `tag`, `hashtags`, `steps`, `verdict`, `product_id`.
- Not changed, deliberately: no provenance trigger. These are the poster's own words about their own use, guarded by
  `enforce_signed_in_author` like the rest of the row, not a sourced claim about a product.
- Photos: nothing was added for them. `product_posts.photo_urls` stays `{}` on every insert — there is no storage bucket
  for post photos (only `clinic-submissions` and `social-thumbnails`), and the composer's old picker produced `blob:`
  URLs, which mean nothing once stored. Look Tea, whose whole point is the photo, stays closed with a notice; Skin Tea
  and Spill post the writing with the same "Photo uploads aren't open yet" line Treatment Talk uses.
- Grants: `information_schema.column_privileges` shows anon, authenticated, sandbox_exec and service_role each covering
  all 21 columns, so the three new ones inherited the table-wide grants; no grant statement was run. The RLS policies
  (`auth.uid() = user_id` on INSERT, own-row DELETE, public SELECT) are unchanged, and there is still no UPDATE policy.
- Verified by query, not by a tool's self-report:
  - `information_schema.columns` returns `when_to_use`, `how_much`, `watch_out`, all `text`, all nullable.
  - Guard still holds with the new columns in the insert list: an insert naming all three, run as `postgres` through
    `query_database` (so `auth.uid()` is null), was rejected by `enforce_signed_in_author` with
    "a review/post must be written by its signed-in author". Nothing was written, so there was nothing to clean up.
  - `product_posts` row count after the change: 0.
- Deleted session_ids: none. No rows deleted, no rows inserted.

### 2026-09-18 00:20 UTC — Talk schema: post_votes, post_updates, weekly_prompts, shelf_items columns, prompt_id

- Who: pipeline session (Talk blocks 4–10).
- What, each as its own statement, each verified against `pg_catalog` afterwards:
  - **`public.post_votes`** — `id`, `post_id`, `post_type` (check: product | treatment | surgery), `user_id`,
    `vote` (check: same | not), `skin_type`, `created_at`, `updated_at`; `unique (post_id, user_id)`
    (`post_votes_one_per_user`). RLS on, four policies: public SELECT; INSERT / UPDATE / DELETE only where
    `auth.uid() = user_id` — signed in only, one vote each, changeable, withdrawable.
  - **Trigger `post_votes_guard`** → `enforce_post_vote()` (SECURITY DEFINER, `search_path = public`), BEFORE
    INSERT OR UPDATE. It (a) rejects any row whose `user_id` is not the signed-in voter, (b) rejects a vote on a
    post that does not exist — `post_id` points at one of three tables so it cannot carry a foreign key, and this
    check stands in for one, (c) rejects an author voting on their own post, and (d) **overwrites `skin_type`
    with the voter's own `profiles.skin_type`, ignoring whatever the client sent**, so the per-skin-type
    breakdown cannot be steered by whoever sends the request. A voter with no skin type on their profile stores
    null and counts in the overall split only.
  - **`public.post_updates`** — `id`, `post_id`, `post_type` (same check), `user_id`, `label` (nullable: an entry
    with no label renders with its date alone, never a label the app invented), `body` NOT NULL, `created_at`.
    RLS on: public SELECT; INSERT and DELETE where `auth.uid() = user_id`. No UPDATE policy, matching the house
    state that there is no edit UI.
  - **Trigger `post_updates_author_guard`** → `enforce_post_update_author()` (SECURITY DEFINER), BEFORE INSERT:
    signed in as yourself, the post must exist, and **the post's author must be the writer** — an update by
    anyone else would read as the author's own words.
  - **`public.weekly_prompts`** — `id`, `question`, `opens_at`, `closes_at`, `active` (default false),
    `created_at`; check `closes_at > opens_at`; partial unique index `weekly_prompts_one_active` on `(active)
    where active`, so two banners cannot compete for the top of the feed. RLS on: public SELECT; ALL for admins
    (`profiles.is_admin`), the same shape as the `clinic_intent_events` admin read.
  - **`public.shelf_items`** — added `status text` and `sort_order integer`, plus check
    `shelf_items_status_check` (`status is null or status in ('repurchasing','testing','tossed')`).
    **Both nullable on purpose.** The table already held **10 rows** written before either column existed, and
    nobody ever said whether those products are being repurchased, tested or tossed. They keep null and the
    shelf renders them with no pill; backfilling a default would have invented a status for ten real rows.
    Nothing was deleted and no existing column was touched — the table also carries `product_name`, `brand`,
    `category`, `emoji`, `match`, `image_url`, `is_top_pick`, `is_public`, which this session did not change.
    Its existing policies already give the asked-for behaviour: public read gated on `is_public = true`, owner
    write on `auth.uid() = user_id`.
  - **`prompt_id uuid references weekly_prompts(id) on delete set null`** added to `product_posts`, `posts` and
    `surgery_posts` (one ALTER per table; all three foreign keys confirmed in `pg_constraint`).
- Not done, deliberately: **no `weekly_prompts` row was inserted.** The table is editorial copy, so seeding one
  to make the banner appear would be fabricated content. It stays empty and the banner renders nothing.
  `social_review_tags` was not touched in any way.
- Verified by query, not by a tool's self-report:
  - Columns, checks, the unique constraint, the partial index, all three foreign keys and every policy read back
    from `pg_class` / `pg_policy` / `pg_constraint` / `pg_attribute`.
  - Grants: anon, authenticated, sandbox_exec and service_role as expected on all three new tables; anon holds
    INSERT/UPDATE/DELETE grants but every write policy requires `auth.uid() = user_id`, which is null for anon.
  - Two inserts run as `postgres` (so `auth.uid()` is null) were rejected by the two guards. Nothing written.
  - **One rolled-back end-to-end block** using two real profile ids and `request.jwt.claims`, which raised at the
    end so the whole transaction aborted: post created by its author OK · author self-vote rejected · reader's
    vote stored with `skin_type = 'dry'` taken from their profile although the client sent
    `'LIED-ABOUT-SKIN'` · second vote by the same reader rejected (unique) · vote changed to 'not' OK ·
    non-author `post_updates` insert rejected · author's own update accepted · vote on a non-existent post
    rejected. Row counts after: `post_votes` 0, `post_updates` 0, `weekly_prompts` 0, all three post tables 0,
    `shelf_items` 10 with 0 having a status — the rollback left nothing behind.
- Note for the next session: `query_database` returned `499 request_cancelled` seven times during this work, and
  in six of those the statement had in fact been applied. A verification read taken immediately afterwards can
  also come back stale (an empty `pg_policy` result for policies that existed). Re-read before retrying, and
  prefer `if not exists` / `or replace` so a retry is harmless.
- Deleted session_ids: none. No rows deleted, no rows inserted.

### 2026-09-18 00:45 UTC — post_vote_split(), and post_votes SELECT narrowed to the voter's own row

- Who: pipeline session (Talk block 5, agreement voting).
- Why the SELECT policy changed: the owner's rule is that under 20 votes the percentages must never be
  **computed**, not merely hidden — "a 3-vote 67% cannot be read out of DevTools or a network response".
  The block-4 policy `"Anyone can read post votes"` defeated that on its own: any client could fetch the raw
  rows and divide them itself, whatever the app code did. So:
  - **Dropped** `"Anyone can read post votes"` (public SELECT).
  - **Added** `"Users read their own vote"` — `select using (auth.uid() = user_id)`. A voter reads their own
    row so the card can show which button is theirs; nobody reads anyone else's.
- **`public.post_vote_split(p_post_type text, p_post_ids uuid[])`** — SECURITY DEFINER, STABLE,
  `search_path = public`, `returns table (post_id uuid, total integer, is_open boolean, same_pct integer,
  not_pct integer, breakdown jsonb)`. EXECUTE granted to anon and authenticated. It is the only thing in the
  system that divides votes, and the two floors live inside it and nowhere else:
  - `min_split = 20`. Below it the function returns the count and **returns early** — `is_open = false` and
    `same_pct`, `not_pct`, `breakdown` are null because the division is never performed.
  - `min_skin = 5`. At or above the split floor, every one of the five skin types is listed so a reader can
    see which have nothing to say; a type under 5 votes carries `enough: false` with **both `n` and
    `same_pct` null** — not even the raw per-type count is returned.
  - Skin types are matched case-insensitively and `combo` is folded into `combination`, because
    `profiles.skin_type` is stored inconsistently across the three post tables.
- Verified by query, not by a tool's self-report. Three rolled-back blocks, each ending in a RAISE so the
  transaction aborted:
  1. **Floors.** 19 votes → `total=19, is_open=false, same_pct=null, breakdown=null`. The 20th vote → opens,
     45% / 55%. Then a controlled spread (oily 12 with 9 same, dry 5 with 1 same, sensitive 3) →
     `total=20, same=60%`; breakdown gave oily `n=12, 75%`, dry `n=5, 20%` (the capitalised `'Dry'` matched),
     and combination / sensitive / normal all `enough:false` with null count and null share — sensitive's
     three votes produced no figure of any kind.
  2. **Leak test, as the `anon` role.** With 3 votes on a post: `select count(*) from post_votes` returned
     **0 of 3** (RLS), and the RPC returned `total=3, is_open=false` with `same_pct`, `not_pct` and
     `breakdown` all null. A 3-vote "67%" is not obtainable by either route.
  3. Guards (from the block-4 entry) re-confirmed: self-vote, second vote, non-author update and vote on a
     missing post all rejected.
  Row counts after all three: `post_votes` 0, `posts` 0, trigger `post_votes_guard` still enabled.
- App side (Lovable `94ffe73`…`d370f2a`, six files, each `cp` md5-guarded before and after, `bunx tsgo
  --noEmit` and `bun run build` clean): `src/lib/postVotes.ts`, `src/components/TalkVoteBlock.tsx`, a
  `voteBlock` slot on `TalkPostCard`, and the three Talk routes. The client never divides; it renders what
  the function returns. A comment at the top of `postVotes.ts` says so, because a future "optimisation"
  that counts rows locally would quietly undo both halves of this.
- Deleted session_ids: none. No rows deleted, no rows inserted. `social_review_tags` untouched.

### 2026-09-18 01:30 UTC — posts.is_named (named or anonymous, the member's choice) and its username guard

- Who: treatment-video / treatment-page rework session, on Chi's explicit go (2026-09-18).
- Why: on Treatment Tea a member chooses whether a post shows their username or is anonymous. Anonymous is the
  default. The choice decides whether a real person's name sits next to a post about injectables, so it is a column the
  database enforces, not a string convention in `tags`. This overrules the earlier "Treatment Talk posts are
  nameless" rule (Chi, 2026-09-17). `profiles.name` stays revoked; only the username the member chose can show.
- What, each statement run as its own `query_database` call:
  1. `ALTER TABLE public.posts ADD COLUMN is_named boolean NOT NULL DEFAULT false`. `posts` had 0 rows. The column
     inherits the table grants (anon and authenticated SELECT/INSERT/UPDATE); the existing own-row RLS policies apply.
  2. `public.posts_enforce_named_username()`: plpgsql, SECURITY DEFINER, `search_path = public`. When a row has
     `is_named = true` on INSERT, or on an UPDATE that sets it or changes `user_id`, it raises `check_violation`
     unless `profiles.username` for that `user_id` is non-empty.
  3. `CREATE TRIGGER posts_named_requires_username BEFORE INSERT OR UPDATE ON public.posts FOR EACH ROW`.
  4. `REVOKE EXECUTE ON FUNCTION public.posts_enforce_named_username() FROM PUBLIC, anon, authenticated` (trigger
     functions do not need it; the trigger still fires for those roles, tested below).
- Verified by query, not by a tool's self-report: `pg_attribute`/`pg_attrdef` show `is_named boolean`, `attnotnull =
  true`, default `false`; `pg_trigger` shows the trigger enabled (`O`), the function `prosecdef = true` with
  `search_path=public`, and no EXECUTE for anon or authenticated.
- Test: one DO block run as `authenticated` with `request.jwt.claims` set to a real profile's id, ending in a RAISE so
  the whole transaction rolled back. Named insert with no username: rejected. Anonymous insert: accepted,
  `is_named = false`. Update of that post to named with no username: rejected. Username set inside the block, named
  insert: accepted, `is_named = true`. Afterwards `posts` 0 rows, profiles with a username 0.
- App side: the treatment page change that reads and writes the column is on branch
  `hold/2026-09-17-treatment-videos`, not on `main`. Until that merges, nothing writes `is_named`, so every post
  stays anonymous by the default.
- Deleted session_ids: none. No rows inserted or deleted.

### 2026-09-18 02:00 UTC — surgery_posts.is_named, talk_post_authors(); the user_id revoke dry-run (NOT applied)

- Who: pipeline session (Talk blocks), on Chi's instruction of 2026-09-18: Treatment and Surgery posts are named by
  default in the composer with an anonymous opt-out; reuse `posts.is_named` (the treatment-page session's column, not
  touched here), add the same to `surgery_posts`, never add `is_anonymous`.
- What, each statement as its own `query_database` call, each read back from `pg_catalog`:
  1. `ALTER TABLE public.surgery_posts ADD COLUMN IF NOT EXISTS is_named boolean NOT NULL DEFAULT false`. The default
     is write safety, not the UI default: a row written by code that asked nobody stays anonymous. `surgery_posts` had
     0 rows; nothing backfilled.
  2. `public.surgery_posts_enforce_named_username()` — plpgsql, SECURITY DEFINER, `search_path = public`. A **copy**
     of `posts_enforce_named_username()`, not a reuse: that function belongs to the treatment-page session, and
     sharing it would let a change made for `posts` silently change `surgery_posts`. Logic identical.
  3. Trigger `surgery_posts_named_requires_username` BEFORE INSERT OR UPDATE.
  4. `REVOKE EXECUTE` on that function from PUBLIC, anon, authenticated (mirrors theirs).
  5. **`public.talk_post_authors(p_post_type text, p_post_ids uuid[])`** — SECURITY DEFINER, STABLE, EXECUTE to anon
     and authenticated. Returns `(post_id, is_own, is_named, author_username, author_avatar_url, author_is_derm)`.
     `is_own` is a fact about the reader. The three `author_*` fields are returned **only for a named post**; for an
     anonymous post the function does not even join `profiles`. The raw `user_id` is never returned. Product posts
     count as named (Product Talk is always named). The Derm flag requires `field_provenance.is_derm {source,
     recorded_at}`, as `profiles_enforce_provenance` does, and now appears only on named posts: with so few verified
     derms, the badge on an anonymous post could point to the person.
- Verified: `pg_attribute`/`pg_attrdef` show `is_named boolean NOT NULL DEFAULT false` on `surgery_posts`; the trigger
  is enabled (`O`); the function is `prosecdef = true` with `search_path=public`; neither anon nor authenticated can
  execute it. Rolled-back test (username set inside the block, since no profile has one): member B sees the named
  post's username and nothing for the anonymous one; the author sees `is_own = true` on both; the anon role sees
  nothing for an anonymous surgery post; a named surgery post from a member with no username is rejected
  (`check_violation`). Afterwards 0 posts, 0 surgery_posts, 0 profiles with a username.
- **The revoke was dry-run, not applied.** In one transaction that aborted: `REVOKE SELECT` on `posts`,
  `surgery_posts`, `post_updates` from anon and authenticated, then `GRANT SELECT (<every column except user_id>)`.
  Against a seeded anonymous post in each table: anon `user_id` DENIED on all three; anon `select *` on posts DENIED;
  anon still reads the post itself; `talk_post_authors` returns no author to anon or to another member; another member
  filtering `posts` by `user_id` DENIED; the author deleting by id alone deleted 1 row (RLS decides). And the query
  `/skin-profile` uses today for "My posts" (`src/lib/userPosts.ts`, `.eq("user_id", userId)`) **fails**. After the
  rollback `has_column_privilege` confirms anon and authenticated can still read `user_id` on all three tables, so
  **the leak is still open at the database level** until the revoke is approved and applied.
- What applying the revoke would break on `main` as of `305ce59`: `src/lib/userPosts.ts` ("My posts" on
  `/skin-profile`), and `src/routes/treatments.$slug.tsx` line 374 (Treatment Tea feed selects `user_id` from
  `posts`). The second is the treatment-page session's file and reached `main` in `19cf565`…`1a12973` (see
  CLAUDE.md, Holds). Nothing on the SQL side breaks: every function touching the three tables is SECURITY DEFINER or
  never reads `user_id` (`ranking_soaring` names a CTE "posts" over `social_review_tags`; `surgery_likes_count_trigger`
  reads `id` and `likes_count`).
- Not in scope, reported: `surgery_comments.user_id` is publicly readable (policy `Surgery comments viewable by
  everyone`) and the Surgery Talk page selects it to label "You"; `surgery_likes` is publicly readable too. Both reveal
  who commented or liked, not who wrote the post.
- App side (Lovable `96127e6`…`305ce59`, six files, each `cp` md5-guarded, `tsgo` and `bun run build` clean): the Talk
  feeds no longer select `user_id`, delete by id, read authors through the function, and the Treatment and Surgery
  composers send `is_named` explicitly (starting on "Post as @username").
- Deleted session_ids: none. No rows inserted or deleted.

### 2026-09-18 07:05 UTC — user_id revoked from the client on posts, surgery_posts, post_updates (APPLIED); my_talk_post_ids()

- Who: pipeline session (Talk blocks), on Chi's go (2026-09-18): "An author leak on anonymous posts does not stay open
  because another session's file depends on it."
- Order, as instructed:
  1. **`public.my_talk_post_ids(p_post_type text) returns setof uuid`** — SECURITY DEFINER, STABLE,
     `search_path = public`; EXECUTE for authenticated only (revoked from PUBLIC and anon). Returns the signed-in
     member's own Treatment or Surgery post ids, newest first, limit 50; nothing when signed out. It answers only
     "which posts are mine", so it reveals nothing about anyone else.
  2. `src/lib/userPosts.ts` (`fetchUserPosts`, `/skin-profile` "My posts") reads through it and then by id, instead of
     `.eq("user_id", userId)`. Lovable `2e4a04d`, `cp` md5-guarded `d7effdc8…` → `22eef42e…`, `tsgo` clean.
  3. The revoke, one statement per call, table-level first because a table-level REVOKE also strips column grants:
     `REVOKE SELECT ON public.posts FROM anon, authenticated` then `GRANT SELECT (<the 15 other columns>)`;
     the same for `surgery_posts` (24 other columns) and `post_updates` (6).
- Verified: `has_column_privilege` shows `user_id` not readable by anon or authenticated on all three tables, table-level
  SELECT gone, every other column readable (15/15, 24/24, 6/6), and INSERT on `user_id` intact.
- Proof, one block that seeded and then aborted, **with inserts run as the `authenticated` role**, not postgres: the author's
  anonymous treatment post, surgery post and update all inserted; `my_talk_post_ids` returned the author's post. As `anon`:
  `posts.user_id`, `posts` `select *`, a filter on `posts.user_id`, `surgery_posts.user_id`, `surgery_posts` `select *` and
  `post_updates.user_id` all DENIED; `talk_post_authors` returned own=f, named=f and null username / avatar / derm;
  `my_talk_post_ids` DENIED; the post body still readable. As another member: filtering `posts` by `user_id` DENIED,
  `my_talk_post_ids` did not include the post, `talk_post_authors` returned no author. The author deleted the post by id
  alone (1 row). Afterwards 0 posts, 0 surgery_posts, 0 post_updates; the revoke stays.
- **Known breakage, accepted by Chi:** `src/routes/treatments.$slug.tsx` line 374 (Treatment Tea feed, the
  treatment-page session's file) selects `user_id` from `posts` and now fails until that session reads authors through
  `talk_post_authors('treatment', ids)`. Its insert in `TreatmentTea.tsx` has no `.select()` and still works.
- **Trap for every future session:** these three tables no longer have table-level SELECT for anon/authenticated. A
  column added to any of them is **invisible to the app until it is granted explicitly**: `GRANT SELECT (<new_col>) ON
  public.<table> TO anon, authenticated`. Never re-grant table-level SELECT: that brings `user_id` back.
- Left unchanged, recorded (Chi, 2026-09-18): `surgery_comments.user_id` and `surgery_likes` stay publicly readable.
- Deleted session_ids: none. No rows inserted or deleted.

### 2026-09-18 07:25 UTC — Quote tea: quoted_post_id on the three post tables, and its existence guard

- Who: pipeline session (Talk block 6), on Chi's instruction ("Add quoted_post_id the same way").
- What, one statement per call, each read back from `pg_catalog`:
  1. `ALTER TABLE ... ADD COLUMN IF NOT EXISTS quoted_post_id uuid` on `posts`, `surgery_posts` and `product_posts`.
     A quote points at a post **in the same table** (a Treatment post quotes a Treatment post), so one id is enough.
     **No foreign key, on purpose:** an author can always delete their own post, and `ON DELETE SET NULL` would
     silently erase the reference, leaving a quote that points at nothing. The id stays; the quote box says "The post
     this quotes was deleted by its author."
  2. `GRANT SELECT (quoted_post_id) ON public.posts / public.surgery_posts TO anon, authenticated` — required since
     the 07:05 revoke removed table-level SELECT on those two tables (the trap recorded in that entry). `product_posts`
     still has table-level SELECT and needed no grant.
  3. `public.enforce_quoted_post_exists()` — plpgsql, SECURITY DEFINER, `search_path = public`, EXECUTE revoked from
     PUBLIC, anon, authenticated. On INSERT, or on an UPDATE that changes `quoted_post_id`, it rejects a quoted id that
     does not exist in the same table (`foreign_key_violation`) and a post quoting itself (`check_violation`). It uses
     `tg_table_name`, so one function serves all three tables.
  4. Triggers `posts_quoted_post_exists`, `surgery_posts_quoted_post_exists`, `product_posts_quoted_post_exists`:
     BEFORE INSERT OR UPDATE OF `quoted_post_id`.
- Verified: all three columns `uuid`; all three triggers enabled (`O`); `quoted_post_id` readable by anon on all three;
  `user_id` still unreadable on `posts` and `surgery_posts`.
- Test, as the `authenticated` role in a block that aborted: another member's quote of an existing post accepted; a
  quote of a non-existent id rejected; a Treatment post quoting a Surgery id rejected; a self-quote rejected; the
  original's author then deleted it (1 row) and the quoting post still carried the id. Afterwards 0 rows.
- App side (Lovable `76f1760`…`ab3dce7`): `src/lib/talkQuotes.ts`, `src/components/TalkQuoteBox.tsx`, a `quoted`
  slot on `TalkPostCard`, and the three Talk routes plus `tea-products.$postId.tsx`. The quoted post's author comes
  from `talk_post_authors()` (an anonymous post stays anonymous inside a quote) and its split from `post_vote_split()`
  (nothing under 20 votes). No select includes `user_id`. `tsgo` and `bun run build` clean at `ab3dce7`; the four
  Talk and treatment routes render with no console errors and no REST response ≥ 400.
- Incident, no data affected: the treatment-page session's git push `111c0de` landed mid-batch. Lovable's sandbox
  branch went back to its parent and restored the old `TalkPostCard.tsx` for three commits (`8f9ad3c`, `fac90a4`,
  `a837517`) while GitHub kept the new one (`7692851`). Lovable's merge `67a5dc6` resolved it correctly, but the
  sandbox typecheck failed while the two histories were split. Coordinate a git push to `main` with any session that
  is mid-batch through Lovable.
- Deleted session_ids: none. No rows inserted or deleted.

### 2026-09-18 07:50 UTC — Post updates timeline: updates_seen_at on saves, length checks, cleanup on post delete

- Who: pipeline session (Talk block 7), on Chi's spec (updatable timeline on Treatment and Surgery posts; the author
  alone adds; everyone who saved the post is told in the app; no email).
- What, one statement per call, each read back from `pg_catalog`:
  1. `saved_posts.updates_seen_at` and `surgery_saves.updates_seen_at`: `timestamptz NOT NULL DEFAULT now()`. An
     update newer than it is new to that saver; opening the post's page sets it to now. Existing saves got the time of
     the ALTER (there were 0 updates, so nothing was hidden). Both tables keep table-level grants, so no column grant.
  2. Policy `"Users mark their own saves seen"` on `surgery_saves`: UPDATE to authenticated, USING and WITH CHECK
     `auth.uid() = user_id`. `saved_posts` already had an own-row ALL policy.
  3. `post_updates_body_length` CHECK `char_length(btrim(body)) BETWEEN 1 AND 2000`; `post_updates_label_length`
     CHECK `label IS NULL OR char_length(btrim(label)) BETWEEN 1 AND 40`. The table held 0 rows.
  4. `public.delete_post_updates_on_post_delete()` (plpgsql, SECURITY DEFINER, `search_path = public`, EXECUTE
     revoked from PUBLIC, anon, authenticated) and AFTER DELETE triggers `posts_delete_updates`,
     `surgery_posts_delete_updates`, `product_posts_delete_updates`. `post_updates` has no foreign key (it serves three
     tables), so without this an author's updates outlived the post they deleted.
- Unchanged: `post_updates` policies (anyone reads; author inserts; author deletes), `enforce_post_update_author`, and
  the 07:05 revoke (`user_id` still unreadable by the client).
- Test, in a block that aborted: the author added a Treatment and a Surgery update; a blank body and a 41-character
  label were rejected; another member's update on that post was rejected ("only the author of the post may add an
  update to it"); that member saved both posts and updated `updates_seen_at` on both (1 row each) and saw 1 unseen
  update; anon read both updates and was denied `user_id`; deleting both posts left 0 updates. Afterwards 0 rows.
- App side (Lovable `92f42f8`…`3681a77`): `src/lib/postUpdates.ts`, `src/components/TalkUpdateTimeline.tsx`, new
  post pages `src/routes/treatment-talk_.$postId.tsx` and `src/routes/surgery-talk_.$postId.tsx` (the trailing
  underscore keeps them outside the feed layout), a link under each feed card with the update count and a "New" mark,
  and a "N new updates" pill on /skin-profile Saved Posts (`src/lib/userPosts.ts`, `src/routes/skin-profile.tsx`).
  `src/integrations/supabase/types.ts` was regenerated by Lovable (`d6a8f12`). `tsgo` and `bun run build` clean;
  the feeds, both post pages (missing-post state) and /tea render with no console errors and no response >= 400.
- Deleted session_ids: none. No rows inserted or deleted.

## 2026-09-29

### 2026-09-29 — clinic_social_reviews staging (pipeline session, Chi's go) [drafted by pipeline session 2, which could not push; copied verbatim by session 3]

Why: all 153 scraped rows (Google 142, Reddit 11) were publicly readable. anon could read 112 full rows through the
table and all 153 through the view, including 104 `regret_reason` values. Chi's decision: nothing scraped is public
without per-row approval, and `regret_reason` is internal only.

1. `ALTER TABLE public.clinic_social_reviews ADD COLUMN display_status text NOT NULL DEFAULT 'staging'
   CHECK (display_status IN ('staging','live','rejected'))`. Afterwards all 153 rows are `staging` (checked by GROUP BY).
2. `ALTER POLICY clinic_social_reviews_public_read ON public.clinic_social_reviews USING (display_status = 'live' AND
   NOT (field_provenance ? 'display_hold'))`. It was `NOT (field_provenance ? 'display_hold')`. Roles unchanged (public).
3. `DROP VIEW public.clinic_social_reviews_public` + `CREATE VIEW` with the same columns minus `regret_reason`, plus
   `WHERE display_status = 'live'`. Owner postgres. No reloptions (not security_invoker, same as before). Grants came back
   identical through default privileges: anon/authenticated arwdm, sandbox_exec ar.
4. Verified as anon and as authenticated: table 0 rows, view 0 rows. As owner: 153 rows, all staging.

Nothing was deleted. Existing rows by run: google g0xG7jSWoE1wJ9zsq 32 (tagged 09-23), google IEqjnjpD34k4h1PJG 110,
reddit 5dKPgFuazmln4eboQ 7, nwjskmvnpUgTxaNCo 2, XdpqZPdzmM17nRyAg 2 (all tagged 09-29). Total 153.

**Open, reported, not changed:** anon and authenticated hold INSERT/UPDATE/DELETE on the view, and the view is
auto-updatable and runs with its owner's rights, which bypasses RLS. Test run as anon inside a rolled-back
transaction, against non-existent ids: UPDATE and DELETE through the view were both accepted with no permission error.
Right now 0 rows are `live`, so there is nothing to reach. Once a row goes live, anon could edit its
verdict, sentiment and other plain columns or delete it through PostgREST. Proposed fix:
`REVOKE INSERT, UPDATE, DELETE ON public.clinic_social_reviews_public FROM anon, authenticated;` and the same on the
table (RLS has no write policy there, so writes are already rejected, but the grants are unnecessary).

### 2026-09-29 — clinic_social_reviews: write grants revoked, view made security_invoker (pipeline session, Chi's go) [drafted by pipeline session 2, which could not push; copied verbatim by session 3]

Why: the view ran with owner rights (bypassing RLS), was auto-updatable, and anon/authenticated held INSERT/UPDATE/DELETE
on it. A rolled-back test as anon confirmed UPDATE and DELETE through the view were accepted. Chi approved the fix.

One statement per call:
1. `REVOKE INSERT, UPDATE, DELETE ON public.clinic_social_reviews_public FROM anon, authenticated`
2. `REVOKE INSERT, UPDATE, DELETE ON public.clinic_social_reviews FROM anon, authenticated`
3. `ALTER VIEW public.clinic_social_reviews_public SET (security_invoker = true)`

Resulting ACL on both objects: anon=rm, authenticated=rm (SELECT + MAINTAIN), sandbox_exec=ar, postgres and
service_role unchanged. View reloptions: `security_invoker=true`.

Verified:
- As anon, in a rolled-back transaction: UPDATE and DELETE on the view, and UPDATE, DELETE and INSERT on the table, each
  failed with `42501 permission denied`.
- As anon: SELECT on the table 0 rows, on the view 0 rows.
- As owner: 153 rows, all `staging`, 0 `live`.
- Behaviour check, rolled back: after setting one row without a hold and one row with a `display_hold` to `live`, anon
  sees exactly 1 row in the table and 1 in the view, with 0 `is_summary_only` rows.

Consequence: the view is now filtered by the table's RLS, so a held row never reaches anon, even in summary form. The
view's `is_summary_only` branch is therefore dormant for anon and authenticated. Showing held reviews as summaries
would need a separate decision and a policy change.

Not changed: anon/authenticated still have MAINTAIN (`m`) on both objects, from Supabase default privileges.

### 2026-09-30 ~00:00 UTC — clinic_social_reviews: 72 Google reviews inserted as staging (pipeline session 3, Chi's brief)
- Who: skintea-pipeline session 3 (Google review import, Koreatown clinics).
- What: INSERT of 72 rows into `public.clinic_social_reviews`, `platform = 'google'`, `scrape_run_id = 'pJ6Q81wtCVjIkXmB5'`
  (Apify dataset `YBwdKQ8soA9AjPfpf`, `compass/crawler-google-places`, reviewsSort lowestRanking), all
  `display_status = 'staging'`. 21 carry `field_provenance.display_hold`. `content` is the raw Google `text`, unmodified.
  `clinic_id` resolved in SQL from `clinics.google_place_id` (37 places, each exactly one passed clinic; 18 clinics got rows).
  Every statement `ON CONFLICT (clinic_id, source_url) WHERE source_url IS NOT NULL DO NOTHING`.
- How: `sql/2026-09-29_clinic_social_reviews_google_YBwdKQ8soA9AjPfpf.sql` in skintea-pipeline (md5 `594af57b…`), by
  presigned upload to the Lovable agent (ETag = md5), psql as `sandbox_exec`, one transaction with a guard (exactly 72
  staging rows for the run, or rollback).
- Why: review evidence for clinic pages. Nothing is public: the RLS policy and `clinic_social_reviews_public` show only
  `live` rows, and only Chi moves a row to live.
- Verified: byte-exact over all 72 rows (aggregate md5 of `source_url:md5(content)` = `4a118007…` in the DB and from the
  raw file); 72 staging; as anon, table 0 and view 0; owner total 153 → 225.
- Skipped, not inserted: 537 of 609 fetched (5-star 446, empty 67, no substance 16, third-party 3, different business 2,
  staff the clinic says does not work there 1, Peony 2). Peony's `google_place_id` looks wrong (its reviews are a day spa
  and a New York nail salon); its 2 existing rows (`f78e3ac2…`, `0d5b9734…`, run g0xG7jSWoE1wJ9zsq) are left for Chi.
- Not changed: RLS, grants, views, schema, `clinic_skin_scores`.
- Deleted session_ids: none. No rows deleted or updated.

### 2026-10-01 ~05:00 UTC — profiles SELECT back to columns, quiz_responses UPDATE revoked, claim_quiz_response needs the quiz session (pre-publish audit session, Chi's go)
- Who: skintea-pipeline pre-publish audit session.
- Why: migration `20260923024541` (Lovable, Home rebuild) ran `GRANT SELECT ON public.profiles TO authenticated`. A table-level
  grant overrides the column list from 2026-09-14/17, and the SELECT policy is `true`, so every signed-in user could read
  every member's `email`, sign-up `name` and `is_member` (live in the database since 2026-09-23, whatever was deployed).
- `REVOKE SELECT ON public.profiles FROM authenticated`, then `GRANT SELECT (id, user_id, username, avatar_url, skin_type,
  is_derm, field_provenance, created_at, updated_at, is_admin) ON public.profiles TO authenticated`. `is_admin` stays
  because the admin RLS policies (clinics, treatments, retailers, clinic_intent_events, ...) read it as the caller. anon
  unchanged. Verified as authenticated (rolled back): email, name, is_member denied (`42501`); username and is_admin
  readable; the admin-policy subquery on clinic_intent_events runs. Applied with Chi's explicit yes in chat.
- Code that read `profiles.name` for the signed-in user (`src/lib/account.functions.ts`, Home) now reads the user's own
  auth record (`claims.user_metadata`), the same as /skin-profile.
- `REVOKE UPDATE ON public.quiz_responses FROM authenticated` (granted by `20260923022535` / `20260923024541`; no UPDATE
  policy existed, and the only writer is the SECURITY DEFINER `claim_quiz_response`). Result: authenticated SELECT only.
- `CREATE FUNCTION public.claim_quiz_response(p_share_slug text, p_session_id text)` (SECURITY DEFINER, search_path
  public): claims a result only when `leads.session_id` of the result's lead equals the caller's quiz session. The old
  one-argument version let any signed-in holder of a share link take someone else's result. EXECUTE: authenticated,
  service_role (revoked from PUBLIC, anon). Home sends the lead session id (`getLeadSessionId()`).
- **Not done (needs Chi's go; blocked by the permission check):** `DROP FUNCTION public.claim_quiz_response(text)`. Until
  it is dropped the old hole stays open through a direct RPC call.
- Deleted session_ids: none. No rows written or deleted.

### 2026-10-02 — clinic_social_reviews: 2 Peony rows rejected (pre-publish audit session, Chi's go)
- Who: skintea-pipeline pre-publish audit session.
- What: `UPDATE public.clinic_social_reviews SET display_status = 'rejected'` (+ `field_provenance.rejected {by, recorded_at,
  reason}`) on `f78e3ac2-4dbe-479c-916e-5d2814e972b3` and `0d5b9734-359c-42f2-b75c-667a2d166efb` (run g0xG7jSWoE1wJ9zsq),
  guarded to exactly 2 staging rows of Peony Skin Care Center.
- Why: both reviews are one reviewer's text about other businesses (a day spa; a nail salon near Times Square). Peony's
  `google_place_id` (`ChIJ_714X33HwoARhyVyzeybxqY`) is kept: all six 2026-08 scrape records for that id carry Peony's name,
  address (966 S Western Ave #204) and Instagram site. Chi's decision.
- Verified: those 2 rows `rejected`; table totals staging 223, rejected 2, live 0.
- Deleted session_ids: none. No rows deleted.

## 2026-12-06

### 2026-12-06 — Look Tea and post card redesign: schema
- Who: owner-applied live database change; recorded by the app session on 2026-12-07. No SQL or migration was run while recording it.
- What:
  - `public.product_posts` gained nullable `title text` and `loved text` columns.
  - New table `public.product_post_items`: `id uuid` primary key default `gen_random_uuid()`; `post_id uuid NOT NULL`
    references `product_posts(id)` ON DELETE CASCADE; `position smallint NOT NULL` CHECK 1–20; nullable `product_id uuid`
    references `products(id)` ON DELETE SET NULL; nullable `free_name text` (1–120 characters, used when the product is not
    in the catalog; these rows double as the catalog add-request list); nullable `shade text` (1–80 characters);
    `verdict text NOT NULL` CHECK one of `Repurchased`, `Would buy again`, `On the fence`, `Wouldn't repurchase`;
    `is_pr boolean NOT NULL DEFAULT false`; nullable `pin_x` and `pin_y numeric(4,3)`, each CHECK 0–1 for the numbered tag's
    position on the main photo; `created_at timestamptz DEFAULT now()`. A CHECK requires `product_id` or `free_name`;
    `(post_id, position)` is unique; `product_id` is indexed. RLS is enabled: anyone may SELECT; authenticated users may
    INSERT and DELETE only when the parent `product_posts` row belongs to `auth.uid()`; there is no UPDATE policy.
  - `public.posts` (Treatment Talk) and `public.surgery_posts` gained nullable `loved text` and nullable `clinic_id uuid`
    references `clinics(id)` ON DELETE SET NULL. Column-level SELECT, INSERT and UPDATE grants on these two columns were
    added for anon and authenticated, matching the other columns. `user_id` remains un-selectable.
  - `public.saved_posts` CHECK constraint `saved_posts_post_type_check` now allows `post_type IN ('treatment', 'product')`;
    it previously allowed only `treatment`.
  - Storage gained public bucket `post-photos`, with an 8 MB limit and jpeg, png, webp and heic allowed. Policies on
    `storage.objects` allow authenticated users to INSERT and DELETE only objects whose first folder is their own `auth.uid()`.
- Why: schema support for Look Tea, post cards, product saves and post photo uploads.
- Deleted session_ids: none. No rows deleted.
Recorded via migration tool (idempotent, no-op on live). The post-photos bucket itself is not in the migration because the migration tool does not accept bucket inserts; it exists in the live project.

## 2026-12-13

### 2026-12-13 — My Shelf: Look Tea fields on shelf_items
- Who: app session, through the migration tool (`drizzle/migrations/0001_shelf_items_look_tea_fields.sql`, idempotent).
- What: `public.shelf_items` gained `is_pr boolean NOT NULL DEFAULT false`, nullable `rebought_at timestamptz`,
  nullable `shade text`, and nullable `source_post_id uuid` references `product_posts(id)` ON DELETE SET NULL
  (constraint `shelf_items_source_post_id_fkey`), plus index `shelf_items_source_post_id_idx`. No policy or grant changed.
- Existing rows: the 13 existing rows were not modified or backfilled; they read `is_pr = false` from the column default
  and NULL for the other three columns.
- Not changed: the existing unique constraint `shelf_items_user_id_product_id_key (user_id, product_id)` is still in
  place, so one user cannot yet hold two shelf rows for the same catalog product in different shades.
- Why: items from a user's own Look Tea post are added to their shelf (PR mark, "I bought it again", shade, source post).
- Deleted session_ids: none. No rows deleted.

### 2026-12-13 — Look Tea: fire, comments, several photos, shelf row per shade
- Who: app session, through the migration tool (`drizzle/migrations/0002_look_tea_fire_comments_photos.sql`, idempotent).
- What:
  - `public.shelf_items`: unique constraint `shelf_items_user_id_product_id_key (user_id, product_id)` dropped and replaced
    by unique index `shelf_items_user_product_shade_key (user_id, product_id, coalesce(shade, ''))`. One user can now hold
    one shelf row per shade of a catalog product; a NULL shade counts as one value. No row was modified.
  - `public.product_post_items` gained `pin_photo smallint NOT NULL DEFAULT 0` CHECK 0–3: the 0-based index of the photo
    the number pin sits on. Existing rows read 0 (the first photo).
  - New table `public.product_post_fires`: `post_id uuid` references `product_posts(id)` ON DELETE CASCADE, `user_id uuid`,
    `created_at timestamptz DEFAULT now()`, primary key `(post_id, user_id)`, index on `user_id`. RLS: authenticated users
    SELECT, INSERT and DELETE only rows where `user_id = auth.uid()`. No anon grant: nobody can read who fired a post.
  - New table `public.product_post_comments`: `id uuid` primary key, `post_id uuid` references `product_posts(id)` ON
    DELETE CASCADE, `user_id uuid`, nullable `parent_id uuid` references `product_post_comments(id)` ON DELETE CASCADE,
    `content text` CHECK 1–1000 characters after trimming, `created_at timestamptz DEFAULT now()`. Indexes on
    `(post_id, created_at)`, `parent_id`, `user_id`. RLS: anon and authenticated SELECT all (every Product Talk post is
    public); authenticated INSERT with `user_id = auth.uid()`; authenticated DELETE when the comment is their own or the
    post belongs to them. No UPDATE policy.
  - Trigger `product_post_comments_guard` (BEFORE INSERT, function of the same name): trims the content, requires a
    reply's parent to be on the same post, and re-attaches a reply to a reply to the top-level comment.
  - Function `public.look_post_counts(uuid[])` (SECURITY DEFINER, STABLE): returns `post_id, fire_count, comment_count`
    per post; EXECUTE granted to anon, authenticated and service_role, revoked from PUBLIC. It returns totals only.
- Why: fire, comments and share on Look Tea posts, up to 4 photos per look with pins on any photo, and shelf rows per shade.
- Deleted session_ids: none. No rows deleted.
- Follow-up, same day (`drizzle/migrations/0003_look_tea_social_grants.sql`, idempotent): the default table privileges on
  the two new tables were narrowed to what the rules need. `product_post_fires`: nothing for anon; SELECT, INSERT, DELETE
  for authenticated. `product_post_comments`: SELECT for anon; SELECT, INSERT, DELETE for authenticated. No data changed.

### 2026-12-13 — Look Tea redesign: product slots and hashtag usage
- Who: app session, through the migration tool (`drizzle/migrations/0004_look_tea_slots_hashtags.sql`, idempotent).
- What:
  - `public.product_post_items` gained nullable `slot text` with CHECK `product_post_items_slot_check`: NULL or one of
    `skin_prep, base, cheeks, eyes, brows, lips, setting, tools, other`. Existing rows read NULL (posted before slots).
  - New function `public.product_post_hashtags(p_prefix text, p_days integer, p_limit integer)` (SQL, STABLE, SECURITY
    INVOKER): returns `hashtag, post_count` over `product_posts.hashtags`, lower-cased with the leading `#` removed,
    optionally only tags starting with `p_prefix` and only posts of the last `p_days` days; at most 50 rows. EXECUTE
    granted to anon, authenticated and service_role, revoked from PUBLIC. It returns totals only.
- Why: the Look Tea form now adds products per slot and suggests real hashtags ("Popular now" = last 90 days).
- Not changed: `product_posts.loved`, `watch_out` and `tag` stay; the Look Tea form no longer writes them.
- Deleted session_ids: none. No rows deleted or modified.

### 2026-12-13 — Look Tea: up to 30 products per look
- Who: app session, through the migration tool (`drizzle/migrations/0005_look_tea_30_products.sql`, idempotent).
- What: CHECK `product_post_items_position_check` on `public.product_post_items` was dropped and re-added as
  `position >= 1 AND position <= 30` (it was `<= 20`). There is no trigger or other count limit on the table.
- Why: a full face needs more than the form's old limit of 12; the form now allows 30 (`LOOK_MAX_PRODUCTS`).
- Deleted session_ids: none. No rows deleted or modified (highest existing position: 12).

### 2026-12-13 — Look Tea: no product limit per look
- Who: app session, through the migration tool (`drizzle/migrations/0006_look_tea_no_product_limit.sql`, idempotent).
- What: CHECK `product_post_items_position_check` on `public.product_post_items` was dropped and re-added as
  `position >= 1` only (it was `position >= 1 AND position <= 30`). `position` stays NOT NULL and UNIQUE per post.
- Why: owner decision, a look has no maximum number of products; the form's limit (`LOOK_MAX_PRODUCTS`) was removed too.
- Deleted session_ids: none. No rows deleted or modified.

### 2026-12-13 02:02-02:06 UTC — Armani Beauty catalog import (fragrance, body, skincare, candles)
- Who: catalog import session (Claude Code), through `query_database`. Recorded afterwards by a docs session on Chi's
  instruction; no SQL was run while recording it.
- What: +71 `products` rows for Armani Beauty (Fragrance / Perfume 50, Fragrance candles 4, Body 5, Skincare 12),
  `source = 'manual_verified_brand_site'`, each with one brand_site `product_retailer_links` row.
  Earlier the same day the same session deleted 49 Armani Beauty / Cetaphil catalog rows: 45 size duplicates (including
  Luminous Silk Natural Glow Blurring Foundation 0.6 oz. / 18 mL x44 and Vertigo Lift Mascara Mini) and 4
  gift set / kit / pack rows. Backup: `data/backup_2026-12-13/` in that session's local folder (not in this repo).
- Why: complete the official Armani Beauty US catalog; one row per shade, full size only, no sets or kits.
- Deleted session_ids: none. Deleted rows: 49 `products` rows listed above (ids in the backup); their
  `product_retailer_links` rows cascaded.

### 2026-12-13 ~17:30 UTC — Armani Beauty: rows outside the catalog purpose removed, two subcategories set
- Who: chat session; Chi approved in chat.
- What: deleted 7 Armani Beauty `products` rows that do not fit the catalog purpose:
  - 4 Armani/Privé scented candles: `998cbec1-cdfa-4702-8f3d-138e916eceaa`, `bf126f34-75c5-465c-bd01-1acc1bedaa6b`,
    `c07bbdbe-1a23-42a6-8cb1-74d5a5580706`, `59c15cc5-9073-4f6a-9aa1-cfea7866b467`
  - 3 men's grooming items: `6c02bd34-49c9-4e9e-97b1-e654b93d6261` (After Shave Balm),
    `1c4f171b-27ce-4aaf-9c45-94deba8252cd` and `a97ff535-7330-4e16-b019-3e7efe055a1b` (Deodorant Sticks)

  Their 7 brand_site `product_retailer_links` rows cascaded. No user references before deletion (shelf, wishlist,
  saved, posts, tags, clicks, concerns, post items all 0).
  Set `subcategory = 'Toner'` on Crema Nera Acqua Pantelleria Hydra-Plumping Treatment Lotion
  (`84c0f124-ecb8-4ca3-bb08-b3be27bdf899`) and Crema Nera Acqua Reviscentalis (`26891d4c-52e7-402b-9be7-b22746fad57d`).
- Why: the catalog holds things a person puts on their face or body for a look (CATALOG PURPOSE, skintea-pipeline
  CLAUDE.md, owner 2026-12-13); candles and men's grooming items with no look use are out.
- Result: Armani Beauty 258 rows, none with a NULL subcategory.
- Deleted session_ids: none. Deleted rows: the 7 `products` ids above.

### 2026-12-13 17:51:32 UTC — product_categories: three values added (false-lashes, lash-adhesive, makeup-tool)
- Who: approved by the owner (Chi); run by a claude.ai chat session as an INSERT through Lovable `query_database`.
  Recorded by a docs session on Chi's instruction; no SQL was run while recording it.
- What: 3 rows added to `public.product_categories`, all level 2, all with `created_at` 2026-12-13 17:51:32 UTC:
  - `false-lashes`: parent `eye-makeup`, `sort_order` 50
  - `lash-adhesive`: parent `eye-makeup`, `sort_order` 60
  - `makeup-tool`: parent `goods`, `sort_order` 10 (the first child category under `goods`)

  These are the False Lashes / Lash Adhesive / Makeup Tool values the 2026-12-12 catalog rows already used before they
  existed in `product_categories`.
- Why: a category or subcategory value must exist before catalog rows use it (CATALOG PURPOSE, skintea-pipeline
  CLAUDE.md, owner 2026-12-13).
- Deleted session_ids: none. No rows deleted or modified.

### 2026-12-16 — Look Tea fifth verdict and optional per-product duration
- Founder approved stage 1; applied through the migration tool.
- `product_post_items_verdict_check` widened with `Just got it`; added nullable `how_long` with five allowed values (First try, 2 weeks, 1 month, 3+ months, Used it up).
- Existing rows and slots unchanged; no backfill or test posts. Access rules unchanged.
- Migration: `drizzle/migrations/0007_look_tea_just_got_it_how_long.sql`.

### 2026-12-16 — Shared post form stage 2a: link, tip, kind, optional rating on someone else's link
- Founder approved the plan; applied through the migration tool.
- `product_posts`: added `link_url`, `link_platform` (instagram, tiktok, youtube, x, threads), `link_owner` (mine, other),
  `is_tip` (boolean, default false), `kind` (quote, B1, C1, C2, C5, D1, D2; nullable). CHECKs: link fields are all set or
  all empty and the address is https; someone else's X or Threads link is refused; kind `quote` matches `link_owner`
  'other'; a tip cannot be someone else's link.
- `product_post_items.verdict`: NOT NULL dropped. New trigger `product_post_items_verdict_rule`
  (`enforce_item_verdict_rule()`) refuses a null verdict unless the post's `link_owner` is 'other'.
- Backfill of `kind` on the 4 existing posts (asked for by the founder): `ad35e901` B1, `68062f8d` B1, `a3ec5634` B1,
  `322c1725` C1. No other column on those rows changed. No rows deleted, no test posts.
- Access rules unchanged.
- Migration: `drizzle/migrations/0008_shared_post_form_2a.sql`.

### 2026-12-16 — Shared post form stage 2b: link details, cover and status
- Founder approved the plan; applied through the migration tool.
- `product_posts`: added `link_author`, `link_title`, `link_cover_path`, `link_is_short` (boolean, default false),
  `link_status` (ok, removed, unknown), `link_checked_at`. CHECKs: the cover path can only be `posts/<post id>.jpg`;
  link details can only exist on a post with a link. Index `product_posts_link_check_idx` on `link_checked_at` for
  posts with a link.
- New trigger `product_posts_reset_link_details` (BEFORE INSERT): a new post always starts without link details and
  with status `unknown` when it has a link; only server code writes these columns afterwards.
- No existing row has a link; no backfill, no rows changed or deleted, no test posts. Access rules unchanged.
- Storage: covers are written by the server to the existing `social-thumbnails` bucket under `posts/`; no bucket or
  policy change.
- Migration: `drizzle/migrations/0009_shared_post_form_2b.sql`.

### 2026-12-16 23:56 UTC — Shared post form stage 3a: routine order and similar pairs
- Who: Lovable session, applying the owner's exact approved migration through the migration tool.
- What: `product_post_items` gained nullable `routine_order` and `similar_to_position` (smallint), plus
  `routine_am` and `routine_pm` (boolean, NOT NULL, default false). CHECKs require routine order to be at least 1
  when set, and Similar to position to be at least 1 and different from the item's own `position` when set.
  `product_posts_kind_check` now also accepts C3 and C4, retaining all existing kinds and nullable kind.
- Why: routine order and AM/PM flags hold the optional "In this order" routine (skincare, 2 or more products);
  `similar_to_position` points to another item of the same post ("Similar to"). C3 represents similar pairs and
  C4 represents a routine. These meanings are for the separately developed app code; this migration adds only
  the approved columns and CHECKs.
- Existing stored values and access rules unchanged; new columns use NULL or false defaults. No backfill,
  test posts, test accounts, seed data, or app code changes. Generated database types refreshed.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0010_shared_post_form_3a_order_similar.sql`.

### 2026-12-17 00:06 UTC — Shared post form stage 3b: look/tip pages and tried-it connections
- Who: Lovable session, applying the owner's approved SQL unchanged through the migration tool.
- What: created `post_pages` for Skintea's own look and tip pages, with name normalization, unique
  `(kind, name_key)` and unique `(kind, source_url)` for non-NULL links. Names require 2–120 characters and
  letters or digits; optional source URLs require HTTPS and at most 2,000 characters.
- Access: everyone can view pages; signed-in members can create pages under their own account; only admins
  can update or delete pages. RLS, the four policies, and effective read/create/update/delete grants verified.
- `product_posts` gained nullable `page_id`, `tried_post_id`, and `tried_result`, with indexed foreign keys
  using ON DELETE SET NULL. Allowed results: Worked, Kind of, Didn't work for me. CHECKs require a connection
  for a result and prohibit a post trying itself; kind now also accepts C5T (tried).
- The connection trigger requires `tried_post_id` to reference a C5 tip post. When a result has no
  `tried_post_id`, its `page_id` must reference a tip page, exactly as specified in the approved SQL.
- Why: `page_id` supports the card's page connection line; `tried_post_id` and `tried_result` connect a
  tried-it post to a tip. App code is being developed separately and was not changed here.
- Existing stored values unchanged; no backfill or test data. `post_pages` verified empty. Generated
  database types refreshed; columns, constraints, indexes, triggers and access rules verified by reads only.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0011_shared_post_form_3b_pages.sql`.

### 2026-12-17 00:08 UTC — Stage 3b follow-up: A2/B3 kinds and link-page uniqueness
- Who: Lovable session, applying the owner's approved SQL unchanged through the migration tool.
- What: `product_posts_kind_check` now also accepts A2 (guessing a look's products) and B3 (recreating a look),
  retaining all previously allowed kinds and nullable kind. Recreated `post_pages_kind_name_key_idx` as a
  unique `(kind, name_key)` index only WHERE `source_url IS NULL`.
- Why: pages created by name stay unique by normalized name; different linked videos may share a title.
  The existing unique `(kind, source_url)` index for non-NULL links remains unchanged.
- Verified the expanded kind CHECK, both uniqueness indexes, and that `post_pages` remains empty.
  Existing stored values and access rules unchanged; no test data, backfill, or app code changes.
  Database types regenerated; output unchanged because these CHECK/index changes do not alter type shapes.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0012_shared_post_form_3b_kinds_and_link_pages.sql`.

### 2026-12-17 00:52 UTC — Shared post form stage 3c: Instead of catalog product
- Who: Lovable session, applying the owner's approved SQL unchanged through the migration tool.
- What: `product_post_items` gained nullable `instead_of_product_id`, referencing `products(id)` with
  ON DELETE SET NULL. `product_post_items_instead_of_check` requires the reference to be NULL or different
  from the item's own `product_id`.
- Why: on a recreation of a look (kind B3), an item may name the original look's catalog product it replaces
  ("Instead of"). The foreign key requires a catalog product; the CHECK prohibits the item's own product.
  The B3 meaning is for the separately developed app code, not an additional database restriction.
- Verified the nullable UUID column, validated foreign key and CHECK, and zero populated new references.
  Existing stored values and access rules unchanged; no backfill, test data, or app code changes.
  Generated database types refreshed.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0013_shared_post_form_3c_instead_of.sql`.

### 2026-12-17 00:54 UTC — Stage 3c correction: Instead of without a foreign key
- Who: Lovable session, applying the owner's approved correction SQL unchanged through the migration tool.
- What: removed `product_post_items_instead_of_product_id_fkey`, retained nullable `instead_of_product_id`
  and its self-product CHECK, and added `product_post_items_check_instead_of()` with a BEFORE INSERT OR
  UPDATE OF `instead_of_product_id` trigger. The trigger requires a non-NULL reference to name a catalog
  product. Notified the data service to reload its schema cache.
- Why: an item on a recreation of a look (kind B3) may name the original catalog product it replaces
  ("Instead of"). Validation uses a trigger rather than a second foreign key, keeping existing
  `products(...)` embeds unambiguous. This supersedes the foreign key added by migration 0013.
- Verified the extra foreign key is absent and the CHECK, function, and trigger exist. Read-only request
  `product_post_items?select=position,products(id,name)&limit=1` returned HTTP 200 with a product row and
  no PGRST201 error.
- Existing stored values and access rules unchanged; no test data, backfill, or app code changes.
  Generated database types refreshed. Deleted session_ids: none.
- Migration: `drizzle/migrations/0014_shared_post_form_3c_instead_of_no_fk.sql`.

### 2026-12-17 01:18 UTC — Shared post form stage 5: rated answers and answer fires
- Who: Lovable session, applying the owner's exact approved migration through the migration tool.
- Pre-check: no existing app code embeds `products` from `product_post_comments`, or comments from `products`;
  the new comment-to-product foreign key therefore does not make an existing embed ambiguous.
- What: `product_post_comments` gained nullable `product_id` (referencing `products(id)` with ON DELETE SET
  NULL) and nullable `verdict`, with a partial product index. CHECKs limit ratings to the existing verdict
  vocabulary and require a product whenever a rating is present. A trigger allows a product only on a
  top-level answer to a question post (kind D1), never on a reply.
- Created `product_post_comment_fires` for fires on answers. Signed-in members can read, add and remove only
  their own fire rows; anonymous visitors have no direct table access. Public per-answer totals come from
  `answer_fire_counts`, which returns counts only and never identifies who fired. The data service was asked
  to reload its schema cache.
- Why: a top-level answer on a question post may carry one catalog product and a rating, making that answer
  the member's review of the product. Answers never go to My Shelf. App code is developed separately and was
  not changed here.
- Existing stored values and access rules on existing tables unchanged; no backfill, test data, or app code
  changes. Generated database types refreshed. Both requested read-only requests returned HTTP 200:
  `product_post_items?select=position,products!product_id(id,name)&limit=1` and
  `product_post_comments?select=id&limit=1`.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0015_shared_post_form_5_answers.sql`.

### 2026-12-18 18:57 UTC — Shared post form stage 6: ratings optional on a guess
- Who: Lovable session, applying the owner's (Chi) exact approved migration through the migration tool.
- Pre-check: the live `public.enforce_item_verdict_rule()` was identical to the one from migration 0008 (a
  null `verdict` allowed only when the post's `link_owner` is 'other').
- What: `public.enforce_item_verdict_rule()` was replaced. An item's `verdict` may now be null when its post
  shares someone else's link (`link_owner` = 'other') or is a guess (`kind` = 'A2'). Any other post still
  needs a rating on every product; the error text now reads "A product needs a rating unless the post shares
  someone else's link or is a guess". The trigger `product_post_items_verdict_rule` (BEFORE INSERT OR UPDATE
  OF verdict, post_id) is unchanged and still calls this function.
- Why: on a guess the poster names the products they think were used and may not have used them, so a rating
  cannot be required.
- Existing stored values, tables, columns and access rules unchanged; no backfill, test data, or app code
  changes. Generated database types refreshed (no shape change). Both requested read-only requests returned
  HTTP 200: `product_post_items?select=position,verdict,products!product_id(id,name)&limit=1` and
  `product_posts?select=id,kind&limit=1`.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0016_shared_post_form_6_guess_ratings_optional.sql`.

### 2026-12-18 19:10 UTC — Shared post form stage 7: trends
- Who: Lovable session, applying the owner's (Chi) exact approved migration through the migration tool.
- Pre-checks (all true): none of the tables `trends`, `trend_aliases`, `trend_season_words`,
  `trend_tag_decisions`, `product_post_trends` and none of the functions `trend_key`, `trend_basic_key`,
  `refresh_post_trends`, `trend_summaries`, `trend_candidates` existed; no app code embeds trends or
  `product_post_trends` (the only tables with a foreign key to `product_posts` before were
  `product_post_items`, `shelf_items`, `product_post_fires`, `product_post_comments` and `product_posts`
  itself); `profiles.is_admin` exists.
- What, tables: `trends` (name, slug, name_key, created_by), `trend_aliases` (alias_key -> trend),
  `trend_season_words` (word_key, word), `trend_tag_decisions` (tag_key, decision alias / trend / hashtag,
  trend_id, decided_by), `product_post_trends` (post_id, trend_id; both cascade on delete).
- What, functions: `trend_basic_key(text)` (lowercase, letters and digits only, trailing makeup / look /
  looks removed); `trend_key(text)` (the basic key with a leading or trailing season word removed; empty for
  a season word alone or a key shorter than 2); `trend_key_unique_guard()` (a key is a trend name or an
  alias, never both); `refresh_post_trends(uuid)` (rebuilds one post's trend links; not callable by anon or
  authenticated); `product_posts_trends_sync()` and `trends_resync_all()` (trigger functions);
  `trend_summaries()` (public totals: post count and newest post time per trend); `trend_candidates(int,
  int)` (admin only: tag keys used by 5+ members in 30 days that are not a trend, alias or decided tag).
- What, triggers: `trends_key_unique_guard`, `trend_aliases_key_unique_guard`; `product_posts_trends_sync`
  (AFTER INSERT OR UPDATE OF hashtags ON product_posts); `trends_resync`, `trend_aliases_resync`,
  `trend_season_words_resync` (every post with hashtags is matched again when one of those tables changes).
- Access: RLS on all five tables. Anyone (anon, authenticated) reads `trends`, `trend_aliases`,
  `trend_season_words`, `product_post_trends`. Only admins (`profiles.is_admin`) write the first three and
  read or write `trend_tag_decisions`; anon has no access to decisions. `product_post_trends` has no write
  policy or grant for app roles: it is written only by the functions.
- Data: the 13 starting season and occasion words were inserted (fall, autumn, winter, spring, summer,
  holiday, christmas, halloween, valentines, datenight = "date night", wedding, prom, nye). No trends,
  aliases, decisions or post links were created; existing posts are unchanged.
- Why: trends are pages Skintea creates; members only use hashtags, and a hashtag joins a trend only when
  its key equals the trend's key or an alias. Being similar never joins; the admin decides candidates.
- Checked after applying (read-only, anon key): `trends?select=id,name&limit=1`,
  `product_post_trends?select=post_id&limit=1`, `rpc/trend_summaries` (POST {}),
  `product_posts?select=id,hashtags&limit=1` and
  `product_post_items?select=position,products!product_id(id,name)&limit=1` all returned HTTP 200;
  `rpc/trend_candidates` returned 401 permission denied for anon. `trend_key('#ToastyMakeup')`,
  `trend_key('toasty fall')` and `trend_key('fallToastyLook')` = 'toasty'; `trend_key('Date Night')` and
  `trend_key('#a')` = ''; `trend_basic_key('Clean Girl Look')` = 'cleangirl'.
- Noted, not changed: the four admin policies call `auth.uid()` per row (performance advisor warning, no
  effect on access).
- Generated database types refreshed. No test data and no app code changes.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0017_shared_post_form_7_trends.sql`.

### 2026-12-19 04:50 UTC — Shared post form stage 8: reports and takedowns

- What, columns: `product_posts.hidden_at timestamptz NULL`, `product_posts.hidden_reason text NULL`
  (CHECK `product_posts_hidden_reason_check`: NULL or copyright / privacy / spam / other).
- What, visibility: the one public SELECT policy "Anyone can read product posts" (was `USING (true)`) is now
  `hidden_at IS NULL OR user_id = (select auth.uid()) OR (select public.current_user_is_admin())`. A hidden
  post is read only by its author and by admins. The INSERT and DELETE policies are untouched (there is no
  UPDATE policy on `product_posts`).
- What, helper: `current_user_is_admin()` (STABLE SECURITY DEFINER, the `profiles.is_admin` check for the
  caller; executable by anon, authenticated, service_role). Added because anon has no SELECT on
  `profiles.is_admin`: a policy reading that column directly would make every signed-out read of
  `product_posts` fail with "permission denied". It answers only about the caller.
- What, triggers on `product_posts`: `product_posts_hidden_guard` (BEFORE INSERT OR UPDATE OF hidden_at,
  hidden_reason: setting them on insert or changing them on update raises unless the caller is an admin or
  the service role, so an author can never hide or unhide their own post); `product_posts_block_guard`
  (BEFORE INSERT: raises 'Posting is paused for this account' when the author is in `posting_blocks`).
- What, tables: `post_reports` (post_id FK to product_posts ON DELETE CASCADE, reason, details <= 1000,
  contact_email <= 254 with a simple pattern, reporter_id, status pending / hidden / dismissed, decided_by,
  decided_at, created_at; a report needs reporter_id or contact_email; one pending report per signed-in
  reporter per post; indexes on (status, created_at) and (post_id)); `posting_blocks` (user_id PK, reason,
  created_by, created_at).
- What, functions (all SECURITY DEFINER, admin only, EXECUTE to authenticated only):
  `admin_set_post_hidden(uuid, boolean, text)` (sets or clears hidden_at / hidden_reason; when hiding, every
  pending report on the post becomes 'hidden' with decided_by / decided_at);
  `admin_dismiss_report(uuid)`; `admin_report_strikes(uuid[])` (hidden posts per account).
- Access: RLS on both tables. `post_reports`: anon and authenticated may INSERT a pending, undecided report
  (reporter_id NULL or their own id; anon only with NULL); only admins SELECT or UPDATE; no DELETE for app
  roles. `posting_blocks`: admins only, all commands (grants SELECT, INSERT, DELETE to authenticated).
- Data: nothing hidden, no reports, no blocks. Existing rows unchanged.
- Why: a member or a rights holder can report a post, an admin can take it down and pause repeat accounts.
- Checked after applying (read-only, anon key): `product_posts` visible count 4 before and 4 after;
  `product_posts?select=id&limit=1`, `product_post_items?select=position,products!product_id(id,name)&limit=1`,
  `product_post_trends?select=product_posts!inner(id)&limit=1` and
  `product_post_comments?select=id,products!product_id(id)&limit=1` returned HTTP 200; SELECT on
  `post_reports` and `posting_blocks` and the three admin RPCs returned 401 permission denied.
- Noted, not changed: hiding a post does not hide its items, comments, fires or trend links, and the
  SECURITY DEFINER totals (`look_post_counts`, `trend_summaries`, `product_post_hashtags`, `trend_candidates`)
  still count hidden posts. A report insert must not ask for the row back (anon cannot SELECT). Plain SQL run
  by hand carries no admin identity, so the hidden guard and the admin RPCs refuse it.
- Generated database types refreshed. No test data and no app code changes.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0018_shared_post_form_8_reports.sql`.

## 2026-12-20: stage_8_counts_and_report_limits

- What, functions (signature, return shape, grants and security setting unchanged; only the hidden filter added):
  `trend_summaries()` counts only linked posts with `hidden_at IS NULL` (post_count and last_post_at; a trend
  with only hidden posts gives 0 and NULL); `product_post_hashtags(text, integer, integer)` ignores posts with
  `hidden_at IS NOT NULL`; `trend_candidates(integer, integer)` ignores hidden posts when counting members
  and posts.
- What, `post_reports` for reports sent without signing in (`reporter_id IS NULL`): unique index
  `post_reports_one_pending_per_email` on (post_id, lower(contact_email)) WHERE reporter_id IS NULL AND
  status = 'pending'; index `post_reports_anon_email_created_idx` on (lower(contact_email), created_at)
  WHERE reporter_id IS NULL; trigger `post_reports_anon_limit_guard` (BEFORE INSERT, only when reporter_id
  IS NULL, function SECURITY DEFINER, search_path public, EXECUTE revoked from PUBLIC, anon, authenticated):
  raises 'Too many reports from this email today' when that lower(contact_email) already has 10 or more
  reports in the last 24 hours, and 'This post already has many reports waiting' when the post already has
  20 or more pending reports with reporter_id NULL; both ERRCODE P0001.
- Access: unchanged. Reports from signed-in members are unchanged.
- Data: no rows changed (0 reports, 0 hidden posts at the time).
- Why: totals must not count posts taken down, and reports without sign-in need a limit.
- Checked after applying (read-only, anon key): `rpc/trend_summaries` and `rpc/product_post_hashtags`
  (p_days 90 / p_limit 8; p_prefix / p_limit 8; p_limit 50) returned HTTP 200 with byte-identical results
  before and after; `product_posts` (4 visible) and
  `product_post_items?select=position,products!product_id(id,name)&limit=1` returned 200; `post_reports`
  and `rpc/trend_candidates` returned 401.
- Noted, not changed: a second pending report from the same email on the same post fails with a unique
  violation (23505), not a P0001 message. The two limits are counts read at insert time, so simultaneous
  inserts can pass them slightly. `look_post_counts` still counts hidden posts.
- Generated database types unchanged (no signature changed). No test data and no app code changes.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0019_stage_8_counts_and_report_limits.sql`.

## 2026-12-20: stage_9_look_pages

- What, new table `people` (who a look page is about): `id`, `name` (2 to 80 characters after trimming),
  `slug` (unique, lowercase letters, digits and single hyphens), `name_key` (unique), `created_by`,
  `created_at`. Trigger `people_set_name_key` (BEFORE INSERT OR UPDATE OF name) sets `name_key` to the name
  lowercased with everything except letters and digits removed, and raises when that is shorter than 2.
- What, `post_pages`: new nullable `person_id` (FK `post_pages_person_id_fkey` to `people`, ON DELETE SET
  NULL, index `post_pages_person_id_idx`) and nullable `occasion` (1 to 80 characters after trimming).
  The four existing `post_pages` policies are unchanged.
- What, `product_posts`: new nullable `credits` jsonb; CHECK `product_posts_credits_check` allows NULL or an
  object whose only keys are `makeup`, `hair`, `styling`, at most 400 characters as text.
- What, new table `saved_looks`: `user_id`, `page_id` (FK to `post_pages`, ON DELETE CASCADE), `created_at`,
  primary key (user_id, page_id), index `saved_looks_page_id_idx`.
- What, function `attach_page_source(p_page_id uuid, p_post_id uuid) RETURNS boolean` (SECURITY DEFINER,
  search_path public): sets `post_pages.source_url` to the post's `link_url` and returns true only when the
  caller is signed in; the page exists, is kind 'look' and has no source_url; the post is the caller's own,
  is on that page, has link_owner 'other', a link_url and is not hidden; and no other look page already has
  that source_url. Otherwise returns false and changes nothing (also when the link fails the page's link
  rule or another page takes it at the same moment).
- Access: `people` readable by anyone (anon, authenticated); a signed-in member inserts with `created_by`
  = their own id; UPDATE and DELETE only when `current_user_is_admin()`. `saved_looks`: a member reads,
  inserts and deletes only their own rows; no anon grant, no UPDATE. `attach_page_source`: EXECUTE to
  authenticated only (revoked from PUBLIC, anon, service_role). EXECUTE on the trigger function
  `people_set_name_key` revoked from PUBLIC, anon, authenticated (the trigger still fires).
- Data: no rows changed (0 post_pages, 0 people, 0 saved_looks at the time).
- Why: look pages titled by person and occasion, person pages, team credits, saving a look, and letting a
  name-made look page take its official link later.
- Checked before applying: no `people`, `saved_looks`, `post_pages.person_id`, `post_pages.occasion`,
  `product_posts.credits` or `attach_page_source`; the only FK touching `post_pages` was
  `product_posts_page_id_fkey`; app code reads `post_pages` directly or through
  `post_pages!product_posts_page_id_fkey`; 0 `post_pages` rows.
- Checked after applying (read-only, anon key): `post_pages?select=id,kind,name,person_id,occasion&limit=1`,
  `people?select=id,name,slug&limit=1`,
  `product_posts?select=id,kind,page:post_pages!product_posts_page_id_fkey(id,kind,name)&limit=1` and
  `product_post_items?select=position,products!product_id(id,name)&limit=1` returned HTTP 200 (4 posts still
  visible); `saved_looks` and `rpc/attach_page_source` returned 401.
- Noted, not changed: `credits` values are not limited to text. The existing `post_pages` INSERT policy lets
  any signed-in member set `person_id` and `occasion` on a page they create; only admins can change them
  afterwards. A member can add any person name (admins edit or remove).
- Generated database types refreshed. No test data and no app code changes.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0020_stage_9_look_pages.sql`.

## 2026-12-21: stage_9_attach_person

- Who: Lovable agent, on owner Chi's approval.
- What: replaced the two-argument `attach_page_source` with one four-argument function,
  `attach_page_source(p_page_id uuid, p_post_id uuid, p_person_id uuid DEFAULT NULL,
  p_occasion text DEFAULT NULL)`. The existing link conditions are unchanged. When the link attaches to a
  look page with no person, an existing `p_person_id` also sets `person_id`; a blank or over-80-character
  occasion is ignored, and a valid trimmed occasion is set only when the page has none. An unknown person
  is ignored without blocking the link. Existing person, occasion and page names are never overwritten.
- Access: EXECUTE granted to authenticated only; revoked from PUBLIC, anon and service_role.
- Why: a name-made look page that later receives its original link should also receive its person and
  occasion when it has no person yet.
- Checked after applying: only `attach_page_source(uuid, uuid, uuid, text)` exists. Anonymous RPC calls
  with two and four arguments both returned HTTP 401 (`42501`, permission denied), not 404 or PGRST202.
- Data: no rows changed and no test data created. The signed-in success path was not exercised.
- Generated database types refreshed. No app code changes.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0021_stage_9_attach_person.sql`.

## 2026-12-21: a1_makeup_pro

- Who: Lovable agent, on owner Chi's approval.
- What:
  - `profiles.is_makeup_pro boolean NOT NULL DEFAULT false`. `profiles` uses column-level grants only, so
    the new column was granted SELECT, INSERT and UPDATE to authenticated; nothing to anon.
  - `product_posts_kind_check` replaced with the same list plus `'A1'`:
    `('quote','A1','A2','B1','B3','C1','C2','C3','C4','C5','C5T','D1','D2')`, NULL still allowed.
  - New trigger `product_posts_a1_guard` (BEFORE INSERT OR UPDATE OF kind) running
    `public.product_posts_a1_guard()` (SECURITY DEFINER, search_path public): rejects `kind = 'A1'` unless
    the profile for `NEW.user_id` has `is_makeup_pro = true`, with "Only makeup professionals can post
    client work" (check_violation). Skipped when kind did not change on UPDATE. EXECUTE revoked from
    PUBLIC, anon and authenticated (the trigger still fires).
  - `NOTIFY pgrst, 'reload schema'`.
- Why: a makeup professional (set once in their own profile) can mark their own post as "This is my work on
  a client"; Skintea stores it as kind A1. Users never pick a kind.
- Checked before applying: profiles policies are "Profiles are viewable by everyone" (SELECT, true),
  "Users can insert their own profile" (INSERT, check auth.uid() = user_id) and "Users can update their own
  profile" (UPDATE, using auth.uid() = user_id, which also applies to the new row). anon has no UPDATE on
  any profiles column. authenticated cannot update `is_admin`, `is_derm` or `is_member`.
- Checked after applying (read-only): 4 posts (B1 x3, C1 x1) and 3 profiles unchanged, 0 makeup pros; anon
  reads of `profiles` and `product_posts` returned HTTP 200; anon cannot read or change `is_makeup_pro`.
- Noted, not changed (what A1 would need elsewhere):
  - `enforce_item_verdict_rule`: allows an unrated product only when `link_owner = 'other'` or
    `kind = 'A2'`. Add `OR p.kind = 'A1'` only if client-work products may be left unrated.
  - `product_posts_kind_quote_check`: `kind = 'quote'` exactly when `link_owner = 'other'`, so an A1 post
    must not have `link_owner = 'other'`. Fits "own work"; no change needed.
  - `product_posts_check_connections` (tried target must be `C5`; a tried result needs a tip page) and
    `product_post_comments_answer_guard` (`D1` only): no change needed.
  - `trend_summaries`, `trend_candidates`, `refresh_post_trends`, `look_post_counts`, `answer_fire_counts`,
    `product_post_hashtags`, `attach_page_source`, the `post_pages` checks (page kind look / tip) and all
    policies, views and indexes do not read the post kind: no change needed.
  - `product_posts` has no UPDATE policy, so a member cannot change a post's kind after posting.
  - `is_makeup_pro` is self-declared: a member can switch it on, post, and switch it off again.
- Data: no rows changed and no test data created. The signed-in paths (setting the flag, an A1 post being
  accepted or rejected) were not exercised.
- Generated database types refreshed. No app code changes.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0022_a1_makeup_pro.sql`.

## 2026-12-21: post_form_funnel

- Who: Lovable agent, on owner Chi's approval.
- What:
  - New table `post_form_events`: `id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY`, `session_id uuid
    NOT NULL` (random per opening of the form, made in the browser), `step text NOT NULL CHECK (step IN
    ('open','rate','posted'))`, `created_at timestamptz NOT NULL DEFAULT now()`. No `user_id` column.
    `UNIQUE (session_id, step)` so a step counts once per opening (a duplicate is rejected). Index on
    `created_at`.
  - RLS on. One policy: INSERT for authenticated, `WITH CHECK (true)` (no personal data is stored). No
    SELECT, UPDATE or DELETE policy for anyone.
  - Grants: INSERT to authenticated only. Nothing to anon; no table grant to service_role.
  - New function `admin_post_form_funnel(p_days integer DEFAULT 30) RETURNS TABLE(opened bigint, rated
    bigint, rated_posted bigint, posted bigint)`, SECURITY DEFINER, search_path public: raises "Admins
    only" (42501) unless `current_user_is_admin()`; counts distinct `session_id` with step open, with
    rate, with both rate and posted, and with posted, for `created_at` within the last `p_days` (clamped
    1..365). EXECUTE to authenticated only; revoked from PUBLIC, anon and service_role.
  - `NOTIFY pgrst, 'reload schema'`.
- Why: count how far people get in the post form (opened, reached the rating step, posted) to decide
  later whether ratings should become optional. Never records who or what they wrote.
- Checked after applying: anon read and anon insert on `post_form_events` both HTTP 401 (42501); anon call
  of `admin_post_form_funnel` HTTP 401 (42501); anon reads of `profiles` and `product_posts` still 200.
  The table has 0 rows; 4 posts and 3 profiles unchanged; the only new objects are this table, its policy
  and this function.
- Noted: the permissive INSERT policy is intended; a signed-in member could add rows with made-up session
  ids, which would only distort the counts.
- Data: no rows changed and no test data created. The signed-in insert and the admin call were not
  exercised against the real database.
- Generated database types refreshed. No app code changes.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0023_post_form_funnel.sql`.

## 2026-12-22: makeup_pro_owner_only

- Who: Lovable agent, on owner Chi's approval.
- What:
  - `REVOKE SELECT (is_makeup_pro) ON public.profiles` from PUBLIC, anon and authenticated. The column's
    INSERT and UPDATE grants for authenticated are unchanged; the existing UPDATE policy
    (`auth.uid() = user_id`) still limits writes to the owner.
  - New function `my_makeup_pro() RETURNS boolean`, LANGUAGE sql, STABLE, SECURITY DEFINER, search_path
    public: `COALESCE((SELECT is_makeup_pro FROM profiles WHERE user_id = auth.uid()), false)`. Revoked
    from PUBLIC and anon; EXECUTE to authenticated.
  - `NOTIFY pgrst, 'reload schema'`.
- Why: `profiles.is_makeup_pro` must be readable only by its owner. Before, any signed-in member could
  read every member's value (column grant plus the policy "Profiles are viewable by everyone").
- Confirmed before applying: `profiles` has column-level grants only, so the revoke takes effect; an
  update of a column with UPDATE but no SELECT, filtered by `user_id`, with no returning, is accepted (HTTP
  204, tried on `name` with a filter matching no row); `product_posts_a1_guard` is SECURITY DEFINER (owner
  postgres) and still reads the column; no other function, view, materialized view or policy reads it.
- Checked after applying (read-only): selecting or filtering on `is_makeup_pro` is refused for anon (401)
  and for a signed-in member (403); `username, avatar_url, skin_type` still 200 for both; `my_makeup_pro`
  is refused for anon (401) and returns the caller's own value for a member (false); a member's update of
  `is_makeup_pro` filtered by `user_id` is still accepted (204, filter matching no row).
- Data: no rows changed (3 profiles, none with the setting on, newest `updated_at` unchanged) and no test
  data created. A real switch of the setting was not exercised.
- Generated database types refreshed (adds `my_makeup_pro`). No app code changes.
- Migration: `drizzle/migrations/0024_makeup_pro_owner_only.sql`.

## 2026-12-22: delete_account_data

- Who: Lovable agent, on owner Chi's approval (decision 2026-12-21: a member can delete their own account and
  everything they posted goes with it).
- What:
  - New function `delete_account_data(p_user uuid) RETURNS void`, plpgsql, SECURITY DEFINER, search_path
    public, re-runnable. In one transaction:
    - Deletes `product_posts` of the user (FKs remove items, fires, comments, trend links, reports about
      them; `shelf_items.source_post_id` becomes NULL; the delete trigger removes the posts' updates).
    - Deletes the user's own rows in `product_post_comments`, `product_post_fires`,
      `product_post_comment_fires`, `saved_posts`, `saved_looks`, `saved_clinics`, `treatment_logs`,
      `quiz_responses`, `post_votes`, `post_updates`, `surgery_likes`, `surgery_comments`, `surgery_saves`,
      `surgery_posts`, `posting_blocks` (rows about them).
    - Sets to NULL: `post_reports.reporter_id` (only where `contact_email` is set), `people.created_by`,
      `trends.created_by` (skipped when there is nothing to change, because any update on `trends`
      re-syncs every post), `posting_blocks.created_by`, `clinic_intent_events.user_id` (only where
      `session_id` is set).
    - Deletes `post_pages` the user created that no remaining `product_posts.page_id` points to.
  - Added beyond the request (found in the pre-check):
    - Before deleting posts, other members' posts whose `tried_post_id` points at the user's tip get
      `tried_post_id = NULL`, and `tried_result = NULL` unless the post sits on a tip page. Without this
      the FK's SET NULL is refused by `product_posts_tried_needs_tip_check` and
      `product_posts_check_connections`, and the delete fails.
    - `post_reports.decided_by` and `trend_tag_decisions.decided_by` are set to NULL (admin ids).
    - A NULL `p_user` raises.
  - EXECUTE revoked from PUBLIC, anon, authenticated; granted to service_role only.
  - `NOTIFY pgrst, 'reload schema'`.
- Known limits (owner's decision pending):
  - `post_reports_reporter_or_email` requires a reporter or an email; a signed-in report has no email, so
    its `reporter_id` stays after the account is gone.
  - `clinic_intent_has_identity` requires a session or a user; an event with no session keeps its `user_id`.
  - `post_pages.created_by` (NOT NULL) keeps the deleted user's id on pages other members' posts use.
  - Other members' `saved_posts` and `post_votes` rows about the deleted posts are not removed (no FK;
    same as when an author deletes a single post today).
  - `leads` keeps its row (email and other contact fields) with `user_id` NULL after the auth user is
    deleted.
- Checked after applying (read-only): anon and a signed-in member are refused (401 / 403, permission denied
  for function); service_role has EXECUTE. The function was NOT run on any account. Row counts unchanged.
- Generated database types refreshed (adds `delete_account_data`). No app code changes.
- Migration: `drizzle/migrations/0025_delete_account_data.sql`.

## 2026-12-22: notifications_invites_blocks_edit_feedback

- Who: Lovable agent, on owner Chi's approval (2026-12-21). One migration, idempotent.
- What:
  - **Notifications** (in-site only). Table `notifications` (user_id recipient, actor_id, kind
    answer / comment / reply / helpful / tried / hidden, post_id and comment_id with ON DELETE CASCADE,
    read_at). Recipient SELECT own, UPDATE own (`read_at` column grant only); no browser INSERT or DELETE.
    Written only by `notify_user(...)` (internal) from AFTER triggers: `product_post_comments_notify`,
    `product_post_comment_fires_notify`, `product_posts_notify_tried`, `product_posts_notify_hidden`. Never
    to yourself, never when the recipient blocked the actor; a failure never blocks the comment, fire or post.
    RPCs `mark_notifications_read() -> integer`, `unread_notification_count() -> integer` (authenticated).
    - `helpful` rows store no actor (who fired is private) and at most one unread row exists per comment.
  - **Invites**. Tables `founding_members` (FK to auth.users, ON DELETE CASCADE; member SELECT own row) and
    `invite_codes` (creator SELECT own rows; no browser writes). Backfill: every existing auth user became a
    member (3 rows); the backfill runs only when the table is first created. RPCs `my_invites() -> json`,
    `redeem_invite(text) -> text`, `admin_create_invites(integer) -> text[]`, `am_i_member() -> boolean`
    (authenticated). Gate `enforce_invite_only()` raises `invite_only` (P0001) BEFORE INSERT on
    `product_posts`, `posts`, `surgery_posts`, and on `product_post_comments` when `product_id` is set,
    unless the author is a member or the caller is an admin.
  - **Blocks**. Table `blocks` (blocker SELECT / INSERT / DELETE own rows). `product_post_comments_block_gate`
    raises `blocked` (P0001) BEFORE INSERT when the post's author, the parent comment's author or the
    top-level comment's author blocked the commenter. RPC `my_blocks()` (authenticated).
  - **Editing**. Column `product_posts.edited_at`. RPC
    `edit_my_post(p_post uuid, p_title text, p_body text, p_hashtags text[], p_verdicts jsonb) -> text`
    (authenticated, author only): title (1..80), body (0..2200), hashtags (same cleaning as
    `normalizeHashtag`), item verdicts by position, `edited_at = now()`. My Shelf: the row this post added for
    the same product (or typed name) and shade moves between Using (NULL) and Tried (`tossed`) when the rating
    crosses "Wouldn't repurchase", only if it still has the status the old rating gave it.
  - **Feedback**. Table `feedback` (message 1..4000, email up to 320, page up to 500). Authenticated INSERT
    own; admins SELECT and UPDATE `handled_at` only.
  - `delete_account_data` also: deletes the user's `notifications`, `blocks` (either side), `feedback`,
    `founding_members` row and their unused `invite_codes`; sets to NULL `notifications.actor_id`,
    `invite_codes.created_by` / `used_by` (used codes keep `used_at`), `founding_members.invited_by`.
  - All new functions: SECURITY DEFINER, search_path public, EXECUTE revoked from PUBLIC and anon; internal
    and trigger functions also revoked from authenticated. `NOTIFY pgrst, 'reload schema'`.
- Checked after applying (read-only): anon gets 401 on all five tables and every RPC; a member reads only
  their own rows, cannot insert into notifications, founding_members or invite_codes, cannot block on behalf
  of someone else, and is refused on the internal functions. No rows were written by the checks.
- Generated database types refreshed. No app code changes.
- Migration: `drizzle/migrations/0026_notifications_invites_blocks_edit_feedback.sql`.

## 2026-12-22: follows

- **Who / why**: Lovable session, owner approval Chi (2026-12-21). Members can follow members and clinics.
  Following a clinic replaces saving it. Database only: no app code changes, no test data.
- **What changed** (one migration, idempotent, applied exactly as the owner wrote it):
  - **Members follow members**. Table `user_follows` (`follower_id`, `followed_id`, `created_at`; primary key
    on the pair; both FK to auth.users ON DELETE CASCADE; CHECK `follower_id <> followed_id`; index
    `(followed_id, created_at DESC)`). Grants: authenticated SELECT / INSERT / DELETE, service_role ALL,
    nothing for anon. RLS: both sides SELECT a follow; INSERT and DELETE only as the follower.
  - **Blocks and follows**. `user_follows_block_gate()` raises `blocked` (P0001) BEFORE INSERT on
    `user_follows` when either person blocked the other. `blocks_remove_follows()` AFTER INSERT on `blocks`
    deletes the follows between the two, in both directions.
  - **Totals and lists**. `follow_counts(p_user uuid) -> TABLE(followers integer, following integer)`
    (anon, authenticated): totals only. `my_follow_list(p_kind text) -> TABLE(user_id uuid, username text,
    avatar_url text, i_follow boolean, created_at timestamptz)` (authenticated): the caller's own
    `'followers'` or `'following'`, newest first, 500 at most.
  - **Members follow clinics**. Table `clinic_follows` (`user_id` FK to auth.users, `clinic_id` FK to
    `clinics`, both ON DELETE CASCADE; primary key on the pair; index `(clinic_id)`). Same grants as above.
    RLS: only the member SELECTs, INSERTs and DELETEs their own rows; INSERT only for a clinic whose
    `listing_filter = 'passed'`. Nobody else, the clinic included, can read who follows.
    `clinic_follower_count(p_clinic uuid) -> integer` (anon, authenticated): the total only.
  - **Saved clinics copied**. `saved_clinics` rows are copied into `clinic_follows` (ON CONFLICT DO NOTHING);
    `saved_clinics` had 0 rows, so 0 rows were copied. `saved_clinics` itself is unchanged.
  - `delete_account_data` is unchanged: both tables cascade from auth.users.
  - All five functions: SECURITY DEFINER, search_path public. The two trigger functions are revoked from
    PUBLIC, anon and authenticated. `NOTIFY pgrst, 'reload schema'`.
- **Checked after applying (read-only)**: anon gets 401 on both tables and on `my_follow_list`, 200 on
  `follow_counts` and `clinic_follower_count`; grants and policies as above; both triggers present; 0 rows
  in both new tables. No rows were written by the checks.
- Generated database types refreshed. No app code changes.
- Migration: `drizzle/migrations/0027_follows.sql`.

## 2026-12-26: tea_feed

- **Who / why**: Lovable agent, on owner Chi's approval (2026-12-21). Tea feed ordering: record a
  member's own post activity and return visible post IDs with heat and affinity scores. Database only;
  no app code changes and no test data.
- **What changed** (one migration, idempotent, applied exactly as the owner wrote it):
  - Table `public.post_view_events`: member id, post id, action (`open`, `view5s`, `fire`, `comment`,
    `save`, `product_tap`, `tried`) and creation time. Both member and post foreign keys cascade on
    deletion. Indexes on `(user_id, created_at DESC)` and `(post_id)`.
  - RLS enabled. Authenticated members can insert their own non-admin activity and read their own
    activity; admins can read activity. Anonymous callers have no table access.
  - Function `public.tea_feed(p_limit integer)` returns `post_id`, `created_at`, `hot` and `affinity`.
    It is STABLE and SECURITY DEFINER with `search_path = public`; EXECUTE is granted to anonymous and
    authenticated callers only. Heat uses fires plus comments weighted by two and decays with age.
    Affinity uses the member's recent activity only after at least ten recorded actions.
- **Checked after applying (read-only)**: `pg_catalog` shows `public.post_view_events` with RLS enabled
  and exactly the two requested policies. The function executed successfully through its granted
  anonymous API access and returned 4 rows for `p_limit = 1000`. The direct SQL read-query tool's role
  has no EXECUTE grant, so its literal `SELECT count(*) FROM public.tea_feed(1000)` was refused; no
  grants were changed to work around that.
- Generated database types refreshed. No rows were inserted.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0028_tea_feed.sql`.

## 2026-12-26: private_columns

- **Who / why**: Lovable agent, on owner Chi's approval (2026-12-26: fix the security findings). Who wrote a
  surgery comment or a clinic review, who liked a surgery post and who is an admin must not be readable from
  a browser; a hidden post must hide its comments and products too. Database only; the matching app code
  was already on main (4b647b7). No test data, no publish, no security finding marked or ignored.
- **What changed** (one migration, idempotent, applied exactly as the owner wrote it; no rows change):
  - `product_post_comments` "Anyone can read post comments" and `product_post_items` "Anyone can read post
    items" (SELECT, anon and authenticated): were `true`, now `EXISTS (SELECT 1 FROM product_posts p WHERE
    p.id = <table>.post_id)`, so they follow the post's own rule (hidden posts: author and admins only).
    The items policy was for PUBLIC and is now for anon and authenticated.
  - `surgery_comments`: table SELECT revoked from PUBLIC, anon and authenticated; SELECT granted on
    `id, post_id, content, created_at` only. `user_id` is not readable. New function
    `my_surgery_comment_ids(p_post uuid) -> SETOF uuid` (STABLE, SECURITY DEFINER, search_path public;
    EXECUTE for authenticated only) returns the caller's own comment ids on one post.
  - `clinic_reviews`: table SELECT revoked from PUBLIC, anon and authenticated; SELECT granted on
    `id, clinic_id, treatment_id, skin_type, body, agree_count, created_at, field_provenance, surprised_by,
    wish_known` only. `user_id` and `display_name_public` are not readable.
  - `surgery_likes`: policy "Surgery likes viewable by everyone" dropped; new "Members read their own surgery
    likes" (SELECT, authenticated, `user_id = (SELECT auth.uid())`). The public total stays
    `surgery_posts.likes_count`.
  - Admin rules: the 25 policies that read `profiles.is_admin` as the caller now use
    `(SELECT public.current_user_is_admin())` in USING and WITH CHECK (same access; the migration stops if a
    policy is anything other than the plain admin rule). SELECT on `profiles.is_admin` revoked from PUBLIC,
    anon and authenticated.
  - `NOTIFY pgrst, 'reload schema'`.
- **Checked after applying (read-only, no rows written)**:
  - Signed out (REST): `surgery_comments.user_id`, `clinic_reviews.user_id`,
    `clinic_reviews.display_name_public` and `profiles.is_admin` answer 401 (42501); the other columns
    answer 200; `my_surgery_comment_ids` answers 401. Signed in as a member (REST with a member session):
    the same four columns answer 403 (42501), the other columns 200, `my_surgery_comment_ids` 200.
  - No policy in schema public reads `profiles.is_admin` any more (0); 35 policies call
    `current_user_is_admin()` (10 before + 25 converted). The three named policies read as written.
  - Running app at 390px, signed out: Tea feed, a post page with its comments and products, a product
    page's Tea tab, a clinic page and Surgery Talk loaded with no failed request and no console error.
    With the admin answer stood in locally, /admin and its seven pages open for an admin and send a member
    to Home. The signed-in account available for the check is not an admin, so the admin pages were not
    exercised with real admin data.
  - Not exercised (they would write rows): posting or deleting a surgery comment or a clinic review.
    INSERT and DELETE grants on both tables are unchanged.
- Generated database types refreshed (`my_surgery_comment_ids` added). No app code changes.
- Deleted session_ids: none.
- Migration: `drizzle/migrations/0029_private_columns.sql`.
