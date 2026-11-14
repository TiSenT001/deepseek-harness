---
description: "Copy a prebuilt Version control bundle with its Host service, browser view, metadata, and rebuild script."
kind: "package-bundle"
---

# dsh-version-control

English | [中文](README.zh.md)

## Summary

Install a single-folder bundle that combines the Version control Host service and browser view. Use this delivery folder when copying the panel between DSH source checkouts without rebuilding it on the target machine. The folder contains the prebuilt runtime, type metadata, patch document, display metadata, and a PowerShell rebuild script. It adds no model tools or prompt content.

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

Copy `dsh-version-control` into the `plugins/` directory of a DSH source checkout. Install or remove the local bundle with these commands, replacing `<name>` and `<checkout>` with your values:

```text
dsh plugin --profile <name> add <checkout>/plugins/dsh-version-control
dsh plugin --profile <name> remove dsh-version-control
```

The add command reconciles the profile and activates the `version-control` row. Restart DSH after changing the installed bundle, then open a conversation in the Web UI to use the Version control view.

### What you get

The bundle combines branch exploration, commit graphs and details, pending changes, patch review, labels, shelves, and explicit repository operations. The Host runtime accesses Git through the Session's services, and the browser runtime contributes the conversation view.

### Rebuild from source

After changing `packages/scm/scm` or `packages/scm/client-ui-scm`, run this command from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File plugins\dsh-version-control\pack.ps1
```

The script builds both source packages, copies their runtime and declarations, rewrites package identifiers for this folder, and refreshes the display metadata. Reinstall the folder after rebuilding it.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The patch inserts one `version-control` row whose package contains both runtime faces. The rebuild script derives this folder from the two workspace packages, so their source and tests remain the owners of behavior.

### Source map

| File | Role |
|---|---|
| [`cordis.patch.yml`](cordis.patch.yml) | Inserts the combined bundle into a profile |
| [`lib/index.js`](lib/index.js) | Prebuilt Host service and repository operations |
| [`lib/client.js`](lib/client.js) | Prebuilt browser Version control view |
| [`pack.ps1`](pack.ps1) | Rebuilds and assembles the delivery folder |
| [`package.json`](package.json) | Bundle, Client, export, and runtime metadata |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [SCM package map](../../packages/scm/README.md) — navigate the owning workspace packages.
- [Host package](../../packages/scm/scm/README.md) — Git behavior, configuration, and repository limits.
- [Browser package](../../packages/scm/client-ui-scm/README.md) — panel behavior and browser-owned limits.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the working-directory notice emitted when a workspace switch changes the Session directory; other panel operations add no model input.

#### KV Cache effect

Workspace switching can affect later directory context through the working-directory service; other panel content adds no request prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These constraints apply to this delivery folder.

- The prebuilt Host runtime resolves its framework dependencies from the source checkout's root `node_modules`; keep the folder inside that checkout.
- The rebuild script targets PowerShell 5.1 or later and requires the repository's pnpm workspace toolchain.
- Product workflow limits remain the same as those documented by the Host and browser packages.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
