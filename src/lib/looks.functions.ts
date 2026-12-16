// Related looks expose only titles, covers and their order, never private save records.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { findRelatedLooks } from "./looks.server";
export type { RelatedLook } from "./lookThumbnails";

export const getRelatedLooks = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ postId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => findRelatedLooks(data.postId));
