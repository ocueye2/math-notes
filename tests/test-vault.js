// node tests/test-vault.js
const assert = require('node:assert');
const V = require('../vault.js');

const files = [
  { path: 'Home.md', content: '# Home\n\nSee [[Trig identities]] and [[MTH 125/Final Review|final]].\n' },
  { path: 'MTH 125/Trig identities.md', content: '---\ntags: [mth125]\n---\n\n# Trig identities\n\n$x = 5$\n\nBack to [[Home]]. #trig\n' },
  { path: 'MTH 125/Final Review.md', content: '# Final Review\n\nReview [[Trig identities]].\n' },
];

assert.strictEqual(V.titleFromPath('MTH 125/Trig identities.md'), 'Trig identities');
assert.strictEqual(V.pathFromTitle('Trig identities', 'MTH 125'), 'MTH 125/Trig identities.md');
assert.deepStrictEqual(V.extractLinks(files[0].content).map(l => l.title), ['Trig identities', 'Final Review']);
assert.deepStrictEqual(V.extractTags(files[1].content), ['mth125', 'trig']);

const idx = V.buildIndex(files);
assert.strictEqual(idx.backlinks['trig identities'].length, 2);
assert.deepStrictEqual(idx.outgoing['Home.md'], ['Trig identities', 'Final Review']);

const renamed = V.renameFile(files, 'MTH 125/Trig identities.md', 'MTH 125/Trig.md');
assert.ok(renamed.find(f => f.path === 'MTH 125/Trig.md'));
assert.ok(renamed.find(f => f.path === 'Home.md').content.includes('[[Trig]]'));
assert.ok(renamed.find(f => f.path === 'MTH 125/Final Review.md').content.includes('[[Trig]]'));
assert.ok(renamed.find(f => f.path === 'MTH 125/Trig.md').content.includes('[[Home]]'));

assert.strictEqual(V.searchFiles(files, 'trig').length, 3);
assert.strictEqual(V.searchFiles(files, 'tag:mth125').length, 1);
assert.strictEqual(V.searchFiles(files, 'final').length, 2);

const tree = V.folderTree(files);
assert.ok(tree.folders['MTH 125']);
assert.strictEqual(tree.folders['MTH 125'].files.length, 2);
assert.strictEqual(V.uniquePath(files, 'Home.md'), 'Home 2.md');

console.log('All vault tests passed.');
