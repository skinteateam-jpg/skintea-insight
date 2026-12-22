import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { SKIN_TYPES } from "@/lib/opinionAggregate";
import { browseForSkin } from "@/lib/browse.server";
import { BROWSE_PAGE_SIZE } from "@/lib/skinSearch";

const text = z.string().trim().min(1).max(200).optional();

const inputSchema = z.object({
  q: text,
  category: text,
  subcategory: text,
  type: text,
  brands: z.array(z.string().trim().min(1).max(200)).max(200).optional(),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  sort: z.string().max(20),
  page: z.number().int().min(1).max(100000),
  skin: z.enum(SKIN_TYPES),
});

function publicClient() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient(process.env["SUPABASE_URL"]!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

/** Browse results for a visitor with a skin type picked. Public catalog and public review tags only. */
export const browseWithSkin = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }) => browseForSkin(publicClient(), { ...data, pageSize: BROWSE_PAGE_SIZE }));
