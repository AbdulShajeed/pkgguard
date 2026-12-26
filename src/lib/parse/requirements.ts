import { parsePythonRequirement } from "./python-command";
import { classifyPythonSpecifier, type ParsedPackage, type ParseResult } from "./types";

/** Join lines that end with a backslash continuation. */
function logicalLines(input: string): { text: string; line: number }[] {
  const physical = input.replace(/\r\n?/g, "\n").split("\n");
  const lines: { text: string; line: number }[] = [];
  let buffer = "";
  let start = 0;
  physical.forEach((raw, index) => {
    if (buffer === "") start = index + 1;
    if (/\\\s*$/.test(raw)) {
      buffer += raw.replace(/\\\s*$/, " ");
      return;
    }
    lines.push({ text: buffer + raw, line: start });
    buffer = "";
  });
  if (buffer !== "") lines.push({ text: buffer, line: start });
  return lines;
}

/** Remove a comment that starts the line or follows whitespace. */
function stripComment(line: string): string {
  if (line.trimStart().startsWith("#")) return "";
  const match = /\s#/.exec(line);
  return match ? line.slice(0, match.index) : line;
}

const GLOBAL_OPTION = /^--?(?:index-url|extra-index-url|find-links|no-index|trusted-host|pre|prefer-binary|require-hashes|no-binary|only-binary|use-feature|extra-index|default-index|index|find-links|no-deps|all-releases)\b/;

/** Parse a pip `requirements.txt` file. */
export function parseRequirements(input: string): ParseResult {
  const packages: ParsedPackage[] = [];
  const warnings: string[] = [];

  for (const { text, line } of logicalLines(input)) {
    let content = stripComment(text).trim();
    if (!content) continue;

    const fileOption = /^(?:-r|--requirement|-c|--constraint)(?:\s+|=)?(.+)?$/.exec(content);
    if (fileOption && /^(?:-r|--requirement|-c|--constraint)/.test(content)) {
      const isConstraint = content.startsWith("-c") || content.startsWith("--constraint");
      const target = fileOption[1]?.trim();
      warnings.push(
        target
          ? `Line ${line}: \`${isConstraint ? "constraint" : "requirement"}\` file \`${target}\` is referenced; paste it separately to check its packages.`
          : `Line ${line}: missing file name after \`${content}\`.`,
      );
      continue;
    }

    if (GLOBAL_OPTION.test(content)) continue;

    let editable = false;
    const editableMatch = /^(?:-e|--editable)(?:\s+|=)?(.+)$/.exec(content);
    if (editableMatch) {
      editable = true;
      content = editableMatch[1].trim();
    }

    // Drop per-requirement options such as `--hash=sha256:...`.
    content = content.replace(/\s+--hash(?:=|\s+)\S+/g, "").trim();

    if (/^(?:git\+|hg\+|svn\+|bzr\+|https?:\/\/|file:)/i.test(content)) {
      const egg = /[#&]egg=([A-Za-z0-9._-]+)/.exec(content);
      packages.push({
        ecosystem: "pypi",
        name: egg ? egg[1] : content,
        specifier: content,
        specifierKind: "url",
        section: "requirement",
        extras: [],
        raw: text.trim(),
        notes: [
          editable ? "Editable install." : "",
          "Installed from a URL or VCS source; the PyPI name cannot be checked directly.",
        ].filter(Boolean),
      });
      continue;
    }

    if (content === "." || /^(?:\.{1,2}[\\/]|[\\/]|~[\\/])/.test(content) || /\.(?:whl|tar\.gz|zip)$/i.test(content)) {
      warnings.push(
        `Line ${line}: ${editable ? "editable install of" : "install of"} local path or archive \`${content}\`; there is no registry name to check.`,
      );
      continue;
    }

    if (content.startsWith("-")) {
      warnings.push(`Line ${line}: skipped unsupported option \`${content}\`.`);
      continue;
    }

    const req = parsePythonRequirement(content);
    if (!req) {
      warnings.push(`Line ${line}: skipped \`${content}\`: not a valid requirement.`);
      continue;
    }
    const notes: string[] = [];
    if (editable) notes.push("Editable install.");
    if (req.marker) notes.push(`Only installed when \`${req.marker}\`.`);
    if (req.url) notes.push("Direct reference URL; the PyPI name may differ.");
    packages.push({
      ecosystem: "pypi",
      name: req.name,
      specifier: req.url ?? req.specifier,
      specifierKind: req.url ? "url" : classifyPythonSpecifier(req.specifier),
      section: "requirement",
      extras: req.extras,
      raw: text.trim(),
      notes,
    });
  }

  if (packages.length === 0 && warnings.length === 0) {
    warnings.push("No requirements were found.");
  }
  return { kind: "requirements", packages, warnings };
}

/**
 * True when most non-empty lines look like requirement lines rather than shell commands.
 */
export function looksLikeRequirements(input: string): boolean {
  const lines = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  if (lines.length === 0) return false;
  if (lines.some((l) => /^(?:\$\s*)?(?:pip\d*|python\d*|uv|npm|pnpm|yarn)\b/.test(l))) return false;
  const requirementLike = lines.filter(
    (l) =>
      /^(?:-r|-c|-e|--requirement|--constraint|--editable|--index-url|--extra-index-url|--find-links)\b/.test(l) ||
      /^(?:git\+|https?:\/\/)/.test(l) ||
      /^[A-Za-z0-9][A-Za-z0-9._-]*\s*(?:\[[^\]]*\])?\s*(?:(?:===|==|!=|<=|>=|~=|<|>|@|;).*)?$/.test(l),
  );
  return requirementLike.length / lines.length >= 0.6;
}
