---
description: "The SCM package group: Git repository operations and the browser Version control view."
kind: "package-group"
---

# scm/ — Version-control workflow

English | [中文](README.zh.md)

## Summary

Inspect Git branches, review commits and patches, stage pending changes, and synchronize a Session's checkout from one Version control panel. The Host package owns repository access and writes, while the browser package owns the conversation view and interaction. Install both packages into the same profile to use the workflow. Neither package adds model tools or prompt content.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Choose both layers for the complete browser workflow.

| Package | Role |
|---|---|
| [`scm/`](scm/README.md) | Host-owned Git reads, typed panel Remote, configuration, and serialized repository writes |
| [`client-ui-scm/`](client-ui-scm/README.md) | Browser-owned branch explorer, commit graph, patch presentation, pending changes, and repository controls |

-----

<a id="related-documentation"></a>
## Related documentation

- [Version control subsystem](../../docs/subsystems/scm.md) — checkout data, operation semantics, and the generated Cordis API.
- [app-boot profile section](../boot/app-boot/README.md) — install and reconcile both bundle layers in a profile.
- [Generated configuration catalog](../../docs/config-catalog.md) — inspect the Host package's current configuration defaults.
- [Standalone delivery plugin](../../plugins/dsh-version-control/README.md) — copy one prebuilt bundle folder between source checkouts.

-----

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
