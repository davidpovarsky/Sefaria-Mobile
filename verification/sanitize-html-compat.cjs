'use strict';

// Benign compatibility qualification only. These cases do not reproduce
// vulnerabilities or exercise exploit payloads. They execute the two unchanged
// production method bodies with their real, integrity-locked dependencies.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');

const [sourceRoot, dependencyRoot, outputPath] = process.argv.slice(2);
if (!sourceRoot || !dependencyRoot || !outputPath) {
  throw new Error('Usage: node sanitize-html-compat.cjs SOURCE DEPENDENCIES RESULT');
}
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const sourcePath = path.join(sourceRoot, 'sefaria.js');
const source = fs.readFileSync(sourcePath, 'utf8');
const dependencyRequire = createRequire(path.join(path.resolve(dependencyRoot), 'package.json'));
const sanitizeHtml = dependencyRequire('sanitize-html');
const { decodeHTML } = dependencyRequire('entities');
const bodies = [];
for (const marker of ['  cleanSheetHTML(html) {', '  htmlToTextCanonical: function(html) {']) {
  const start = source.indexOf('\n' + marker) + 1;
  if (start <= 0 || source.indexOf('\n' + marker, start) !== -1) {
    throw new Error('Expected exactly one original production method: ' + marker);
  }
  const end = source.indexOf('\n  },', start);
  if (end < start) throw new Error('Missing original method terminator');
  bodies.push(source.slice(start, end + 4));
}
const methodsText = '({\n' + bodies.join(',\n') + '\n})';
const methods = vm.runInNewContext(methodsText, { sanitizeHtml, decodeHTML }, {
  filename: sourcePath + '#verbatim-sanitizer-methods',
  timeout: 1000
});

const cases = [
  ['sheet-empty', 'cleanSheetHTML', '', ''],
  ['sheet-null', 'cleanSheetHTML', null, ''],
  ['sheet-hebrew-cantillation', 'cleanSheetHTML', 'בְּרֵאשִׁית בָּרָא אֱלֹהִים', 'בְּרֵאשִׁית בָּרָא אֱלֹהִים'],
  ['sheet-spaces-newline', 'cleanSheetHTML', 'שלום&nbsp;\nעולם\u00a0', 'שלום עולם '],
  ['sheet-emphasis', 'cleanSheetHTML', '<b>שָׁלוֹם</b> <em>world</em>', '<b>שָׁלוֹם</b> <em>world</em>'],
  ['sheet-approved-color-align', 'cleanSheetHTML', '<span style="color:#123abc;text-align:right">שלום</span>', '<span style="color:#123abc;text-align:right">שלום</span>'],
  ['sheet-approved-background', 'cleanSheetHTML', '<div style="background-color:rgb(10, 20, 30);text-align:center">אבג</div>', '<div style="background-color:rgb(10, 20, 30);text-align:center">אבג</div>'],
  ['sheet-white-background-policy', 'cleanSheetHTML', '<div style="background-color:rgb(255, 255, 255);text-align:right">שלום</div>', '<div style="text-align:right">שלום</div>'],
  ['sheet-unsupported-formatting', 'cleanSheetHTML', '<span style="font-weight:bold;color:#aabbcc">שלום</span>', '<span style="color:#aabbcc">שלום</span>'],
  ['sheet-list', 'cleanSheetHTML', '<ol><li>א</li><li>ב</li></ol>', '<ol><li>א</li><li>ב</li></ol>'],
  ['sheet-table-colspan', 'cleanSheetHTML', '<table><tbody><tr><td colspan="2">א &amp; ב</td></tr></tbody></table>', '<table><tbody><tr><td colspan="2">א &amp; ב</td></tr></tbody></table>'],
  ['sheet-ordinary-https-link', 'cleanSheetHTML', '<a href="https://www.sefaria.org/Genesis.1?lang=he&with=Rashi" target="_blank">בראשית</a>', '<a href="https://www.sefaria.org/Genesis.1?lang=he&amp;with=Rashi" target="_blank">בראשית</a>'],
  ['sheet-source-sup-class', 'cleanSheetHTML', '<sup class="nechama">א</sup>', '<sup class="nechama">א</sup>'],
  ['sheet-literal-entities', 'cleanSheetHTML', 'א &amp; ב &#x05D2; &lt;טקסט&gt;', 'א &amp; ב ג &lt;טקסט&gt;'],
  ['sheet-ordinary-heading-text', 'cleanSheetHTML', '<h1>כותרת</h1><div>פסקה</div>', 'כותרת<div>פסקה</div>'],
  ['sheet-editor-comment', 'cleanSheetHTML', 'אב<!-- הערת עורך -->גד', 'אבגד'],
  ['sheet-double-escaped-entity', 'cleanSheetHTML', '&amp;lt;שלום&amp;gt;', '&amp;lt;שלום&amp;gt;'],
  ['sheet-mixed-language', 'cleanSheetHTML', '<div>Genesis — בראשית 1:1</div>', '<div>Genesis — בראשית 1:1</div>'],
  ['text-empty', 'htmlToTextCanonical', '', ''],
  ['text-null', 'htmlToTextCanonical', null, ''],
  ['text-hebrew-cantillation', 'htmlToTextCanonical', 'בְּרֵאשִׁית בָּרָא אֱלֹהִים', 'בְּרֵאשִׁית בָּרָא אֱלֹהִים'],
  ['text-block-separators', 'htmlToTextCanonical', '<p>אב</p><div>גד</div>', 'אב\nגד\n'],
  ['text-three-br-forms', 'htmlToTextCanonical', '<div>אב<br>גד<br/>הו<br />זח</div>', 'אב\nגד\nהו\nזח\n'],
  ['text-table-separators', 'htmlToTextCanonical', '<table><tr><td>א</td><td>ב</td></tr><tr><td>ג</td><td>ד</td></tr></table>', 'א\tב\t\nג\tד\t\n'],
  ['text-entity-decoding', 'htmlToTextCanonical', '&amp; &lt; &gt; &quot; &#x05D0; &nbsp;', '& < > " א \u00a0'],
  ['text-single-decoding', 'htmlToTextCanonical', '&amp;lt;אב&amp;gt;', '&lt;אב&gt;'],
  ['text-original-newline-policy', 'htmlToTextCanonical', 'א\nב\tג', 'אבג'],
  ['text-original-list-policy', 'htmlToTextCanonical', '<ul><li>א</li><li>ב</li></ul>', 'אב'],
  ['text-ordinary-article', 'htmlToTextCanonical', '<article><b>שלום</b></article>', 'שלום'],
  ['text-mixed-language', 'htmlToTextCanonical', '<div>Genesis בראשית</div>', 'Genesis בראשית\n'],
  ['text-original-case-sensitive-separators', 'htmlToTextCanonical', '<DIV>א<BR>ב</DIV>', 'אב'],
  ['text-collapse-blank-paragraph', 'htmlToTextCanonical', '<p>א</p><p> </p><p>ב</p>', 'א\nב\n'],
  ['text-emphasis-and-punctuation', 'htmlToTextCanonical', '<b>שָׁלוֹם</b> — <i>world</i>', 'שָׁלוֹם — world'],
  ['text-literal-ampersand', 'htmlToTextCanonical', 'א & ב', 'א & ב'],
  ['text-numeric-entity', 'htmlToTextCanonical', '&#1488;&#1489;&#1490;', 'אבג'],
  ['text-quoted-reference', 'htmlToTextCanonical', '<div>&quot;בראשית א׳&quot;</div>', '"בראשית א׳"\n']
];
const results = cases.map(([id, method, input, expected]) => {
  try {
    const actual = methods[method](input);
    return { id, method, input, expected, actual, passed: actual === expected };
  } catch (error) {
    return { id, method, input, expected, passed: false, error: String(error.stack || error) };
  }
});
const result = {
  schema: 'sefaria.original-sanitizer-benign-compatibility/1',
  at: new Date().toISOString(),
  source: sourcePath,
  source_sha256: sha(source),
  verbatim_methods_sha256: sha(methodsText),
  fixture_sha256: sha(fs.readFileSync(__filename)),
  dependency_root: path.resolve(dependencyRoot),
  dependency_lock_sha256: sha(fs.readFileSync(path.join(dependencyRoot, 'package-lock.json'))),
  sanitizer_version: JSON.parse(fs.readFileSync(path.join(dependencyRoot, 'node_modules/sanitize-html/package.json'))).version,
  entities_version: JSON.parse(fs.readFileSync(path.join(dependencyRoot, 'node_modules/entities/package.json'))).version,
  node: process.version,
  total: results.length,
  passed: results.filter(x => x.passed).length,
  failed: results.filter(x => !x.passed).length,
  source_unchanged: fs.readFileSync(sourcePath, 'utf8') === source,
  boundary: 'Two complete original methods; real locked sanitizer and entities. No app imports, native UI, whole-product runtime, attack or vulnerability-reproduction claim.',
  cases: results
};
fs.writeFileSync(outputPath, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ total: result.total, passed: result.passed, failed: result.failed, sanitizer: result.sanitizer_version, source: result.source_sha256, methods: result.verbatim_methods_sha256 }));
if (result.failed) process.exitCode = 1;
