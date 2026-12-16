import { beforeEach, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  publicFrom: vi.fn(), adminFrom: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: harness.publicFrom }) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: harness.adminFrom } }));
import { findRelatedLooks } from "@/lib/looks.server";

function read(data: unknown) {
  const result = Promise.resolve({ data, error: null });
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "not", "neq", "limit", "in", "maybeSingle"]) query[method] = vi.fn(() => query);
  query["then"] = result.then.bind(result);
  return query;
}
beforeEach(() => { harness.publicFrom.mockReset(); harness.adminFrom.mockReset(); });
it("returns no tiles for a source the public reader cannot view, without reading private saves", async () => {
  harness.publicFrom.mockReturnValueOnce(read(null));
  expect(await findRelatedLooks("source")).toEqual({ looks: [] });
  expect(harness.adminFrom).not.toHaveBeenCalled();
});
it("does not rank candidates filtered out by the public reader", async () => {
  harness.publicFrom.mockReturnValueOnce(read({ id: "source" })).mockReturnValueOnce(read([{ product_id: "product" }])).mockReturnValueOnce(read([{ post_id: "candidate" }])).mockReturnValueOnce(read([]));
  expect(await findRelatedLooks("source")).toEqual({ looks: [] });
  expect(harness.adminFrom).not.toHaveBeenCalled();
});
it("returns no-photo candidates, ranking only eligible IDs and never returning save rows", async () => {
  harness.publicFrom.mockReturnValueOnce(read({ id: "source" })).mockReturnValueOnce(read([{ product_id: "product" }])).mockReturnValueOnce(read([{ post_id: "candidate" }])).mockReturnValueOnce(read([{ id: "candidate", title: "A look", photo_urls: [], created_at: "2026-12-16" }]));
  harness.adminFrom.mockReturnValueOnce(read([{ post_id: "candidate" }]));
  expect(await findRelatedLooks("source")).toEqual({ looks: [{ id: "candidate", title: "A look", photoUrl: null }] });
  expect(harness.adminFrom).toHaveBeenCalledExactlyOnceWith("saved_posts");
  expect(harness.publicFrom.mock.calls.map(([table]) => table)).toEqual(["product_posts", "product_post_items", "product_post_items", "product_posts"]);
});
