import type { InputKind } from "./parse/types";

export type ExampleId = "npm-command" | "pip-command" | "package-json" | "requirements";

/** A labelled sample input for the /check workbench. */
export interface ExampleSnippet {
  id: ExampleId;
  /** Short name shown on the example picker. */
  label: string;
  /** The kind of input the parser should detect. */
  kind: InputKind;
  /** One sentence describing what the example shows. */
  description: string;
  /** The sample text. Package names are made up for the example. */
  text: string;
}

/**
 * Labelled EXAMPLE snippets. Every package name here is invented for the example
 * (prefixed `pkgguard-example-`), so loading one never points at a real package.
 */
export const EXAMPLES: readonly ExampleSnippet[] = [
  {
    id: "npm-command",
    label: "EXAMPLE: npm command",
    kind: "npm-command",
    description: "An npm install command with a pinned package, an unpinned package, and a scoped dev dependency.",
    text: "npm install pkgguard-example-router@2.1.0 pkgguard-example-forms @pkgguard-example/lint-config --save-dev",
  },
  {
    id: "pip-command",
    label: "EXAMPLE: pip command",
    kind: "python-command",
    description: "A pip install command with an exact pin and a package with extras.",
    text: "pip install pkgguard-example-http==1.4.2 pkgguard-example-cli[colors]",
  },
  {
    id: "package-json",
    label: "EXAMPLE: package.json",
    kind: "package-json",
    description: "A package.json with dependencies and devDependencies, including a latest tag.",
    text: [
      "{",
      '  "name": "pkgguard-example-app",',
      '  "private": true,',
      '  "dependencies": {',
      '    "pkgguard-example-router": "^2.1.0",',
      '    "pkgguard-example-dates": "latest"',
      "  },",
      '  "devDependencies": {',
      '    "pkgguard-example-test-runner": "~3.0.1"',
      "  }",
      "}",
    ].join("\n"),
  },
  {
    id: "requirements",
    label: "EXAMPLE: requirements.txt",
    kind: "requirements",
    description: "A requirements.txt with comments, a marker, and a referenced requirements file that is reported as a warning.",
    text: [
      "# EXAMPLE requirements for a demo project",
      "pkgguard-example-http==1.4.2",
      "pkgguard-example-cli[colors]>=0.3",
      'pkgguard-example-winonly==2.0.0 ; sys_platform == "win32"',
      "-r pkgguard-example-dev.txt",
    ].join("\n"),
  },
];

/** The example preloaded by the landing page call to action. */
export const DEFAULT_EXAMPLE_ID: ExampleId = "npm-command";

export function isExampleId(value: string | null | undefined): value is ExampleId {
  return EXAMPLES.some((example) => example.id === value);
}

export function findExample(id: string | null | undefined): ExampleSnippet | null {
  return EXAMPLES.find((example) => example.id === id) ?? null;
}
