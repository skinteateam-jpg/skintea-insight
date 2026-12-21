import { describe, expect, it } from "vitest";
import { funnelSummary } from "@/lib/postFormFunnel";

describe("post form funnel", () => {
  it("gives shares only with enough openings", () => {
    expect(funnelSummary({ opened: 5, rated: 3, ratedPosted: 2, posted: 2 })).toEqual({ quitAtRating: null, postedShare: null });
    expect(funnelSummary({ opened: 40, rated: 20, ratedPosted: 15, posted: 15 })).toEqual({ quitAtRating: 25, postedShare: 38 });
    expect(funnelSummary({ opened: 40, rated: 0, ratedPosted: 0, posted: 10 })).toEqual({ quitAtRating: null, postedShare: 25 });
  });
});
