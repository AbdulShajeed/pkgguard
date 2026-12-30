import { checkIdSchema, type CheckId, type Severity } from "./types";

/** Reference entry for one risk check, shown on /rules and linked from findings. */
export interface RuleEntry {
  id: CheckId;
  /** Short name of the check. */
  title: string;
  /** Severities this check can produce, most serious first. */
  severities: Severity[];
  /** What the check looks at. */
  description: string;
  /** Why the finding matters. */
  why: string;
  /** What to do when the check flags a package. */
  fix: string;
}

/**
 * One entry per check id. The checks in `src/lib/risk/checks` emit findings with these ids,
 * and the UI links each finding to `/rules#<id>`.
 */
export const RULES: Record<CheckId, RuleEntry> = {
  "missing-package": {
    id: "missing-package",
    title: "Missing package",
    severities: ["critical", "high"],
    description:
      "The name is not registered on npm or PyPI (critical), or it is not a valid package name for that registry (high).",
    why: "Coding assistants sometimes invent package names. An unclaimed name can be registered by anyone and filled with malicious code, which is how slopsquatting works.",
    fix: "Do not install it. Check the spelling against the package's official documentation, and look for the real package the assistant meant.",
  },
  "newly-published": {
    id: "newly-published",
    title: "Newly published",
    severities: ["high", "medium"],
    description:
      "The package was first published less than 7 days ago (high) or less than 30 days ago (medium).",
    why: "Malicious packages are often uploaded shortly before they are used, and a new package has little history to review.",
    fix: "Look at the publisher, the repository, and the release history before installing. Prefer a well-known package when one does the same job.",
  },
  "low-signal": {
    id: "low-signal",
    title: "Low-signal package",
    severities: ["high", "medium", "low"],
    description:
      "The package has little public history or metadata: one release or none, no repository link, no license, a deprecated latest release, or PyPI releases that are mostly yanked.",
    why: "Thin metadata makes it hard to tell who maintains a package and whether it is the one you expect. Deprecated or yanked releases can be unsafe or unsupported.",
    fix: "Open the registry page and repository, check the maintainer and download history, and switch to a maintained alternative if the package is deprecated or yanked.",
  },
  typosquat: {
    id: "typosquat",
    title: "Possible typosquat",
    severities: ["high", "medium"],
    description:
      "The name is 1 edit away from a popular package (high), 2 edits away when both names are at least 8 characters (medium), or matches a popular package after ignoring case, separators, or an npm scope (medium).",
    why: "Attackers register names close to popular packages so a typo, or an invented name that looks right, installs their code instead.",
    fix: "Compare the name character by character with the popular package it resembles, and install the popular package if that is what you meant.",
  },
  "unpinned-version": {
    id: "unpinned-version",
    title: "Unpinned version",
    severities: ["medium", "low"],
    description:
      "No version, a wildcard, or a dist-tag such as latest (medium), or an open-ended range with no upper bound (low).",
    why: "A later release can change what gets installed, so a package that was safe when it was checked may not be the one installed later.",
    fix: "Pin an exact version, for example with the pinned install command PkgGuard suggests, and commit the lockfile.",
  },
  "lookup-error": {
    id: "lookup-error",
    title: "Lookup failed",
    severities: ["info"],
    description: "The registry lookup did not finish, or the package was not looked up, so its status is unknown.",
    why: "A failed lookup is not proof that a package exists or that it is missing, so it should not be treated as safe.",
    fix: "Run the check again, or open the npm or PyPI page for the package and check it by hand.",
  },
};

/** Every check id, in the order used on /rules. */
export const RULE_ORDER: readonly CheckId[] = checkIdSchema.options;

/** Catalogue entries in display order. */
export function listRules(): RuleEntry[] {
  return RULE_ORDER.map((id) => RULES[id]);
}

/** Catalogue entry for a check id. */
export function getRule(id: CheckId): RuleEntry {
  return RULES[id];
}

/** Link from a finding to its entry on the /rules page. */
export function ruleHref(id: CheckId): string {
  return `/rules#${id}`;
}
