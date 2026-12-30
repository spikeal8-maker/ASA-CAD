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

The six kinds share one project boundary. The hosted pilot accepts three
v4 document kinds in millimetres. The other kinds remain available locally.

| Hosted document | `cadKind` | Accepted `cadEditor` values | Default |
| --- | --- | --- | --- |
| Part | `part` | `vassalite` (ASA 3D), `kompas`, `fusion` | `vassalite` |
| Drawing | `drawing` | `kompas`, `fusion` | `kompas` |
| Assembly | `assembly` | `kompas` | `kompas` |

The editor choice preserves the module, document schema and document ID.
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
   // The portal helper loads window.chooseAsaCadEditor({ withKind: true })
   // and validates the returned pair. A legacy editor string means a part.
   const choice = await chooseCadProject();
   if (!choice) return;
   await checkCadRelease();
   const result = await api.createProject({
     scope: 'personal', module: 'cad', automaticTitle: true, idempotencyKey,
     cadKind: choice.kind, cadEditor: choice.editor,
   });
   if (result.ok) {
     const id = encodeURIComponent(result.data.project.id);
     location.assign('/cad/projects/' + id + '?editor=' + choice.editor + '&returnTo=%2Fhome');
   }
   ```

   Reuse the same choice and idempotency key on retries. Omitting both new
   fields creates a part in ASA 3D. A converted `three-d` project has its own
   CAD project ID and retains its original source. Test the chooser with
   `tests/launcher/portal-picker.mjs`.
2. Existing links to `/cad/projects/:projectId` and older `editor=choose`
   links resume the editor recorded in `draft.document.metadata.cadEditor`
   after the authorized project read. Older documents use the defaults above.
3. An explicit compatible `editor=kompas|fusion|vassalite` takes precedence.
   Switching updates the current URL and preserves unsaved edits and undo in
   memory. The next save records the selected editor. Refresh reads the saved
   revision and respects the editor in the URL.
4. The mark returns to the ASA Lab home, projects, or an allowlisted classroom
   route from `returnTo`. The all-classes gallery uses the exact path
   `/classrooms?tab=projects`. Unknown or repeated destinations fall back to home.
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

See [CadProjectHost](../src/contracts/application.ts). Standalone storage is local.
Portal renames change the heading on reopen, leaving document data intact.
Autosave uses the Save path 60 seconds after the first unsaved edit.
Further edits and editor switches keep the deadline. Clean projects send
no writes. Manual Save is immediate and required after in-memory migration.
Edits during a PUT stay dirty for the next minute. Transient draft errors
and temporary session-check errors retry on that schedule, respecting
Retry-After. An unchanged retry reuses the original payload, editor and
mutation ID across editor switches. If the client edited or undid the
change after a lost reply, it checks the server first. Only an exact match
with that pending write at the next revision advances its base. A format
upgrade still needs explicit Save if the first attempt fails.

Save As, Drawing from Part, Part from Drawing and drawing imports use one
`POST /api/projects` with `application/vnd.asa.cad-project+json`. Supply
`cadDocument` alongside the title, scope, module, `cadKind` and `cadEditor`.
The 8 MiB request limit includes the UTF-8 envelope. Project Core validates
the supplied snapshot before creation, assigns a fresh document ID and
includes the snapshot in the idempotency fingerprint. A failed validation
leaves no empty project. The copies are independent. A DXF fragment goes
onto a new sheet at the original scale.

The UTF-8 envelope for `PUT /api/projects/:id/draft` uses `application/json`
through 1 MiB and `application/vnd.asa.cad-draft+json` above that, up to 8 MiB.
The body always contains only `document`, `baseRevision` and `mutationId`.
A captured preview is sent to `/snapshot` only after confirmation,
with the acknowledged `sourceRevision`. Card failures leave the draft saved.
Run `tests/launcher/lab-autosave.mjs` against the shell with the fixture API.

The owner preview uses `GET /api/projects/:projectId/preview`. Teacher
observation uses the classroom endpoints and their existing permissions.
The classroom 3D filter includes both `three-d` and `cad` free projects.
Assignment and immutable version viewing remain separate work.

Public gallery viewers receive a read-only v9 CAD display projection.
It replaces project and component IDs, removes private metadata, sheet
signatures and hidden layers, and retains visible geometry and color.
Raw STEP files stay private. A model without a safe display projection
can use its saved cover. Student review requires a valid projection.

## Part/Assembly persistence

### Part

A Part project saves its parametric sketch/feature document and engine/schema metadata.

### Assembly

The hosted picker lists the user's active personal CAD projects and reads
only the selected part through the authorized owner preview. Inserting a
component stores the part snapshot in `occurrences[].part` together with
the source IDs, revision and transform. Reopening or previewing an assembly
uses the embedded geometry. Moving, rotating, duplicating, hiding and removing
components only affect the assembly. Rotations use the assembly axes through
the component origin and persist as XYZW quaternions.

**Проверить редакцию** checks membership in the active personal project list
before fetching the source. The user can inspect the new geometry and choose
one occurrence or all occurrences with the same project, document and revision.
Before applying a change, the editor checks the UTF-8 limit for the proposed
draft, saves pending edits and creates a named version of the previous assembly
through `POST /api/projects/:id/checkpoints`. It verifies the persisted assembly,
source revision and session on both sides of the checkpoint. A failed check
leaves the existing occurrence snapshots intact. A successful change is a
single undo step and follows the usual draft save path. The old assembly,
including its pinned parts, remains available in ASA Lab project history.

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
