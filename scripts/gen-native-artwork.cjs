// Генерация nativeArtwork.ts из манифеста
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'native-icons-manifest.json'), 'utf8'));

const lines = Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b));
const entries = lines.map(([id, m]) => ` '${id}':new URL('./${m.file}',import.meta.url).href,`).join('\n');

const content = `/* Native Fusion 360 command icons extracted from the installed Autodesk Fusion
 * application resources (webdeploy production build). Provenance and exact
 * source paths are audited in scripts/native-icons-manifest.json; re-extraction
 * is scripted in scripts/extract-native-icons.cjs. PNG/SVG files are served
 * through the ordinary bundler asset pipeline via import.meta.url. */
export const nativeCommandIcons:Readonly<Record<string,string>>={
${entries}
};
`;

fs.writeFileSync(path.join(ROOT, 'src/web/fusion/nativeArtwork.ts'), content);
console.log('nativeArtwork.ts создан:', lines.length, 'иконок');