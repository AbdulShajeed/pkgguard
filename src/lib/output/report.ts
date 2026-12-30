import type { AnalyzeResult } from "../risk/analyze";
import type { PackageRisk } from "../risk/types";
import { generatePinnedCommand, managersForKind, PACKAGE_MANAGER_LABELS, type PackageManager } from "./pin";

export interface ReportOptions {
  /** Time the report was generated. Defaults to now. */
  generatedAt?: Date;
  /** Package manager for the pinned command. Defaults to the first manager that fits the input. */
  manager?: PackageManager;
}

const LEVEL_LABELS: Record<string, string> = {
  info: "Info",
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

const KIND_LABELS: Record<AnalyzeResult["kind"], string> = {
  "npm-command": "npm / pnpm / yarn command",
  "python-command": "pip / uv command",
  "package-json": "package.json",
  requirements: "requirements.txt",
  unknown: "unrecognised input",
};

/** Escape characters that would change how inline Markdown is rendered. */
export function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_{}\[\]<>|])/g, "\\$1").replace(/\r?\n/g, " ");
}

function inlineCode(text: string): string {
  return text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``;
}

function formatTimestamp(date: Date): string {
  return Number.isNaN(date.getTime()) ? "unknown time" : date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function packageSection(pkg: PackageRisk): string[] {
  const lines: string[] = [];
  lines.push(`### ${escapeMarkdown(pkg.name)} (${pkg.ecosystem === "npm" ? "npm" : "PyPI"})`);
  lines.push("");
  lines.push(`- Risk: **${LEVEL_LABELS[pkg.level]}** (score ${pkg.score}/100)`);
  lines.push(`- Requested version: ${pkg.specifier ? inlineCode(pkg.specifier) : "none"} (${pkg.specifierKind})`);
  const latest = pkg.metadata?.latestVersion;
  if (pkg.lookupStatus === "found" && latest) lines.push(`- Latest version on the registry: ${inlineCode(latest)}`);
  if (pkg.lookupStatus === "missing") lines.push("- Registry status: not found");
  if (pkg.lookupStatus === "error") lines.push("- Registry status: lookup failed");
  if (pkg.findings.length === 0) {
    lines.push("- Findings: none");
  } else {
    lines.push(`- Findings (${pkg.findings.length}):`);
    for (const finding of pkg.findings) {
      const evidence = finding.evidence ? ` (${inlineCode(finding.evidence)})` : "";
      lines.push(
        `  - **${LEVEL_LABELS[finding.severity]}** ${escapeMarkdown(finding.title)}: ${escapeMarkdown(finding.message)}${evidence}`,
      );
    }
  }
  lines.push("");
  return lines;
}

/**
 * Serialize an analyze result as a Markdown report: a timestamp, the summary,
 * one section per package with its findings, and the pinned install command.
 */
export function toMarkdownReport(result: AnalyzeResult, options: ReportOptions = {}): string {
  const generatedAt = options.generatedAt ?? new Date();
  const { summary } = result;
  const lines: string[] = [];

  lines.push("# PkgGuard report");
  lines.push("");
  lines.push(`Generated: ${formatTimestamp(generatedAt)}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(`- Input read as: ${KIND_LABELS[result.kind]}`);
  lines.push(`- Packages checked: ${summary.packages}`);
  lines.push(`- Findings: ${summary.findings}`);
  lines.push(`- Overall risk: **${LEVEL_LABELS[summary.highestLevel]}**`);
  lines.push(
    `- By level: Critical ${summary.byLevel.critical}, High ${summary.byLevel.high}, Medium ${summary.byLevel.medium}, Low ${summary.byLevel.low}`,
  );
  if (result.duplicatesRemoved > 0) {
    lines.push(`- Duplicate mentions merged: ${result.duplicatesRemoved}`);
  }
  lines.push("");

  if (result.warnings.length > 0) {
    lines.push("## Notes from reading the input");
    lines.push("");
    for (const warning of result.warnings) lines.push(`- ${escapeMarkdown(warning)}`);
    lines.push("");
  }

  lines.push("## Packages");
  lines.push("");
  if (result.packages.length === 0) {
    lines.push("No packages were found in the input.");
    lines.push("");
  } else {
    for (const pkg of result.packages) lines.push(...packageSection(pkg));
  }

  const managers = managersForKind(result.kind, result.packages);
  const manager = options.manager ?? managers[0];
  if (manager && result.packages.length > 0) {
    const pinned = generatePinnedCommand(result.packages, manager);
    lines.push(`## Pinned install command (${PACKAGE_MANAGER_LABELS[manager]})`);
    lines.push("");
    if (pinned.command) {
      lines.push("```sh");
      lines.push(pinned.command);
      lines.push("```");
    } else {
      lines.push("No package could be pinned to a verified version.");
    }
    lines.push("");
    const leftOut = pinned.skipped.filter((item) => item.reason !== "other-ecosystem");
    if (leftOut.length > 0) {
      lines.push(`${plural(leftOut.length, "package")} left out:`);
      lines.push("");
      for (const item of leftOut) lines.push(`- ${escapeMarkdown(item.note)}`);
      lines.push("");
    }
  }

  lines.push("---");
  lines.push("");
  lines.push("Generated by PkgGuard. Registry data is a snapshot; review each package before installing.");
  lines.push("");
  return lines.join("\n");
}

/** File name for a downloaded report, e.g. `pkgguard-report-2026-12-30.md`. */
export function reportFileName(generatedAt: Date = new Date()): string {
  const day = Number.isNaN(generatedAt.getTime()) ? "report" : generatedAt.toISOString().slice(0, 10);
  return `pkgguard-report-${day}.md`;
}
