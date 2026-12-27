# PkgGuard

Check AI-suggested npm and PyPI packages for hallucinated or slopsquatted names before you install.

Coding assistants sometimes recommend packages that do not exist. When the same invented name shows up again and again, an attacker can register it and publish malicious code. That attack is called **slopsquatting**. PkgGuard reads an install command or manifest, lists every package it would install, and checks each name against public registry metadata.

## Status

Day 2: the parsers from Day 1 turn `npm`, `pnpm`, `yarn`, `pip` and `uv` install commands, `package.json`, and `requirements.txt` into a list of packages with their version specifiers. Read-only npm and PyPI lookups and the lookup API routes are in place. Risk checks and the paste-and-check workbench come in later steps.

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
