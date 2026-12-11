---
description: "Add a Git branch explorer, commit details, pending changes, and explicit repository operations to a dsh profile."
kind: "package-bundle"
---

# @deepseek-ai/dsh-scm

English | [中文](README.zh.md)

## Summary

Add a Version control workflow for inspecting branches, reviewing commits, staging files, and synchronizing a Session's Git checkout. Install this Host layer together with `@deepseek-ai/dsh-client-ui-scm`, which supplies the browser view. The panel follows the Session's current directory or selected workspace and runs Git with the Session's permissions. It adds no model tools or prompt content.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### Install into a profile

From a source checkout, install both layers into the same profile. Replace `<name>` with your profile and `<checkout>` with the repository root:

```text
dsh plugin --profile <name> add <checkout>/packages/scm/scm
dsh plugin --profile <name> add <checkout>/packages/scm/client-ui-scm
```

Each add command reconciles the profile and activates the layer declared by that package's patch document. Local source paths work without publishing either package to npm.

### What you get

The Host layer reads checkout state, branch history, pending changes, diffs (comparison diffs optionally ignore whitespace), blame, labels, shelves, and code-host status, including the current branch's change-request detail. It also performs explicit staging, check-in, fetch, pull, push, merge, rebase, cherry-pick, branch, shelf, review-note, and workspace operations requested through the panel, including checking a branch out into a second working copy under `.dsh/worktrees`.

Git commands use the Session's execution environment and sandbox policy. Writes for one repository run one at a time, including writes requested by different Sessions.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The patch inserts the `scm` row. Its service exposes the panel Remote, resolves the Session's checkout, serializes repository writes, and returns typed results to the browser layer. Configuration defaults and operation schemas live with the service; wire types live in `src/types.ts`.

### Source map

| File | Role |
|---|---|
| [`cordis.patch.yml`](cordis.patch.yml) | Inserts the Host service into a profile |
| [`src/index.ts`](src/index.ts) | Service configuration, Remote methods, and Session binding |
| [`src/repo.ts`](src/repo.ts) | Repository reads and serialized writes |
| [`src/git.ts`](src/git.ts) | Git process execution and output limits |
| [`src/types.ts`](src/types.ts) | Panel wire types and typed error details |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [SCM package map](../README.md) — choose the Host and browser layers.
- [Browser layer](../client-ui-scm/README.md) — panel behavior and browser-owned limits.
- [app-boot profile section](../../boot/app-boot/README.md) — profile layering and bundle reconciliation.
- [Generated configuration catalog](../../../docs/config-catalog.md) — current package configuration defaults.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the working-directory notice emitted when a workspace switch changes the Session directory; other panel operations add no model input.

#### KV Cache effect

Workspace switching can affect later directory context through the working-directory service; other panel content adds no request prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These constraints apply to the current panel workflow.

- No amend, revert-commit, or per-hunk staging: a file is staged or not.
- Revision comparison supports merge-base and direct modes, without line comments in the comparison view.
- The panel creates lightweight tags; it lists annotated tags but does not author them.
- Conflict resolution keeps one whole side, accepts a deletion, or marks hand-edited content; there is no hunk-level conflict editor.
- Creating a branch writes the ref without switching the checkout; select the branch and check it out explicitly.
- Code-host badges and review publishing need the forge bundle, a signed-in `gh`, and the applicable open change request.
- Shelves use `refs/dsh-shelves/*`, synchronize through `origin`, and do not capture ignored files.
- Switching a workspace also changes the Session's agent directory; the panel warns about uncommitted changes but does not block the switch.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
