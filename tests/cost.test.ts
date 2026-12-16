import { describe, expect, it } from "vitest";
import { crawlCost, creditsOf, extractCost, mapCost, searchCost } from "../src/core/cost.js";

describe("积分预估", () => {
  it("搜索只有 advanced 消耗两分", () => {
    expect(searchCost("basic")).toBe(1);
    expect(searchCost("fast")).toBe(1);
    expect(searchCost("ultra-fast")).toBe(1);
    expect(searchCost("advanced")).toBe(2);
  });

  it("抽取按每五页计费，先乘深度系数再向上取整", () => {
    expect(extractCost(1, "basic")).toBe(1);
    expect(extractCost(5, "basic")).toBe(1);
    expect(extractCost(6, "basic")).toBe(2);
    expect(extractCost(6, "advanced")).toBe(3);
    expect(extractCost(20, "advanced")).toBe(8);
  });

  it("映射按每十页计费，指定 instructions 时整批翻倍", () => {
    expect(mapCost(1, false)).toBe(1);
    expect(mapCost(10, false)).toBe(1);
    expect(mapCost(11, false)).toBe(2);
    expect(mapCost(11, true)).toBe(4);
  });

  it("抓取分别估算映射和抽取后相加", () => {
    expect(crawlCost(1, false, "basic")).toBe(2);
    expect(crawlCost(6, false, "advanced")).toBe(4);
    expect(crawlCost(10, false, "advanced")).toBe(5);
    expect(crawlCost(50, true, "basic")).toBe(20);
  });
});

it("提取实际消耗时区分零分与缺失值", () => {
  expect(creditsOf({ usage: { credits: 2 } })).toBe(2);
  expect(creditsOf({ usage: { credits: 0 } })).toBe(0);
  expect(creditsOf({ usage: {} })).toBeNull();
  expect(creditsOf({})).toBeNull();
  expect(creditsOf(null)).toBeNull();
});
