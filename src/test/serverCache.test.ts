import { describe, expect, it } from "vitest";
import { createCache, readAll } from "@/lib/serverCache";

describe("server cache", () => {
  it("loads once until the time is up, per key", async () => {
    let now = 0;
    let loads = 0;
    const remember = createCache(10, () => now);
    const load = async () => ++loads;
    expect([await remember("a", load), await remember("a", load), await remember("b", load)]).toEqual([1, 1, 2]);
    now = 10;
    expect(await remember("a", load)).toBe(3);
  });
  it("never keeps a failure or a value it is told not to keep", async () => {
    const remember = createCache(1000);
    await expect(remember("a", async () => { throw new Error("down"); })).rejects.toThrow("down");
    expect(await remember("a", async () => "partial", (v) => v !== "partial")).toBe("partial");
    expect(await remember("a", async () => "full")).toBe("full");
  });
  it("reads every page in order", async () => {
    const all = Array.from({ length: 4321 }, (_, i) => i);
    const page = (from: number, to: number) => Promise.resolve({ data: all.slice(from, to + 1), error: null });
    expect(await readAll<number>(page)).toEqual(all);
    await expect(readAll(() => Promise.resolve({ data: null, error: new Error("no") }))).rejects.toThrow("no");
  });
});
