import assert from 'node:assert/strict';
import fs from 'node:fs';

const manifestPath = process.argv[2] ?? 'release/manifest.json';
const schemaPolicyPath = 'spec/process/cad-document-schema-policy.v1.json';
const documentPath = 'src/contracts/document.ts';

assert.ok(fs.existsSync(manifestPath), `Release manifest is missing: ${manifestPath}`);

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const schemaPolicy = JSON.parse(fs.readFileSync(schemaPolicyPath, 'utf8'));
const documentSource = fs.readFileSync(documentPath, 'utf8');

const sourceVersionMatch = documentSource.match(
  /export const CAD_DOCUMENT_SCHEMA_VERSION\s*=\s*(\d+)\s+as const/,
);
assert.ok(sourceVersionMatch, 'CAD_DOCUMENT_SCHEMA_VERSION must remain statically readable');

const sourceVersion = Number(sourceVersionMatch[1]);
const policyVersion = schemaPolicy.currentCadDocumentSchemaVersion;
const releaseVersion = manifest.cadDocumentSchemaVersion;

assert.equal(Number.isInteger(sourceVersion), true, 'Production schema version must be an integer');
assert.equal(Number.isInteger(policyVersion), true, 'Schema policy current version must be an integer');
assert.equal(Number.isInteger(releaseVersion), true, 'Release schema version must be an integer');
assert.ok(releaseVersion > 0, 'Release schema version must be positive');

assert.equal(
  policyVersion,
  sourceVersion,
  'Schema policy current version must equal production CAD_DOCUMENT_SCHEMA_VERSION',
);
assert.equal(
  releaseVersion,
  sourceVersion,
  `Release manifest schema version must equal production CAD_DOCUMENT_SCHEMA_VERSION (${sourceVersion})`,
);

const currentSchema = schemaPolicy.schemas?.find((schema) => schema.version === sourceVersion);
assert.ok(currentSchema, `Schema policy must declare current schema version ${sourceVersion}`);

// Keep the deployable artifact, the public Project Core contract and all three
// registration examples aligned. The browser route tests exercise the builders.
assert.equal(manifest.mountPath, '/cad');
assert.equal(manifest.editorRoute, `${manifest.mountPath}/projects/:projectId`);
assert.equal(manifest.viewerRoute, `${manifest.mountPath}/view/:versionId`);
const registration = {
  moduleKey: 'cad',
  projectType: 'cad-document',
  schemaVersion: String(sourceVersion),
  editorRoute: manifest.editorRoute,
  viewerRoute: manifest.viewerRoute,
};
function verifyRegistration(markdown, path) {
  const examples = [...markdown.replaceAll('\r\n', '\n').matchAll(/^```text\n(moduleKey: cad\n[\s\S]*?)\n```$/gm)];
  assert.equal(examples.length, 1, `${path} needs one CAD module registration`);
  const lines = examples[0][1].split('\n');
  for (const [field, expected] of Object.entries(registration)) {
    assert.deepEqual(lines.filter(line => line.startsWith(field + ':')), [field + ': ' + expected],
      `${path} registration disagrees with the release for ${field}`);
  }
}
for (const path of ['docs/ARCHITECTURE.md', 'docs/SYSTEM_SPEC.md', 'docs/ASA_LAB_INTEGRATION.md']) {
  const markdown = fs.readFileSync(path, 'utf8');
  verifyRegistration(markdown, path);
  for (const field of ['schemaVersion', 'editorRoute', 'viewerRoute']) {
    const changed = markdown.replace(field + ': ' + registration[field], field + ': invalid');
    assert.throws(() => verifyRegistration(changed, path), new RegExp(field));
  }
}

console.log(
  `ASA-CAD release schema contract PASS (source=${sourceVersion}; policy=${policyVersion}; release=${releaseVersion}; manifest=${manifestPath})`,
);
