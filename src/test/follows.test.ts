import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { clinicNewsLine, countLabel, followErrorText } from "@/lib/follows";

describe("follows", () => {
  it("shows tea before the clinic's own posts, and the neighborhood without news", () => {
    expect(clinicNewsLine(2, 5, "Koreatown")).toBe("2 new tea this week");
    expect(clinicNewsLine(0, 1, "Koreatown")).toBe("1 new post this week");
    expect(clinicNewsLine(0, 3, null)).toBe("3 new posts this week");
    expect(clinicNewsLine(0, 0, "Koreatown")).toBe("Koreatown");
    expect(clinicNewsLine(0, 0, null)).toBe("");
  });
  it("never says someone is blocked", () => {
    expect(followErrorText({ message: "blocked" })).toBe("You can't follow this account.");
    expect(followErrorText({ message: "network" })).toBe("Couldn't update. Try again.");
  });
  it("uses the singular for one", () => {
    expect(countLabel(1, "follower", "followers")).toBe("follower");
    expect(countLabel(0, "follower", "followers")).toBe("followers");
  });
});
