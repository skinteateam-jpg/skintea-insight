import { describe, expect, it } from "vitest";
import {
  canUseInThisOrder, cleanSimilar, hasSimilarPairs, moveRoutineItem, productBoxSections, similarTargets, syncRoutineOrder,
  type BoxItemFields,
} from "@/lib/postRoutine";

describe("In this order", () => {
  it("is offered only with two or more skincare products", () => {
    expect(canUseInThisOrder(1)).toBe(false);
    expect(canUseInThisOrder(2)).toBe(true);
  });
  it("keeps the order, drops gone ids and adds new ones at the end", () => {
    expect(syncRoutineOrder(["b", "a"], ["a", "b", "c"])).toEqual(["b", "a", "c"]);
    expect(syncRoutineOrder(["b", "x", "a"], ["a", "b"])).toEqual(["b", "a"]);
    expect(syncRoutineOrder(["a", "a", "b"], ["a", "b"])).toEqual(["a", "b"]);
  });
  it("switches off when fewer than two remain or when not in use", () => {
    expect(syncRoutineOrder(["a", "b"], ["a"])).toBeNull();
    expect(syncRoutineOrder(null, ["a", "b"])).toBeNull();
  });
  it("moves an item up or down and ignores moves past the ends", () => {
    expect(moveRoutineItem(["a", "b", "c"], "c", -1)).toEqual(["a", "c", "b"]);
    expect(moveRoutineItem(["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
    expect(moveRoutineItem(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moveRoutineItem(["a", "b"], "b", 1)).toEqual(["a", "b"]);
  });
});

describe("Similar to", () => {
  const items = [
    { id: "a", similarTo: null },
    { id: "b", similarTo: "a" },
    { id: "c", similarTo: null },
  ];
  it("offers only items that are not themselves pointing somewhere", () => {
    expect(similarTargets(items, "c")).toEqual(["a"]);
    expect(similarTargets(items, "b")).toEqual(["a", "c"]);
  });
  it("offers nothing to an original", () => {
    expect(similarTargets(items, "a")).toEqual([]);
  });
  it("allows many items similar to one original", () => {
    expect(hasSimilarPairs([{ id: "a", similarTo: null }, { id: "b", similarTo: "a" }, { id: "c", similarTo: "a" }])).toBe(true);
  });
  it("drops links to removed items, to itself and chains", () => {
    expect(cleanSimilar([{ id: "a", similarTo: "zz" }])).toEqual([{ id: "a", similarTo: null }]);
    expect(cleanSimilar([{ id: "a", similarTo: "a" }])).toEqual([{ id: "a", similarTo: null }]);
    expect(cleanSimilar([{ id: "a", similarTo: "b" }, { id: "b", similarTo: "c" }, { id: "c", similarTo: null }]))
      .toEqual([{ id: "a", similarTo: "b" }, { id: "b", similarTo: null }, { id: "c", similarTo: null }]);
    expect(hasSimilarPairs([{ id: "a", similarTo: null }])).toBe(false);
  });
});

type Item = BoxItemFields & { slot: string };
const item = (position: number, over: Partial<Item> = {}): Item => ({ position, slot: "lips", ...over });
const bySlot = (items: Item[]) => {
  const keys = [...new Set(items.map((i) => i.slot))];
  return keys.map((key) => ({ key, label: key, items: items.filter((i) => i.slot === key) }));
};
const shape = (sections: ReturnType<typeof productBoxSections<Item>>) =>
  sections.map((s) => [s.label, s.rows.map((r) => [r.item.position, r.number, r.similarTo?.position ?? null])]);

describe("productBoxSections", () => {
  it("keeps plain slot groups when there is no routine or pair", () => {
    expect(shape(productBoxSections([item(1), item(2, { slot: "eyes" })], bySlot)))
      .toEqual([["lips", [[1, null, null]]], ["eyes", [[2, null, null]]]]);
  });
  it("puts a routine first, numbered, split into AM and PM", () => {
    const items = [
      item(1, { slot: "skin_prep", routine_order: 2, routine_pm: true }),
      item(2, { slot: "skin_prep", routine_order: 1, routine_am: true, routine_pm: true }),
      item(3, { slot: "skin_prep", routine_order: 3, routine_am: true }),
      item(4),
    ];
    expect(shape(productBoxSections(items, bySlot))).toEqual([
      ["AM", [[2, 1, null], [3, 2, null]]],
      ["PM", [[2, 1, null], [1, 2, null]]],
      ["lips", [[4, null, null]]],
    ]);
  });
  it("uses one In this order section when no time is set", () => {
    const items = [item(1, { routine_order: 2 }), item(2, { routine_order: 1 })];
    expect(shape(productBoxSections(items, bySlot))).toEqual([["In this order", [[2, 1, null], [1, 2, null]]]]);
  });
  it("ignores a routine of one item", () => {
    expect(shape(productBoxSections([item(1, { routine_order: 1 })], bySlot))).toEqual([["lips", [[1, null, null]]]]);
  });
  it("puts Similar items right after their original", () => {
    const items = [item(1), item(2, { similar_to_position: 3 }), item(3), item(4, { similar_to_position: 3 })];
    expect(shape(productBoxSections(items, bySlot))).toEqual([["lips", [[1, null, null], [3, null, null], [2, null, 3], [4, null, 3]]]]);
  });
  it("shows a Similar item whose original is in another group under its own group", () => {
    const items = [item(1, { slot: "eyes" }), item(2, { similar_to_position: 1 })];
    expect(shape(productBoxSections(items, bySlot))).toEqual([["eyes", [[1, null, null]]], ["lips", [[2, null, 1]]]]);
  });
  it("ignores a broken or chained Similar link", () => {
    const items = [item(1, { similar_to_position: 9 }), item(2, { similar_to_position: 3 }), item(3, { similar_to_position: 1 })];
    expect(shape(productBoxSections(items, bySlot))).toEqual([["lips", [[1, null, null], [2, null, null], [3, null, null]]]]);
  });
});
