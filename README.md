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
