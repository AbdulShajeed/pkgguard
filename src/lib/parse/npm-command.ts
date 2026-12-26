import {
  classifyNpmSpecifier,
  type PackageSection,
  type ParsedPackage,
  type ParseResult,
} from "./types";

type Manager = "npm" | "pnpm" | "yarn";

const INSTALL_VERBS: Record<Manager, Set<string>> = {
  npm: new Set(["install", "i", "in", "ins", "inst", "insta", "instal", "isnt", "isnta", "isntal", "isntall", "add"]),
  pnpm: new Set(["install", "i", "add"]),
  yarn: new Set(["add"]),
};

/** Flags that take a separate value, so the next token is not a package. */
const VALUE_FLAGS = new Set([
  "--registry",
  "--tag",
  "--prefix",
  "--workspace",
  "-w",
  "--filter",
  "-F",
  "--cache",
  "--userconfig",
  "--omit",
  "--include",
  "--install-strategy",
  "--cpu",
  "--os",
  "--libc",
  "--before",
  "--loglevel",
  "--otp",
  "--cwd",
  "-C",
  "--dir",
  "--modules-folder",
  "--network-timeout",
  "--proxy",
  "--https-proxy",
]);

const DEV_FLAGS = new Set(["-D", "--save-dev", "--dev"]);
const OPTIONAL_FLAGS = new Set(["-O", "--save-optional", "--optional"]);
const PEER_FLAGS = new Set(["--save-peer", "--peer"]);
const GLOBAL_FLAGS = new Set(["-g", "--global"]);

/** Split shell-like text into commands on `&&`, `||`, `;`, `|`, `&` and newlines, outside quotes. */
export function splitShellCommands(input: string): string[] {
  const commands: string[] = [];
  let current = "";
  let quote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      current += ch;
      if (ch === quote && input[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "\\" && input[i + 1] === "\n") {
      current += " ";
      i++;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (two === "&&" || two === "||") {
      commands.push(current);
      current = "";
      i++;
      continue;
    }
    if (ch === ";" || ch === "\n" || ch === "|" || ch === "&") {
      commands.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  commands.push(current);
  return commands.map((c) => c.trim()).filter(Boolean);
}

/** Tokenize one command, honoring single and double quotes. */
export function tokenize(command: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: string | null = null;
  let started = false;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      started = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (started) tokens.push(current);
      current = "";
      started = false;
      continue;
    }
    current += ch;
    started = true;
  }
  if (started) tokens.push(current);
  return tokens;
}

/** Remove leading `$`/`>` prompts, `sudo`, and `FOO=bar` environment assignments. */
export function stripCommandPrefix(tokens: string[]): string[] {
  let rest = [...tokens];
  while (rest.length > 0) {
    const head = rest[0];
    if (head === "$" || head === ">" || head === "%" || head === "sudo") {
      rest = rest.slice(1);
      continue;
    }
    if (/^[A-Za-z_]\w*=/.test(head)) {
      rest = rest.slice(1);
      continue;
    }
    break;
  }
  return rest;
}

function managerOf(token: string): Manager | null {
  const base = token.replace(/\\/g, "/").split("/").pop() ?? token;
  const name = base.replace(/\.(?:cmd|exe)$/i, "");
  if (name === "npm" || name === "pnpm" || name === "yarn") return name;
  return null;
}

/** Split `name@spec`, keeping the `@` of a scope. Returns null for non-package tokens. */
export function splitNpmSpec(token: string): { name: string; specifier: string | null } | null {
  if (!token) return null;
  const at = token.startsWith("@") ? token.indexOf("@", 1) : token.indexOf("@");
  const name = at === -1 ? token : token.slice(0, at);
  const specifier = at === -1 ? null : token.slice(at + 1);
  if (specifier === "") return null;
  return { name, specifier };
}

const NPM_NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i;

function isUrlLike(token: string): boolean {
  return /^(?:git(?:\+\w+)?:|github:|gitlab:|bitbucket:|https?:|file:)/i.test(token);
}

interface CommandOutcome {
  packages: ParsedPackage[];
  warnings: string[];
  handled: boolean;
}

function parseOne(command: string): CommandOutcome {
  const tokens = stripCommandPrefix(tokenize(command));
  if (tokens.length === 0) return { packages: [], warnings: [], handled: false };

  let index = 0;
  let manager = managerOf(tokens[0]);
  if (!manager && (tokens[0] === "npx" || tokens[0] === "bunx") && tokens[1]) {
    manager = managerOf(tokens[1]);
    index = 1;
  }
  if (!manager && tokens[0] === "corepack" && tokens[1]) {
    manager = managerOf(tokens[1]);
    index = 1;
  }
  if (!manager) return { packages: [], warnings: [], handled: false };

  // Skip global flags that appear before the verb, e.g. `pnpm --filter web add x`.
  let verbIndex = index + 1;
  while (verbIndex < tokens.length && tokens[verbIndex].startsWith("-") && VALUE_FLAGS.has(tokens[verbIndex])) {
    verbIndex += 2;
  }
  const verb = tokens[verbIndex];
  if (!verb || !INSTALL_VERBS[manager].has(verb)) {
    return { packages: [], warnings: [], handled: false };
  }

  const packages: ParsedPackage[] = [];
  const warnings: string[] = [];
  let section: PackageSection = "dependencies";
  let global = false;
  const args = tokens.slice(verbIndex + 1);

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--") continue;
    if (arg.startsWith("-") && arg !== "-") {
      const flag = arg.split("=")[0];
      if (DEV_FLAGS.has(flag)) section = "devDependencies";
      else if (OPTIONAL_FLAGS.has(flag)) section = "optionalDependencies";
      else if (PEER_FLAGS.has(flag)) section = "peerDependencies";
      else if (GLOBAL_FLAGS.has(flag)) global = true;
      if (!arg.includes("=") && VALUE_FLAGS.has(flag)) i++;
      continue;
    }

    if (isUrlLike(arg)) {
      packages.push({
        ecosystem: "npm",
        name: arg,
        specifier: arg,
        specifierKind: "url",
        section,
        extras: [],
        raw: arg,
        notes: ["Installed from a URL or git source; the registry name cannot be checked directly."],
      });
      continue;
    }

    const split = splitNpmSpec(arg);
    if (!split || !NPM_NAME.test(split.name)) {
      if (/^(?:\.{1,2}\/|\/|~\/)/.test(arg)) {
        warnings.push(`Skipped local path \`${arg}\`.`);
      } else {
        warnings.push(`Skipped \`${arg}\`: not a valid npm package name.`);
      }
      continue;
    }

    const notes: string[] = [];
    if (global) notes.push("Installed globally.");
    const kind = classifyNpmSpecifier(split.specifier);
    if (kind === "alias" && split.specifier) {
      const target = splitNpmSpec(split.specifier.slice(4));
      if (target) notes.push(`Alias for \`${target.name}${target.specifier ? `@${target.specifier}` : ""}\`.`);
    }
    packages.push({
      ecosystem: "npm",
      name: split.name,
      specifier: split.specifier,
      specifierKind: kind,
      section,
      extras: [],
      raw: arg,
      notes,
    });
  }

  if (packages.length === 0 && warnings.length === 0) {
    warnings.push(`\`${manager} ${verb}\` installs from the manifest; no package names were listed.`);
  }
  return { packages, warnings, handled: true };
}

/** Parse npm, pnpm, and yarn install commands, including chained commands. */
export function parseNpmCommands(input: string): ParseResult {
  const packages: ParsedPackage[] = [];
  const warnings: string[] = [];
  let handled = false;
  for (const command of splitShellCommands(input)) {
    const outcome = parseOne(command);
    if (!outcome.handled) continue;
    handled = true;
    packages.push(...outcome.packages);
    warnings.push(...outcome.warnings);
  }
  if (!handled) warnings.push("No npm, pnpm, or yarn install command was found.");
  return { kind: handled ? "npm-command" : "unknown", packages, warnings };
}

/** True when the text contains an npm, pnpm, or yarn install command. */
export function looksLikeNpmCommand(input: string): boolean {
  return splitShellCommands(input).some((command) => parseOne(command).handled);
}
