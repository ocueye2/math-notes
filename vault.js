// Math Notes v2 — vault model (Obsidian-style file management).
// Pure, no DOM. A vault is a list of files: { path, content, strokes, graphExpr, updatedAt, createdAt }.
// Paths look like "MTH 125/Trig identities.md". Titles are filenames without .md.
// Links are [[Title]], [[Title|alias]], [[Folder/Title]], [[Title#Heading]].
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MathNotesVault = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function titleFromPath(path) {
    const base = String(path).split('/').pop() || '';
    return base.replace(/\.md$/i, '');
  }
  function pathFromTitle(title, folder) {
    const clean = String(title || 'Untitled').trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ') || 'Untitled';
    return (folder ? folder.replace(/\/$/, '') + '/' : '') + clean + '.md';
  }
  function parseFrontmatter(content) {
    const m = /^---\n([\s\S]*?)\n---\n?/.exec(String(content || ''));
    if (!m) return { data: {}, body: String(content || '') };
    const data = {};
    m[1].split('\n').forEach((line) => {
      const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line.trim());
      if (kv) data[kv[1]] = kv[2].trim();
    });
    return { data, body: String(content || '').slice(m[0].length) };
  }
  function stripFrontmatter(content) { return parseFrontmatter(content).body; }

  const LINK_RE = /\[\[([^\]\n]+)\]\]/g;
  function extractLinks(content) {
    const links = [];
    const body = stripFrontmatter(content);
    let m;
    LINK_RE.lastIndex = 0;
    while ((m = LINK_RE.exec(body)) !== null) {
      const raw = m[1].trim();
      const withoutAlias = raw.split('|')[0].trim();
      const withoutHeading = withoutAlias.split('#')[0].trim();
      if (withoutHeading) links.push({ raw, target: withoutHeading, title: titleFromPath(withoutHeading) });
    }
    return links;
  }
  function extractTags(content) {
    const tags = new Set();
    const fm = parseFrontmatter(content);
    if (fm.data.tags) {
      fm.data.tags.replace(/[\[\]]/g, '').split(',').forEach(t => { const v = t.trim().toLowerCase(); if (v) tags.add(v); });
    }
    const body = fm.body;
    const re = /(^|\s)#([A-Za-z0-9_-]+)/g;
    let m;
    while ((m = re.exec(body)) !== null) tags.add(m[2].toLowerCase());
    return Array.from(tags).sort();
  }
  function extractHeadings(content) {
    const body = stripFrontmatter(content);
    return body.split('\n').filter(l => /^#{1,3}\s/.test(l)).map(l => l.replace(/^#+\s*/, '').trim());
  }

  // Build the link index: byTitle, backlinks (title -> [{fromPath, line}]), outgoing (path -> [titles]).
  function buildIndex(files) {
    const byTitle = {};
    const byPath = {};
    files.forEach((f) => { byTitle[titleFromPath(f.path).toLowerCase()] = f; byPath[f.path] = f; });
    const backlinks = {};
    const outgoing = {};
    files.forEach((f) => {
      const links = extractLinks(f.content);
      outgoing[f.path] = links.map(l => l.title);
      links.forEach((l) => {
        const key = l.title.toLowerCase();
        if (!backlinks[key]) backlinks[key] = [];
        const line = stripFrontmatter(f.content).split('\n').find(x => x.includes('[[' + l.raw + ']]')) || '';
        backlinks[key].push({ fromPath: f.path, fromTitle: titleFromPath(f.path), line: line.trim().slice(0, 120) });
      });
    });
    return { byTitle, byPath, backlinks, outgoing };
  }

  function searchFiles(files, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return files.slice();
    return files.filter((f) => {
      const title = titleFromPath(f.path).toLowerCase();
      const body = stripFrontmatter(f.content).toLowerCase();
      const tags = extractTags(f.content).join(' ');
      if (q.startsWith('tag:')) return tags.includes(q.slice(4));
      return title.includes(q) || body.includes(q) || tags.includes(q);
    });
  }

  // Rename a file and update every [[link]] that pointed at its old title/path.
  // Returns a new files array (does not mutate the input).
  function renameFile(files, oldPath, newPath) {
    const oldTitle = titleFromPath(oldPath);
    const newTitle = titleFromPath(newPath);
    return files.map((f) => {
      let content = f.content;
      // Update [[Old Title]], [[Old Title|alias]], [[Old/Title]], [[Old Title#H]]
      content = content.replace(/\[\[([^\]\n]+)\]\]/g, function (whole, inner) {
        const parts = inner.split('|');
        const target = parts[0].trim();
        const targetTitle = titleFromPath(target);
        if (targetTitle.toLowerCase() !== oldTitle.toLowerCase()) return whole;
        const heading = target.includes('#') ? '#' + target.split('#').slice(1).join('#') : '';
        const alias = parts[1] ? '|' + parts[1] : '';
        const newTarget = target.includes('/') ? newPath.replace(/\.md$/i, '') + heading : newTitle + heading;
        return '[[' + newTarget + alias + ']]';
      });
      const path = f.path === oldPath ? newPath : f.path;
      return path === f.path && content === f.content ? f : Object.assign({}, f, { path, content, updatedAt: Date.now() });
    });
  }

  function moveFile(files, oldPath, newFolder) {
    const name = oldPath.split('/').pop();
    const newPath = (newFolder ? newFolder.replace(/\/$/, '') + '/' : '') + name;
    return renameFile(files, oldPath, newPath);
  }

  function folderTree(files) {
    const root = { name: '', path: '', folders: {}, files: [] };
    files.slice().sort((a, b) => a.path.localeCompare(b.path)).forEach((f) => {
      const parts = f.path.split('/');
      let node = root;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!node.folders[parts[i]]) node.folders[parts[i]] = { name: parts[i], path: parts.slice(0, i + 1).join('/'), folders: {}, files: [] };
        node = node.folders[parts[i]];
      }
      node.files.push(f);
    });
    return root;
  }

  function uniquePath(files, wanted) {
    const taken = new Set(files.map(f => f.path.toLowerCase()));
    if (!taken.has(wanted.toLowerCase())) return wanted;
    const base = wanted.replace(/\.md$/i, '');
    let n = 2;
    while (taken.has((base + ' ' + n + '.md').toLowerCase())) n++;
    return base + ' ' + n + '.md';
  }

  return { titleFromPath, pathFromTitle, parseFrontmatter, stripFrontmatter, extractLinks, extractTags, extractHeadings, buildIndex, searchFiles, renameFile, moveFile, folderTree, uniquePath };
});
