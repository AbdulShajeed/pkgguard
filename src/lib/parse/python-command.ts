import { splitShellCommands, stripCommandPrefix, tokenize } from "./npm-command";
import {
  classifyPythonSpecifier,
  type PackageSection,
  type ParsedPackage,
  type ParseResult,
} from "./types";

/** Options that take a separate value. */
const VALUE_OPTIONS = new Set([
  "-r",
  "--requirement",
  "-c",
  "--constraint",
  "-i",
  "--index-url",
  "--extra-index-url",
  "-f",
  "--find-links",
  "-t",
  "--target",
  "--prefix",
  "--root",
  "--python",
  "-p",
  "--src",
  "--platform",
  "--python-version",
  "--implementation",
  "--abi",
  "--only-binary",
  "--no-binary",
  "--proxy",
  "--retries",
  "--timeout",
  "--exists-action",
  "--trusted-host",
  "--cache-dir",
  "--report",
  "--config-settings",
  "-C",
  "--group",
  "--extra",
  "--directory",
  "--project",
  "--index",
  "--default-index",
  "--resolution",
  "--prerelease",
  "--link-mode",
]);

const REQUIREMENT_FILE_OPTIONS = new Set(["-r", "--requirement"]);
const CONSTRAINT_FILE_OPTIONS = new Set(["-c", "--constraint"]);
const EDITABLE_OPTIONS = new Set(["-e", "--editable"]);

const PY_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?/;

export interface PythonRequirement {
  name: string;
  extras: string[];
  specifier: string | null;
  marker: string | null;
  url: string | null;
}

/**
 * Parse one PEP 508 requirement such as `requests[socks]==2.32.3; python_version >= "3.8"`
 * or a direct reference such as `pkg @ https://example.com/pkg.whl`.
 */
export function parsePythonRequirement(text: string): PythonRequirement | null {
  const input = text.trim();
  const nameMatch = PY_NAME.exec(input);
  if (!nameMatch) return null;
  const name = nameMatch[0];
  let rest = input.slice(name.length).trim();

  const extras: string[] = [];
  if (rest.startsWith("[")) {
    const end = rest.indexOf("]");
    if (end === -1) return null;
    extras.push(
      ...rest
        .slice(1, end)
        .split(",")
        .map((e) => e.trim())
        .filter(Boolean),
    );
    rest = rest.slice(end + 1).trim();
  }

  let marker: string | null = null;
  const semi = rest.indexOf(";");
  if (semi !== -1) {
    marker = rest.slice(semi + 1).trim() || null;
    rest = rest.slice(0, semi).trim();
  }

  let url: string | null = null;
  if (rest.startsWith("@")) {
    url = rest.slice(1).trim() || null;
    rest = "";
  }

  if (rest && !/^(?:===|==|!=|<=|>=|~=|<|>)/.test(rest)) return null;
  return { name, extras, specifier: rest || null, marker, url };
}

function isDirectUrl(token: string): boolean {
  return /^(?:git\+|hg\+|svn\+|bzr\+|https?:\/\/|file:)/i.test(token);
}

function isLocalPath(token: string): boolean {
  return token === "." || /^(?:\.{1,2}[\\/]|[\\/]|~[\\/]|[A-Za-z]:[\\/])/.test(token) || /\.(?:whl|tar\.gz|zip)$/i.test(token);
}

interface Outcome {
  handled: boolean;
  packages: ParsedPackage[];
  warnings: string[];
}

function detectInstall(tokens: string[]): { tool: string; args: string[] } | null {
  if (tokens.length === 0) return null;
  const base = (t: string) => t.replace(/\\/g, "/").split("/").pop() ?? t;
  const head = base(tokens[0]);

  if (/^pip\d*(?:\.\d+)?$/.test(head) && tokens[1] === "install") {
    return { tool: "pip", args: tokens.slice(2) };
  }
  if (/^(?:python\d*(?:\.\d+)?|py)$/.test(head)) {
    const m = tokens.indexOf("-m");
    if (m !== -1 && /^pip\d*$/.test(base(tokens[m + 1] ?? "")) && tokens[m + 2] === "install") {
      return { tool: "pip", args: tokens.slice(m + 3) };
    }
    return null;
  }
  if (head === "uv") {
    if (tokens[1] === "add") return { tool: "uv add", args: tokens.slice(2) };
    if (tokens[1] === "pip" && tokens[2] === "install") return { tool: "uv pip", args: tokens.slice(3) };
    return null;
  }
  if ((head === "pipx") && tokens[1] === "install") return { tool: "pipx", args: tokens.slice(2) };
  return null;
}

function parseOne(command: string): Outcome {
  const tokens = stripCommandPrefix(tokenize(command));
  const install = detectInstall(tokens);
  if (!install) return { handled: false, packages: [], warnings: [] };

  const packages: ParsedPackage[] = [];
  const warnings: string[] = [];
  let editable = false;
  let section: PackageSection = "install";
  const args = install.args;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--") continue;

    if (arg.startsWith("-") && arg !== "-") {
      const eq = arg.indexOf("=");
      const option = eq === -1 ? arg : arg.slice(0, eq);
      const inlineValue = eq === -1 ? null : arg.slice(eq + 1);
      // Combined short options such as `-e` attached to a value: `-rrequirements.txt`.
      const attached =
        eq === -1 && arg.length > 2 && !arg.startsWith("--") && ["-r", "-c", "-e"].includes(arg.slice(0, 2))
          ? arg.slice(2)
          : null;
      const shortOption = attached ? arg.slice(0, 2) : option;

      if (EDITABLE_OPTIONS.has(shortOption)) {
        editable = true;
        if (attached) args.splice(i + 1, 0, attached);
        continue;
      }
      if (REQUIREMENT_FILE_OPTIONS.has(shortOption) || CONSTRAINT_FILE_OPTIONS.has(shortOption)) {
        const value = attached ?? inlineValue ?? args[++i];
        const label = CONSTRAINT_FILE_OPTIONS.has(shortOption) ? "constraint" : "requirement";
        warnings.push(
          value
            ? `\`${shortOption} ${value}\` reads a ${label} file; paste that file to check its packages.`
            : `\`${shortOption}\` is missing a file name.`,
        );
        continue;
      }
      if (!inlineValue && VALUE_OPTIONS.has(option)) i++;
      continue;
    }

    const raw = arg;
    if (isDirectUrl(arg)) {
      packages.push({
        ecosystem: "pypi",
        name: arg,
        specifier: arg,
        specifierKind: "url",
        section,
        extras: [],
        raw,
        notes: ["Installed from a URL or VCS source; the PyPI name cannot be checked directly."],
      });
      editable = false;
      continue;
    }
    if (isLocalPath(arg)) {
      warnings.push(
        `${editable ? "Editable install of" : "Install of"} local path \`${arg}\`; there is no registry name to check.`,
      );
      editable = false;
      continue;
    }

    const req = parsePythonRequirement(arg);
    if (!req) {
      warnings.push(`Skipped \`${arg}\`: not a valid Python requirement.`);
      editable = false;
      continue;
    }
    const notes: string[] = [];
    if (editable) notes.push("Editable install.");
    if (req.marker) notes.push(`Only installed when \`${req.marker}\`.`);
    if (install.tool === "pipx") notes.push("Installed as an isolated application with pipx.");
    const specifier = req.url ?? req.specifier;
    packages.push({
      ecosystem: "pypi",
      name: req.name,
      specifier,
      specifierKind: req.url ? "url" : classifyPythonSpecifier(req.specifier),
      section,
      extras: req.extras,
      raw,
      notes,
    });
    if (req.url) packages[packages.length - 1].notes.push("Direct reference URL; the PyPI name may differ.");
    editable = false;
  }
  section = "install";

  if (packages.length === 0 && warnings.length === 0) {
    warnings.push(`\`${install.tool} install\` listed no package names.`);
  }
  return { handled: true, packages, warnings };
}

/** Parse pip, pipx, and uv install commands, including chained commands. */
export function parsePythonCommands(input: string): ParseResult {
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
  if (!handled) warnings.push("No pip or uv install command was found.");
  return { kind: handled ? "python-command" : "unknown", packages, warnings };
}

/** True when the text contains a pip, pipx, or uv install command. */
export function looksLikePythonCommand(input: string): boolean {
  return splitShellCommands(input).some(
    (command) => detectInstall(stripCommandPrefix(tokenize(command))) !== null,
  );
}
