# PkgGuard

Check AI-suggested npm and PyPI packages for hallucinated or slopsquatted names before you install.

Coding assistants sometimes recommend packages that do not exist. When the same invented name shows up again and again, an attacker can register it and publish malicious code. That attack is called **slopsquatting**. PkgGuard reads an install command or manifest, lists every package it would install, and checks each name against public registry metadata.

## Status

Day 5: the parsers from Day 1 turn `npm`, `pnpm`, `yarn`, `pip` and `uv` install commands, `package.json`, and `requirements.txt` into a list of packages with their version specifiers. Read-only npm and PyPI lookups and the lookup API routes are in place. Risk checks, scoring, and the analyze pipeline are in `src/lib/risk`. Day 4 adds the `/check` workbench and the `/api/analyze` route that runs the pipeline. Day 5 adds a pinned install command, Markdown report export, the `/rules` reference page, and an accessibility pass.

## Privacy

PkgGuard only needs package names. Lookups are read-only requests for public npm and PyPI metadata. Your source code and secrets are never needed.

## Development

```bash
npm ci
npm run dev
```

Checks (the same steps CI runs):

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zod, Vitest.

## Parsers

All parsers live in `src/lib/parse` and run locally on the pasted text. They make no network requests.

`parseInput(text)` in `src/lib/parse/index.ts` detects the input type and returns:

- `kind`: `npm-command`, `python-command`, `package-json`, `requirements`, or `unknown`
- `packages`: one entry per package, with `ecosystem`, `name`, `specifier`, `specifierKind`, `section`, `extras`, `raw`, `notes`, `occurrences`, and `sources`
- `warnings`: notes about skipped lines, referenced requirement files, local paths, or unrecognized input
- `duplicatesRemoved`: how many repeated mentions were merged

| Module | Handles |
| --- | --- |
| `npm-command.ts` | `npm install`/`npm i`, `pnpm add`/`pnpm i`, `yarn add`; scoped names, `@version` suffixes, `-D`/`-O`/`--save-peer`/`-g`, flags with values, prompts and `sudo`, chained commands |
| `python-command.ts` | `pip`/`pip3 install`, `python -m pip install`, `uv pip install`, `uv add`, `pipx install`; extras, PEP 508 specifiers and markers, `-r`/`-c` files, editable and URL installs |
| `package-json.ts` | `dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies`; fenced code blocks; invalid JSON |
| `requirements.ts` | comments, markers, line continuations, `-r`/`-c` includes, `-e` editables, URL/VCS lines, index options, hashes |
| `types.ts` | shared types, Zod schemas, and the specifier classifier |

### Specifier kinds

| Kind | npm examples | PyPI examples |
| --- | --- | --- |
| `pinned` | `1.2.3`, `1.2.3-beta.1` | `==2.32.3`, `===1.0` |
| `range` | `^1.2.3`, `~1.2`, `>=1 <2`, `1.x` | `>=1.0`, `~=1.4`, `>=1,<2`, `==1.2.*` |
| `tag` | `latest`, `next` | — |
| `unpinned` | no version, `*` | no specifier |
| `url` | `github:user/repo`, tarball URLs | `git+https://...`, direct references |
| `alias` | `npm:other-pkg@1.0.0` | — |
| `path` | `workspace:*`, `file:` paths | — |

### Deduplication

Repeated packages are merged by ecosystem and normalized name (npm names compare case-insensitively; PyPI names follow PEP 503, so `Typing_Extensions` and `typing.extensions` are the same). The first mention is kept, but a later pinned specifier replaces an unpinned or ranged one. Conflicting specifiers of the same kind are recorded in `notes`.

### Example

```ts
import { parseInput } from "@/lib/parse";

const result = parseInput("npm install react react-dom && npm i -D react@18.3.1");
// result.kind === "npm-command"
// result.packages[0] -> { name: "react", specifier: "18.3.1", specifierKind: "pinned", occurrences: 2, ... }
```

## Registry lookups

Lookups live in `src/lib/registry`. They are read-only `GET` requests to the public npm registry (`https://registry.npmjs.org`) and the PyPI JSON API (`https://pypi.org/pypi/<name>/json`). Only the package name is sent.

Each result is normalized to:

- `status`: `found`, `missing` (the registry returned 404), or `error`
- `latestVersion`, `firstPublishedAt`, `lastPublishedAt`, `ageDays`, `releaseCount`
- `deprecated` and `deprecationMessage` (npm deprecation, or a yanked latest PyPI release)
- `yankedRatio`: share of PyPI releases whose files are all yanked; `null` for npm
- `license`, `repositoryUrl`, `homepageUrl`, `registryUrl`
- `error`: `{ code, message }` when `status` is `error`

Repository and homepage values from the registries are sanitized: only `http` and `https` URLs are kept, credentials and fragments are removed, and `git+`, `git://`, `git@`, and `github:owner/repo` forms are rewritten to `https`.

### Limits

- Requests time out after 8 seconds.
- Response bodies are capped at 2 MiB while streaming.
- Only `https://registry.npmjs.org` and `https://pypi.org` are fetched. Redirects are rejected.
- Every request sends `User-Agent: PkgGuard/0.1 (+https://github.com/AbdulShajeed/pkgguard)`.
- HTTP 429 and 5xx responses are retried once. A second failure is returned as an error.
- A batch accepts at most 50 packages and runs at most 4 lookups at a time (hard cap 8).
- Invalid names are rejected before any network request.

### Caching

Results are kept in a process-local in-memory cache for 10 minutes, with at most 500 entries and least-recently-used eviction. Concurrent lookups for the same package share one request. Found and missing results are cached; errors are not, so a later request can retry. The cache is not shared across server instances and is cleared when the process restarts.

### API

`GET /api/lookup/{ecosystem}/{name}`

`ecosystem` is `npm` or `pypi`. Scoped npm names use two path segments, for example `/api/lookup/npm/@types/node`.

- `200` with the metadata when the package is found or missing
- `400` for an unknown ecosystem or an invalid name
- `502` when the registry lookup fails

Found and missing responses send `Cache-Control: public, max-age=300`. Errors send `Cache-Control: no-store`.

`POST /api/lookup`

```json
{ "packages": [{ "ecosystem": "npm", "name": "react" }, { "ecosystem": "pypi", "name": "requests" }] }
```

Returns `{ results, stats }`. `stats` counts requested packages, unique packages after deduplication, duplicates removed, cache hits, and found, missing, and error results. One failed lookup does not fail the batch. Invalid JSON, an empty list, or more than 50 packages returns `400`.

### Privacy

Lookups send only a package name to the public npm or PyPI registry. Pasted source code, manifests beyond the package names, and secrets are not sent. The lookup routes do not log request bodies.

## Risk checks

Risk checks live in `src/lib/risk`. `analyzeInput(text)` parses the pasted text, looks up each package, runs every check, and scores the result. The checks themselves are pure functions over parsed packages and registry metadata. They do not make network requests.

| Check | Module | What it flags |
| --- | --- | --- |
| Missing package | `checks/missing.ts` | A name the registry returns as not found (`critical`). This is the main hallucination and slopsquatting signal. An invalid name is `high`. A failed lookup is reported as `info` under `lookup-error`, so it is not treated as missing and not treated as safe. |
| Newly published | `checks/new-package.ts` | A found package first published less than 7 days ago (`high`) or less than 30 days ago (`medium`). Both limits can be changed with `highUnderDays` and `mediumUnderDays`. |
| Low signal | `checks/low-signal.ts` | One published release (`low`), no releases (`medium`), no repository link (`low`), no license (`low`), a deprecated latest release (`medium`), or PyPI releases that are at least half yanked (`medium`, or `high` when every release is yanked). |
| Typosquat | `checks/typosquat.ts` | A name that is 1 edit from a popular package (`high`), 2 edits away when both names are at least 8 characters (`medium`), or the same as a popular package after ignoring case, separators, or an npm scope (`medium`). Exact popular packages are skipped. |
| Unpinned version | `checks/unpinned.ts` | No version, a wildcard, or a dist-tag such as `latest` (`medium`). An open-ended range such as `>=1.0.0` or `>=1.0` with no upper bound (`low`). Exact versions and bounded ranges such as `^1.2.3`, `~1.2`, and `~=1.4` are not flagged. |

### Typosquat matching

`popular.ts` holds curated lists of widely used npm and PyPI packages. `distance.ts` computes the optimal string alignment distance (restricted Damerau-Levenshtein), which counts an adjacent swap as one edit. Names are compared in lowercase with `-`, `_`, and `.` treated as the same separator, and an npm scope is removed before comparison.

### Scoring

Each finding adds points: `info` 0, `low` 10, `medium` 25, `high` 50, `critical` 80. The total is capped at 100.

| Score | Level |
| --- | --- |
| 0–19 | `low` |
| 20–44 | `medium` |
| 45–74 | `high` |
| 75–100 | `critical` |

The level is also raised to match the most serious finding, so one `critical` missing-package finding is always `critical`.

`analyzeInput` returns each package with its findings, score, and level, plus a summary: package count, counts by level, the highest level, the highest score, and the number of findings.

```ts
import { analyzeInput } from "@/lib/risk/analyze";

const result = await analyzeInput("npm install expres");
// result.packages[0].findings includes a typosquat finding for "express"
// result.summary.highestLevel is the worst level in the input
```

## Check workbench

The `/check` page is the paste-and-check workbench.

1. Paste an `npm`, `pnpm`, `yarn`, `pip` or `uv` install command, a `package.json`, or a `requirements.txt`. A hint under the box shows which kind of input was detected.
2. Or load one of the labelled EXAMPLE snippets (npm command, pip command, `package.json`, `requirements.txt`). Their package names are invented for the examples, so most of them show up as not found on the registry.
3. Choose **Check packages**. While the check runs, a skeleton is shown and **Cancel** stops the request.
4. The results show parser notes for lines that were skipped, a summary (package count, count at each risk level, overall level), and one card per package.

Each card shows the package name, ecosystem, requested version and how tightly it is pinned, the 0–100 score, the risk level, and every finding with its severity. Below that it shows the package age, release count, latest version, license, and links to the repository and the registry page when the registry provides them.

The results list can be filtered by risk level (Critical, High, Medium, Low; several levels can be selected) and sorted by highest score or by name. The landing page button **Try the checker with an example** opens `/check?example=npm-command`, which fills the paste box with the npm example. Other example ids are `pip-command`, `package-json`, and `requirements`.

The workbench components live in `src/components/check`, the examples in `src/lib/examples.ts`, and the filter and sort helpers in `src/lib/results/filter.ts`.

### POST /api/analyze

The workbench sends the pasted text to `POST /api/analyze`.

```json
{ "input": "npm install pkgguard-example-router@2.1.0" }
```

The route validates the body with zod, parses the text, looks up each package name, runs the risk checks, and returns the `analyzeInput` result: `kind`, `warnings`, `duplicatesRemoved`, `packages` (each with findings, score, level, and registry metadata), `summary`, and `lookupStats`.

| Status | When |
| --- | --- |
| `200` | The input was analyzed. Input the parser cannot read still returns `200` with no packages and a warning. |
| `400` | The body is not JSON, has no `input` string, `input` is empty, or the text lists more than 50 packages. |
| `413` | The request body is larger than 64 KiB, or `input` is longer than 20,000 characters. |
| `500` | The analysis failed unexpectedly. |

Responses send `Cache-Control: no-store`. Only package names are sent on to the public npm and PyPI registries.

## Pinned install command

After a check, `/check` shows a **Pinned install command** panel. It rewrites the install command so every package that was found on its registry is pinned to the latest version that registry reported (`src/lib/output/pin.ts`).

- npm input (`npm`/`pnpm`/`yarn` commands and `package.json`) can be written as `npm install name@1.2.3`, `pnpm add name@1.2.3`, or `yarn add name@1.2.3`. Scoped names such as `@scope/name@1.2.3` are kept.
- Python input (`pip`/`uv` commands and `requirements.txt`) can be written as `pip install name==1.2.3` or `uv pip install name==1.2.3`. Extras (`requests[socks]==2.32.3`) and environment markers are kept, and requirements that need it are single-quoted for the shell.
- Packages that do not exist on the registry, packages whose lookup failed or returned no usable version, and packages installed from a URL, local path, or npm alias are left out. The panel lists them under **packages left out** with the reason.
- **Copy command** copies the command to the clipboard.

The pinned version is the latest release at check time, not the version the input asked for. Review it before installing.

## Markdown report

The **Markdown report** section at the bottom of the results (`src/components/check/ExportActions.tsx`) exports the check as Markdown, built by `toMarkdownReport` in `src/lib/output/report.ts`. The report contains:

- a UTC timestamp
- a summary: input kind, packages checked, findings, overall risk, and counts by level
- parser notes, when there are any
- one section per package with its risk level, score, requested and latest versions, and findings
- the pinned install command, using the package manager selected in the pinned-command panel, plus the packages left out

**Copy Markdown** copies the report to the clipboard. **Download .md** saves it as `pkgguard-report-YYYY-MM-DD.md`.

## Rules reference

`/rules` lists every risk check from the catalogue in `src/lib/risk/rules.ts`: missing package, newly published, low-signal package, possible typosquat, unpinned version, and lookup failed. Each entry gives the severities the check can produce, what it checks, why it matters, and how to fix it. Each finding on a package card links to its rule with **About this check** (`/rules#<check-id>`), and **Rules** is in the nav on every page. A test checks that every check id has a catalogue entry and that every id the check modules emit is listed.

## Accessibility

- The paste box has a visible label and is described by the input-type hint. The risk-level filters are a labelled group, and the sort selector has a label.
- A visually hidden polite live region announces the outcome of each check, for example `Check finished. 2 packages checked, 1 finding. Overall risk critical. By level: 1 critical, 1 low.`
- When a check finishes, keyboard focus moves to the **Results** heading, or to the **Summary** heading when no packages were found.
- Severity badges, the summary counts, and the filter buttons show a distinct shape icon and a text label for each level, so severity does not depend on colour.
- Links, buttons, form fields, and the disclosure summary show a visible focus outline, including in dark mode and forced-colours mode.

## Roadmap

Week one:

- [x] Day 1: Scaffold, CI, README, and install-command and manifest parsers
- [x] Day 2: Read-only npm and PyPI registry lookups and lookup API routes
- [x] Day 3: Risk checks, scoring, and the analyze pipeline
- [x] Day 4: `/check` workbench and `/api/analyze`
- [x] Day 5: Pinned install command, Markdown report export, `/rules` reference page, accessibility pass, README docs

The week-one build is done. Deployment is a separate step.
