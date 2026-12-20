# ASA-CAD -> ASA Lab integration contract

## Decision

ASA-CAD remains a separate repository **and a separate versioned frontend Docker image**.

In production it becomes a first-class ASA Lab module by being reverse-proxied through the same public ASA Lab origin under `/cad/*`.

It is:

- not an iframe;
- not a second login/account system;
- not a CAD compute server;
- not bundled into every normal ASA Lab page.

The separate container serves only the ASA-CAD frontend/runtime assets. Geometry still executes in the learner browser.

## Production topology

```text
browser
  |
  v
ASA Lab public origin / front door
  |
  +---- /api/* -----> asa-api
  |
  +---- /cad/* -----> asa-cad-web
  |
  `---- other UI ---> asa-web
```

The existing ASA Lab web image already uses Caddy and reverse-proxies `/api/*` to `api:4611`. M5 adds the more-specific `/cad/*` route before the generic SPA route.

The user remains on the ASA Lab domain. Existing HttpOnly session cookies and the normal ASA Lab APIs remain authoritative.

## Why separate frontend container

This is the preferred integration because it gives us:

- independent ASA-CAD build/release/rollback;
- exactly the same image for standalone and ASA Lab testing;
- no OpenCascade payload in the normal ASA Lab bundle;
- CAD-specific COOP/COEP/runtime headers without imposing them on every ASA Lab page;
- independent CAD cache/versioning;
- no iframe or cross-origin authentication bridge.

## Module registration

Target registration for the provider. The deployed release describes the CAD
document grammar and mount in [release/manifest.json](../release/manifest.json).
Registration in ASA Lab requires a separate Project Core change and joint tests.

```text
moduleKey: cad
projectType: cad-document
schemaVersion: 4
editorRoute: /cad/projects/:projectId
viewerRoute: /cad/view/:versionId
previewKind: scene
categories: design, engineering
```

The public `CadDocument` union supports:

```text
kind: part | assembly | drawing | fragment | specification | text
```

The six kinds share one project boundary. The presentation selected in the
launcher does not create another module or change the document schema.
ASA Lab owns the session, project ID, draft revision and submitted version.
ASA-CAD owns commands, validation, migration and client-side computation.
The earlier `three-d` module has its own format and stays registered until
the migration is independently verified.

The standalone launcher at `/` and guest editor at `/cad/` use local storage.
Guest presentation URLs carry a local ID. An ASA Lab project always opens at
the server editor route above. The version route is reserved for an immutable
version and the current client reports it as unavailable. It must never
fall back to the editable draft. Read older documents through the migration
layer in memory. Persist v4 only on explicit save. Refuse future schemas
without overwriting their data.

## Entry from ASA Lab

1. Load the same-origin classic script `/cad/choose-editor.js` in the portal
   before handling **+ → 3D-модель**. The entry loads the small UI on demand.
   Call it inside the existing quick-create flow, before issuing any POST.
   The current page stays mounted. Cancellation returns null.

   ```ts
   const editor = await window.chooseAsaCadEditor();
   if (!editor) return;
   // Use the portal's existing createProject result and error handling.
   const result = await api.createProject({
     scope: 'personal', module: 'cad', automaticTitle: true, idempotencyKey,
   });
   if (result.ok) {
     const id = encodeURIComponent(result.data.project.id);
     location.assign('/cad/projects/' + id + '?editor=' + editor + '&returnTo=%2Fhome');
   }
   ```

   Reuse the same idempotency key across retries. Existing `three-d` projects
   continue to open in their original studio. Test with `tests/launcher/portal-picker.mjs`.
2. For a project that already exists, `asaLabCadLaunchPath(project.id)` from
   `src/browser/asaLabLaunch.ts` also supports the modal via `editor=choose`.
   Selection does not create a second project.
3. For direct or resumed links use `editor=kompas|fusion|vassalite`
   (ASA 3D is for millimetre parts). Legacy links default to KOMPAS.
   Switching updates the current URL and preserves document identity,
   unsaved edits and undo in memory. Refresh reads the saved revision.
4. The mark returns to `/#/home` or `/#/projects` for `returnTo=%2Fprojects`.
   Open leads to Projects. New confirms a separate personal project and
   saves pending changes first. A failed save stops creation.
5. Before enabling the portal tile, register the CAD provider and permit
   `cad` in Project Core's database module check. Verify creation, opening,
   conflict handling and return on the ASA Lab staging origin.
   `tests/launcher/lab-project.mjs` uses an isolated API fixture only.

The ASA Lab emblem in `src/web/launcher/LabBrand.tsx` comes from ASA Lab
`apps/web/public/asa-lab-mark.svg`. The name, mark and associated brand
styles are reserved by ASA Lab and excluded from the code license.

## Runtime loading

Target sequence:

```text
learner opens CAD project
        |
        v
browser navigates to same-origin /cad/projects/<projectId>
        |
        v
asa-cad-web returns ASA-CAD HTML/JS
        |
        v
ASA-CAD performs capability check
        |
        v
browser downloads content-hashed OpenCascade WASM
        |
        v
WASM is instantiated in browser RAM
        |
        v
Part/Assembly calculations run on that device
```

Opening ordinary ASA Lab pages/modules must not fetch the CAD JS/WASM payload.

## Client-compute invariant

Production ASA-CAD must have no normal endpoint such as `/compute`, `/rebuild`, `/boolean`, `/fillet`, `/solve` or `/assembly-solve` that executes learner CAD mathematics on a server.

The browser performs:

- sketch solving;
- Part feature construction/recompute;
- assembly mate solving and occurrence placement;
- B-Rep operations;
- tessellation;
- picking/measurement support;
- normal export generation where practical.

Server traffic is for product persistence/education only.

## Persistence adapter

ASA-CAD owns the public project contract, not ASA Lab internals:

```ts
interface CadProjectHost {
  load(): Promise<{ document: CadDocument; revision: number }>;
  save(input: {
    document: CadDocument;
    baseRevision: number;
    mutationId: string;
  }): Promise<{ revision: number }>;
  saveSnapshot?(input: { imageDataUrl: string; sourceRevision: number }): Promise<void>;
}
```

In standalone mode this is backed by fixtures/local storage/IndexedDB.

The ASA Lab client adapter targets Project Core open, draft and snapshot APIs. Portal compatibility still requires the M3X tests.

Version viewing and resolving pinned Assembly component versions are separate requirements, outside the current adapter.

## Part/Assembly persistence

### Part

A Part project saves its parametric sketch/feature document and engine/schema metadata.

### Assembly

An Assembly project saves:

- component occurrence IDs;
- source project/document identity;
- pinned component revision/version;
- occurrence transforms;
- assembly mates/constraints;
- assembly state required for deterministic reopen.

A submitted/published Assembly version must pin the component versions needed to reproduce that exact submission.

Editing a source Part later must not silently alter an already pinned Assembly submission.

## Save/recovery flow

1. User command changes the in-memory `CadDocument`.
2. Local Part/Assembly recompute runs on the device.
3. After a safe command boundary/debounce the serialized document is sent to ASA Lab.
4. ASA Lab saves with `baseRevision` + `mutationId` conflict protection.
5. Editor reports saved state only after server acknowledgement.
6. Local IndexedDB may retain unsent recovery state after crash/network loss.
7. ASA Lab remains cross-device authority.
8. Opening on another device reloads the document and recomputes locally.

## Pre-M5 cross-repository contract preflight

M5 must not be the first time ASA-CAD and ASA Lab discover whether their APIs agree.

A compatibility lane starts before broad M4 completion and remains green while either repository changes the Project Core/CAD boundary.

Both repositories must independently validate the same golden contract fixtures for at least:

- `moduleKey`, project type and route identity;
- native `CadDocument` envelope and schema version;
- load/open success and not-found/forbidden behavior;
- save request/response payload;
- `baseRevision` optimistic concurrency;
- `mutationId` retry/idempotency semantics;
- `409` revision-conflict response and editor recovery path;
- snapshot source-revision semantics;
- immutable/pinned version semantics;
- same-origin session/cookie expectations;
- unsupported/newer schema version failure;
- linked-document resolution contract needed by Assembly and later Drawing/Specification.

Recommended proof pattern:

```text
shared/golden JSON fixture
-> ASA-CAD host-contract test
-> ASA Lab Project Core contract test
-> optional staging E2E
```

A contract change is not complete in one repository while the other repository still fails the shared fixture. Drift is a RED quality-gate result and blocks broad integration work.

## Classes, courses, assignments and submissions

ASA Lab owns the educational workflow.

- A teacher assignment references `moduleKey = cad`.
- Assignment/template metadata may specify initial document kind according to the implemented ASA-CAD capability.
- Starting work creates/resolves the learner CAD project through normal Project Core.
- Autosave writes to that project.
- Submission pins a project revision/version.
- For Assembly submission, all required component versions are also reproducible/pinned.
- Teacher review must open the submitted revision through `/cad/view/:versionId`. If the viewer is unavailable, report this explicitly. Editing the current draft is a separate permission and must never substitute that draft for the submission.

ASA-CAD does not implement its own roster, class, account, assignment or submission database.

## Container deployment

ASA Lab production deploys a pinned image, conceptually:

```text
asa-web:<ASA version>
asa-api:<ASA version>
asa-cad-web:<ASA-CAD version>
```

The exact Compose/Coolify deployment lives in the ASA Lab repository, not ASA-CAD.

ASA Lab never points production at `asa-cad-web:latest` or ASA-CAD `main`. It pins an explicit tested version/tag/digest.

Upgrade flow:

```text
ASA-CAD release
-> standalone Docker/browser tests
-> document compatibility tests
-> protected Part + Assembly workflows
-> ASA Lab staging
-> integration tests
-> update pinned asa-cad-web version
```

Rollback means restoring the previous compatible CAD image version.

## Browser/kernel isolation

The imported Toubkal baseline currently requires SharedArrayBuffer/cross-origin isolation and runs OpenCascade on the main browser thread.

A separate `/cad/*` frontend route lets us put current COOP/COEP headers on the CAD document without changing the normal ASA Lab pages.

Later runtime/threading improvements may remove this requirement, but the public deployment boundary stays the same.

## Device capability tiers

The same project format is used on every supported device.

- Full-capability desktop/laptop: reference editable CAD environment.
- Supported tablet/phone: same native CAD documents and local calculation, with responsive panels and possibly lower visual tessellation/complexity limits.
- Unsupported device: explicit failure/read-only access where possible.

No device silently falls back to server-side CAD compute.

## Integration acceptance gate

Integration is accepted only when:

- M3X/pre-M5 shared contract fixtures are green in both ASA-CAD and ASA Lab;
- `/cad/*` is served from the pinned `asa-cad-web` container through the ASA Lab origin;
- ordinary ASA Lab pages do not download OpenCascade WASM;
- one ASA Lab session/login works in CAD without second authentication;
- browser CPU/RAM perform Part and Assembly mathematics;
- server requests during modeling are persistence/education requests, not geometry RPCs;
- `baseRevision`/`mutationId` conflict and retry behavior passes staging E2E;
- Part save/reopen works cross-device;
- Assembly save/reopen preserves exact component versions and mates;
- assignments/submissions/teacher review use existing ASA Lab flows;
- supported phone/tablet computes locally;
- unsupported hardware fails safely;
- the KOMPAS-oriented UI remains independent from Toubkal UI internals.

See `docs/RUN_AND_DEPLOY.md`, `docs/ASSEMBLIES.md`, `docs/DEVELOPMENT_QUALITY_GATES.md` and `docs/SYSTEM_SPEC.md`.
