---
description: "Add the browser Version control view for branch timelines, commit details, pending changes, and repository actions."
kind: "package-bundle"
---

# @deepseek-ai/dsh-client-ui-scm

English | [中文](README.zh.md)

## Summary

Add the browser Version control view for exploring branch history, inspecting changesets, reviewing patches, and operating the current checkout. Install this layer together with `@deepseek-ai/dsh-scm`, which owns Git access and repository writes. The view keeps branch navigation, graph axes, commit details, and pending changes in one conversation panel. It adds no model tools or prompt content.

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

Each add command reconciles the profile and activates the layer declared by that package's patch document. Open a conversation in the Web UI to use the Version control view.

### What you get

The view provides a branch explorer, current-branch highlighting, author information, horizontal and vertical commit graphs, fixed date axes, commit search, and commit details. Pending changes support file-level staging and check-in, while repository actions provide explicit remote-branch selection for pull and push.

Patch controls support single-column and side-by-side layouts, collapsed-patch expansion, previous and next hunk navigation, and line-anchored review comments. The browser remembers the selected graph density and patch layout.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The patch inserts the `scm-ui` row. The browser entry connects the Host Remote to the conversation view, and the view derives its display from typed snapshots and operation results. React components own layout and interaction; they do not execute Git directly.

### Source map

| File | Role |
|---|---|
| [`cordis.patch.yml`](cordis.patch.yml) | Inserts the browser layer into a profile |
| [`src/client/index.ts`](src/client/index.ts) | Browser plugin entry and Remote connection |
| [`src/client/mount.ts`](src/client/mount.ts) | Locale registration and conversation-view contribution |
| [`src/client/ScmView.tsx`](src/client/ScmView.tsx) | Panel state, commit details, and repository actions |
| [`src/client/locales.ts`](src/client/locales.ts) | Typed English and Chinese panel dictionaries |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [SCM package map](../README.md) — choose the Host and browser layers.
- [Host layer](../scm/README.md) — Git behavior, configuration, and repository limits.
- [app-boot profile section](../../boot/app-boot/README.md) — profile layering and bundle reconciliation.
- [Client contribution guide](../../../docs/cookbook/adding-a-tool.md) — tool and view presentation ownership.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the Host working-directory notice when a workspace switch changes the Session directory; other panel rendering adds no model input.

#### KV Cache effect

Workspace switching can affect later directory context through the working-directory service; other panel content adds no request prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These constraints apply to the current browser layer.

- The view targets the Web UI and requires the Host layer with its Session services.
- The panel follows the Session's selected checkout; it is not a standalone multi-repository application.
- Panel text currently has English and Chinese dictionaries; package display metadata is available in every shipped locale.
- Repository operation limits, including whole-file staging and conflict resolution, are owned by the Host layer.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
