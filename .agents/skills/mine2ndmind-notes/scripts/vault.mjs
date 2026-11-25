import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

export const hash = text => createHash('sha256').update(text).digest('hex');
const protectedNotes = new Set(['agents.md', 'readme.md', 'atlas/note agent role.md', 'atlas/note agent.md', 'atlas/agent log.md']);

export class Vault {
  constructor(root, backupDir) {
    this.root = fs.realpathSync(root);
    this.backupDir = backupDir;
    this.reads = new Set();
    this.changes = new Set();
    if (!fs.existsSync(path.join(this.root, 'Home.md')) || !fs.statSync(path.join(this.root, 'Atlas')).isDirectory()) {
      throw new Error('Select a Mine2ndMind vault containing Home.md and Atlas/.');
    }
  }

  resolve(name, writing = false) {
    const parts = name.replaceAll('\\', '/').split('/');
    if (path.isAbsolute(name) || parts.some(p => !p || p.startsWith('.') || p.includes(':')) || !name.endsWith('.md')) {
      throw new Error('Use a relative Markdown note path within the vault.');
    }
    const normalized = parts.join('/');
    if (writing && (protectedNotes.has(normalized.toLowerCase()) || parts.at(-1).toLowerCase() === '_index.md' || (parts.length === 1 && normalized !== 'Home.md'))) {
      throw new Error('This file is maintained by the host, not the note model.');
    }
    let cursor = this.root;
    for (let i = 0; i < parts.length; i++) {
      cursor = path.join(cursor, parts[i]);
      if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink()) throw new Error('Linked filesystem paths are excluded.');
      if (i === 0 && parts.length > 1 && (!fs.existsSync(cursor) || !fs.statSync(cursor).isDirectory())) {
        throw new Error('File into an existing vault area.');
      }
    }
    return cursor;
  }

  list() {
    const notes = [];
    const visit = dir => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || entry.isSymbolicLink() || ['node_modules', '__pycache__'].includes(entry.name)) continue;
        const target = path.join(dir, entry.name);
        if (entry.isDirectory()) visit(target);
        else if (entry.isFile() && entry.name.endsWith('.md')) notes.push(path.relative(this.root, target).split(path.sep).join('/'));
      }
    };
    visit(this.root);
    return notes.sort();
  }

  read(name) {
    const target = this.resolve(name);
    if (fs.statSync(target).size > 256_000) throw new Error('Note exceeds the 256 KB read limit; request a smaller source excerpt from the caller.');
    const content = fs.readFileSync(target, 'utf8');
    this.reads.add(name);
    return { path: name, sha256: hash(content), content };
  }

  search(query) {
    if (!query.trim()) throw new Error('Supply a search phrase.');
    const needle = query.toLowerCase();
    const results = [];
    for (const name of this.list()) {
      const target = this.resolve(name);
      if (fs.statSync(target).size > 256_000) continue;
      const lines = fs.readFileSync(target, 'utf8').split(/\r?\n/);
      const matches = lines.flatMap((line, i) => line.toLowerCase().includes(needle) ? [{ line: i + 1, text: line.slice(0, 500) }] : []).slice(0, 3);
      if (matches.length || name.toLowerCase().includes(needle)) results.push({ path: name, matches });
      if (results.length >= 30) break;
    }
    return results;
  }

  write(name, content, expectedSha256) {
    const target = this.resolve(name, true);
    if (Buffer.byteLength(content) > 128_000) throw new Error('Keep a single note under 128 KB.');
    const previous = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    if ((previous === null ? null : hash(previous)) !== expectedSha256) {
      throw new Error('Note changed or was not read: read its current SHA-256 before updating. Use null only for a new note.');
    }
    if (previous === content) return { path: name, changed: false };
    if (previous !== null) {
      const backup = path.join(this.backupDir, hash(name), `${hash(previous)}.md`);
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      if (!fs.existsSync(backup)) fs.writeFileSync(backup, previous, { flag: 'wx', mode: 0o600 });
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    this.resolve(name, true);
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, content, { flag: 'wx' });
      const current = fs.existsSync(target) ? hash(fs.readFileSync(target, 'utf8')) : null;
      if (current !== expectedSha256) throw new Error('Note changed during this update; read it again.');
      fs.renameSync(temporary, target);
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
    this.changes.add(name);
    return { path: name, changed: true, sha256: hash(content) };
  }
}
