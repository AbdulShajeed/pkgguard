# PkgGuard

Check AI-suggested npm and PyPI packages for hallucinated or slopsquatted names before you install.

Coding assistants sometimes recommend packages that do not exist. When the same invented name shows up again and again, an attacker can register it and publish malicious code. That attack is called **slopsquatting**. PkgGuard reads an install command or manifest, lists every package it would install, and checks each name against public registry metadata.

## Status

Day 1: the parsers are in place. They turn `npm`, `pnpm`, `yarn`, `pip` and `uv` install commands, `package.json`, and `requirements.txt` into a list of packages with their version specifiers. Registry lookups, risk checks and the paste-and-check workbench come in later steps.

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
