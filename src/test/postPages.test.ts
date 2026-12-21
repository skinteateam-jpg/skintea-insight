import { describe, expect, it } from "vitest";
import {
  autoPageKindForQuote, canCreatePageName, creatorName, triedTipLabel, connectionThumbnail, existingPageLine, onlyGuesses, cleanPageName, connectionIsTip, connectionLine, countTriedResults, pageNameKey, pageSections,
} from "@/lib/postPages";

describe("page names", () => {
  it("treats case, spaces and symbols as the same page", () => {
    expect(pageNameKey("Zendaya Met Gala 2026")).toBe("zendaya met gala 2026");
    expect(pageNameKey("  zendaya   MET-GALA 2026!! ")).toBe("zendaya met gala 2026");
    expect(pageNameKey("Zendaya_Met_Gala_2026")).toBe("zendaya met gala 2026");
  });
  it("keeps letters of other scripts", () => {
    expect(pageNameKey("ナチュラル メイク")).toBe("ナチュラル メイク");
  });
  it("collapses spaces in the stored name", () => {
    expect(cleanPageName("  Soft   glam ")).toBe("Soft glam");
  });
  it("needs 2 to 120 characters with a letter or digit", () => {
    expect(canCreatePageName("a")).toBe(false);
    expect(canCreatePageName("!!!")).toBe(false);
    expect(canCreatePageName("Met Gala")).toBe(true);
    expect(canCreatePageName("x".repeat(121))).toBe(false);
  });
});

describe("automatic page for someone else's link", () => {
  it("joins a look page when it has makeup and a tip page when it has no products", () => {
    expect(autoPageKindForQuote({ linkOwner: "other", departments: ["Makeup", "Skincare"] })).toBe("look");
    expect(autoPageKindForQuote({ linkOwner: "other", departments: [] })).toBe("tip");
  });
  it("joins nothing for a skincare-only quote or an own post", () => {
    expect(autoPageKindForQuote({ linkOwner: "other", departments: ["Skincare"] })).toBeNull();
    expect(autoPageKindForQuote({ linkOwner: "mine", departments: [] })).toBeNull();
    expect(autoPageKindForQuote({ linkOwner: null, departments: ["Makeup"] })).toBeNull();
  });
});

describe("connectionIsTip", () => {
  it("is true for a tip page or an own tip post", () => {
    expect(connectionIsTip({ type: "tip-post", postId: "p", name: "x" })).toBe(true);
    expect(connectionIsTip({ type: "page", pageId: "g", kind: "tip", name: "x" })).toBe(true);
    expect(connectionIsTip({ type: "page", pageId: "g", kind: "look", name: "x" })).toBe(false);
    expect(connectionIsTip(null)).toBe(false);
  });
});

describe("connectionLine", () => {
  const look = { id: "g1", kind: "look", name: "Zendaya Met Gala 2026" };
  const tip = { id: "g2", kind: "tip", name: "Blush placement tip" };
  it("labels each kind", () => {
    expect(connectionLine({ kind: "B3", page: look, triedPost: null, triedResult: null })).toEqual({ label: "Recreating Zendaya Met Gala 2026", to: "look", id: "g1" });
    expect(connectionLine({ kind: "A2", page: look, triedPost: null, triedResult: null })?.label).toBe("Guessing Zendaya Met Gala 2026");
    expect(connectionLine({ kind: "quote", page: look, triedPost: null, triedResult: null })?.label).toBe("More on Zendaya Met Gala 2026");
    expect(connectionLine({ kind: "C5T", page: tip, triedPost: null, triedResult: "Worked" })).toEqual({ label: "Tried Blush placement tip · Worked", to: "tip", id: "g2", triedResult: "Worked" });
    expect(triedTipLabel("@creator", "Worked")).toBe("Tried @creator's tip · Worked");
    expect(triedTipLabel("", "Worked")).toBeNull();
    expect(triedTipLabel("Michelle Monroy", "Kind of")).toBe("Tried Michelle Monroy's tip · Kind of");
    expect(creatorName("Doctorly")).toBe("Doctorly");
    expect(creatorName("@rhode")).toBe("@rhode");
  });
  it("points a tried own tip at the tip post", () => {
    expect(connectionLine({ kind: "C5T", page: null, triedPost: { id: "p9", title: "Liner trick" }, triedResult: "Kind of" }))
      .toEqual({ label: "Tried Liner trick · Kind of", to: "post", id: "p9" });
    expect(connectionLine({ kind: "C5T", page: null, triedPost: { id: "p9", title: null }, triedResult: null })?.label).toBe("Tried this tip");
    expect(connectionLine({ kind: "C5T", page: null, triedPost: { id: "p9", title: "Liner trick", username: "mia" }, triedResult: "Worked" })?.label).toBe("Tried @mia's tip · Worked");
  });
  it("is null with no connection and ignores unknown results", () => {
    expect(connectionLine({ kind: "B1", page: null, triedPost: null, triedResult: null })).toBeNull();
    expect(connectionLine({ kind: "C5T", page: tip, triedPost: null, triedResult: "Amazing" })?.label).toBe("Tried Blush placement tip");
  });
});

describe("countTriedResults", () => {
  it("counts only known results", () => {
    expect(countTriedResults(["Worked", "Worked", "Kind of", null, "Nope"])).toEqual({ Worked: 2, "Kind of": 1, "Didn't work for me": 0, total: 3 });
  });
});

describe("pageSections", () => {
  const p = (id: string, kind: string, fires: number | null, createdAt: string) => ({ id, kind, fires, createdAt });
  it("orders a look page: breakdowns, guesses by fires, recreations", () => {
    const posts = [p("b3", "B3", 0, "2026-12-03"), p("b3b", "B3", 4, "2026-12-01"), p("g1", "A2", 2, "2026-12-01"), p("g2", "A2", 9, "2026-12-02"), p("q", "quote", null, "2026-12-04")];
    expect(pageSections("look", posts).map((s) => [s.label, s.posts.map((x) => x.id)]))
      .toEqual([["Breakdowns", ["q"]], ["Guesses", ["g2", "g1"]], ["Recreations", ["b3b", "b3"]]]);
  });
  it("orders a tip page and hides empty sections", () => {
    const posts = [p("t1", "C5T", null, "2026-12-01"), p("t2", "C5T", null, "2026-12-05")];
    expect(pageSections("tip", posts).map((s) => [s.label, s.posts.map((x) => x.id)])).toEqual([["Tried it", ["t2", "t1"]]]);
  });
});

import { parseConnectRequest } from "@/lib/postPages";
describe("parseConnectRequest", () => {
  const id = "0b8e6a3e-5a6b-4f0e-9d0e-1c2d3e4f5a6b";
  it("reads a look, tip or tip post with its intent", () => {
    expect(parseConnectRequest(`look:${id}`, "guess")).toEqual({ target: "look", id, intent: "guess" });
    expect(parseConnectRequest(`look:${id}`, null)).toEqual({ target: "look", id, intent: "tried" });
    expect(parseConnectRequest(`tip:${id}`, "guess")).toEqual({ target: "tip", id, intent: "tried" });
    expect(parseConnectRequest(`tippost:${id}`, "tried")).toEqual({ target: "tippost", id, intent: "tried" });
  });
  it("ignores anything else", () => {
    expect(parseConnectRequest("look:123", null)).toBeNull();
    expect(parseConnectRequest(`page:${id}`, null)).toBeNull();
    expect(parseConnectRequest(null, null)).toBeNull();
  });
});

describe("look page helpers", () => {
  it("knows a guesses-only page", () => {
    expect(onlyGuesses([{ kind: "A2" }, { kind: "B3" }])).toBe(true);
    expect(onlyGuesses([{ kind: "A2" }, { kind: "quote" }])).toBe(false);
    expect(onlyGuesses([{ kind: "B3" }])).toBe(false);
  });
  it("picks a connection thumbnail: original first, never the current post", () => {
    const c = (id: string, kind: string, fires: number, createdAt: string, picture: string | null) => ({ id, kind, fires, createdAt, picture });
    const posts = [c("a", "B3", 9, "2026-12-05", "a.jpg"), c("q", "quote", 0, "2026-12-01", "q.jpg"), c("n", "B3", 1, "2026-12-06", null)];
    expect(connectionThumbnail(posts, null)).toBe("q.jpg");
    expect(connectionThumbnail(posts, "q")).toBe("a.jpg");
    expect(connectionThumbnail([c("x", "B3", 0, "2026-12-01", null)], null)).toBeNull();
  });
  it("words the existing page line", () => {
    expect(existingPageLine("Sabrina Carpenter · Coachella 2024", "look", 3)).toBe("This look already has a page · Sabrina Carpenter · Coachella 2024 · 3 posts");
    expect(existingPageLine("Blush hack", "tip", 1)).toBe("This tip already has a page · Blush hack · 1 post");
  });
});
