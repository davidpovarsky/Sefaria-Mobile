'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const [sourceRoot, dependencyRoot, donorRoot, outRoot] = process.argv.slice(2);
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const metro = require(path.join(donorRoot, 'node_modules/metro'));
const { FileStore } = require(path.join(donorRoot, 'node_modules/metro-cache'));
const originalConfig = require(path.join(sourceRoot, 'metro.config.js'));
const source = fs.readFileSync(path.join(sourceRoot, 'sefaria.js'), 'utf8');
const fixture = fs.readFileSync(path.join(sourceRoot, 'verification/sanitize-html-compat.cjs'), 'utf8');
const bodies = [];
for (const marker of ['  cleanSheetHTML(html) {', '  htmlToTextCanonical: function(html) {']) {
  const start = source.indexOf('\n' + marker) + 1;
  if (start <= 0 || source.indexOf('\n' + marker, start) !== -1) throw new Error('Original method not unique');
  const end = source.indexOf('\n  },', start);
  if (end < start) throw new Error('Original method boundary missing');
  bodies.push(source.slice(start, end + 4));
}
const a = fixture.indexOf('const cases = [');
const b = fixture.indexOf('\nconst results =', a);
if (a < 0 || b < a) throw new Error('Original benign fixture table missing');
const methods = '({\n' + bodies.join(',\n') + '\n})';
const entry = [
  "'use strict';",
  "const sanitizeHtml = require('sanitize-html');",
  "const { decodeHTML } = require('entities');",
  'const methods = ' + methods + ';',
  fixture.slice(a, b),
  'const outcomes = cases.map(([id, method, input, expected]) => ({ id, passed: methods[method](input) === expected }));',
  'globalThis.__OTZ_SANITIZER_BENIGN_COMPONENT__ = { total: outcomes.length, passed: outcomes.filter(x => x.passed).length, outcomes };',
  'if (outcomes.some(x => !x.passed)) throw new Error("Benign sanitizer component mismatch");',
  'console.log(JSON.stringify(globalThis.__OTZ_SANITIZER_BENIGN_COMPONENT__));',
  ''
].join('\n');
fs.mkdirSync(outRoot, { recursive: true });
fs.mkdirSync(path.join(outRoot, 'file-map-cache'), { recursive: true });
const entryPath = path.join(outRoot, 'benign-entry.js');
fs.writeFileSync(entryPath, entry);
const config = {
  ...originalConfig,
  projectRoot: sourceRoot,
  maxWorkers: 1,
  useWatchman: false,
  cacheStores: [new FileStore({ root: path.join(outRoot, 'transform-cache') })],
  fileMapCacheDirectory: path.join(outRoot, 'file-map-cache'),
  watchFolders: [...new Set([...(originalConfig.watchFolders || []), outRoot, path.join(dependencyRoot, 'node_modules'), path.join(donorRoot, 'node_modules')])],
  resolver: {
    ...originalConfig.resolver,
    nodeModulesPaths: [path.join(dependencyRoot, 'node_modules'), path.join(donorRoot, 'node_modules')],
  },
};
fs.writeFileSync(path.join(outRoot, 'INPUTS.json'), JSON.stringify({
  source_sha256: sha(source),
  verbatim_methods_sha256: sha(methods),
  fixture_sha256: sha(fixture),
  entry_sha256: sha(entry),
  original_metro_config_sha256: sha(fs.readFileSync(path.join(sourceRoot, 'metro.config.js'))),
  original_babel_config_sha256: sha(fs.readFileSync(path.join(sourceRoot, 'babel.config.js'))),
  dependency_lock_sha256: sha(fs.readFileSync(path.join(dependencyRoot, 'package-lock.json'))),
  tool_donor: donorRoot,
  component_overrides: ['private entry/output/cache/watch roots', 'single worker', 'candidate dependency root before unchanged original toolchain root'],
  max_workers: 1,
  full_application_bundle_or_runtime_claim: false
}, null, 2) + '\n');
(async () => {
  const bundle = path.join(outRoot, 'benign-ios.jsbundle');
  const mapPath = bundle + '.map';
  await metro.runBuild(config, { entry: entryPath, bundleOut: bundle, sourceMapOut: mapPath, platform: 'ios', dev: false, minify: false, sourceMap: true, sourceMapUrl: path.basename(mapPath) });
  if (!fs.existsSync(mapPath)) throw new Error('Expected actual Metro source map missing');
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const sources = [];
  const contents = [];
  function collect(m) {
    if (m.version !== 3) throw new Error('Unexpected source-map version');
    if (Array.isArray(m.sources)) {
      if (!Array.isArray(m.sourcesContent) || m.sourcesContent.length !== m.sources.length) throw new Error('Incomplete source-map content');
      m.sources.forEach((name, i) => { sources.push(name); contents.push(m.sourcesContent[i]); });
    } else if (Array.isArray(m.sections) && m.sections.length) {
      m.sections.forEach(section => { if (!section.map) throw new Error('External source-map section unsupported'); collect(section.map); });
    } else {
      throw new Error('Missing flat or indexed source-map sources');
    }
  }
  collect(map);
  const matched = sources.filter(x => x.startsWith(path.join(dependencyRoot, 'node_modules/sanitize-html') + '/'));
  if (!matched.length) throw new Error('Candidate sanitizer absent from source map');
  const baseline = sources.filter(x => x.startsWith(donorRoot + '/') && x.includes('/node_modules/sanitize-html/'));
  if (baseline.length) throw new Error('Old donor sanitizer entered candidate bundle');
  const sourceBindings = sources.map((name, i) => {
    if (!path.isAbsolute(name)) return { path: name, virtual: true, content_sha256: sha(contents[i] || '') };
    if (!name.startsWith(sourceRoot + '/') && !name.startsWith(dependencyRoot + '/') && !name.startsWith(donorRoot + '/node_modules/') && !name.startsWith(outRoot + '/')) throw new Error('Unexpected external source-map member: ' + name);
    const actual = fs.readFileSync(name);
    if (typeof contents[i] !== 'string' || sha(actual) !== sha(contents[i])) throw new Error('Source-map bytes do not match actual input: ' + name);
    return { path: name, bytes: actual.length, sha256: sha(actual), actual_content_equal: true };
  });
  fs.writeFileSync(path.join(outRoot, 'BUNDLED-SOURCE-BINDINGS.json'), JSON.stringify(sourceBindings, null, 2) + '\n');
  const result = {
    status: 'METRO_COMPONENT_BUNDLE_PASS',
    at: new Date().toISOString(),
    modules: sources.length,
    candidate_sanitizer_modules: matched,
    old_donor_sanitizer_modules: baseline,
    bundle_bytes: fs.statSync(bundle).size,
    bundle_sha256: sha(fs.readFileSync(bundle)),
    source_map_sha256: sha(fs.readFileSync(mapPath)),
    full_application_or_runtime_claim: false
  };
  fs.writeFileSync(path.join(outRoot, 'METRO-RESULT.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
