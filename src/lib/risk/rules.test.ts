import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getRule, listRules, RULE_ORDER, ruleHref, RULES } from "./rules";
import { checkIdSchema, SEVERITY_ORDER } from "./types";

const CHECKS_DIR = path.resolve(import.meta.dirname, "checks");

/** Check ids that the check modules actually emit, read from their source. */
function emittedCheckIds(): Set<string> {
  const ids = new Set<string>();
  for (const file of readdirSync(CHECKS_DIR)) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
    const source = readFileSync(path.join(CHECKS_DIR, file), "utf8");
    for (const match of source.matchAll(/check: "([a-z-]+)"/g)) ids.add(match[1]);
    // missing.ts picks the id with a ternary for invalid names.
    for (const match of source.matchAll(/check: [^\n]*\? "([a-z-]+)" : "([a-z-]+)"/g)) {
      ids.add(match[1]);
      ids.add(match[2]);
    }
  }
  return ids;
}

describe("rules catalogue", () => {
  it("has an entry for every check id", () => {
    for (const id of checkIdSchema.options) {
      expect(RULES[id], id).toBeDefined();
      expect(RULES[id].id).toBe(id);
    }
    expect(Object.keys(RULES).sort()).toEqual([...checkIdSchema.options].sort());
  });

  it("covers every check id the check modules emit", () => {
    const emitted = emittedCheckIds();
    expect(emitted.size).toBeGreaterThan(0);
    for (const id of emitted) expect(Object.keys(RULES), id).toContain(id);
    for (const id of Object.keys(RULES)) expect([...emitted], id).toContain(id);
  });

  it("gives every entry a title, description, reason and fix", () => {
    for (const rule of listRules()) {
      expect(rule.title.length).toBeGreaterThan(0);
      expect(rule.description.length).toBeGreaterThan(0);
      expect(rule.why.length).toBeGreaterThan(0);
      expect(rule.fix.length).toBeGreaterThan(0);
      expect(rule.severities.length).toBeGreaterThan(0);
      for (const severity of rule.severities) expect(SEVERITY_ORDER).toContain(severity);
    }
  });

  it("lists entries in check id order and links to anchors", () => {
    expect(listRules().map((rule) => rule.id)).toEqual([...RULE_ORDER]);
    expect(getRule("typosquat").title).toBe("Possible typosquat");
    expect(ruleHref("missing-package")).toBe("/rules#missing-package");
  });
});
