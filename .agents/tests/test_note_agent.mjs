import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Vault, hash } from '../skills/mine2ndmind-notes/scripts/vault.mjs';
import { selectedModel, packageDir, toolsFor, consult } from '../skills/mine2ndmind-notes/scripts/note-agent.mjs';

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'note-bridge-'));
  const root = path.join(base, 'vault');
  fs.mkdirSync(path.join(root, 'Projects', 'Lantern'), { recursive: true });
  fs.mkdirSync(path.join(root, 'Atlas'));
  fs.writeFileSync(path.join(root, 'Home.md'), '# Home\n');
  fs.writeFileSync(path.join(root, 'Atlas', 'Note Agent Role.md'), 'Keep sources and uncertainty.');
  fs.writeFileSync(path.join(root, 'Projects', 'Lantern', 'Original.md'), 'An unresolved possibility.\n');
  fs.copyFileSync(fileURLToPath(new URL('../../build_indexes.py', import.meta.url)), path.join(root, 'build_indexes.py'));
  const oldHome = process.env.MINE2NDMIND_AGENT_HOME;
  process.env.MINE2NDMIND_AGENT_HOME = path.join(base, 'state');
  t.after(() => {
    if (oldHome === undefined) delete process.env.MINE2NDMIND_AGENT_HOME;
    else process.env.MINE2NDMIND_AGENT_HOME = oldHome;
    fs.rmSync(base, { recursive: true, force: true });
  });
  return { base, root, vault: new Vault(root, path.join(base, 'backups')) };
}

test('existing edits require current content; backups preserve the previous note', t => {
  const { base, vault } = fixture(t);
  const source = 'Projects/Lantern/Original.md';
  const read = vault.read(source);
  assert.throws(() => vault.write(source, 'replacement', null), /changed or was not read/);
  fs.writeFileSync(vault.resolve(source), 'User edited this.\n');
  assert.throws(() => vault.write(source, 'replacement', read.sha256), /changed or was not read/);
  const current = vault.read(source);
  vault.write(source, 'User edited this.\n\nA related note.\n', current.sha256);
  assert.equal(fs.readFileSync(path.join(base, 'backups', hash(source), `${current.sha256}.md`), 'utf8'), 'User edited this.\n');
  assert.equal(fs.readFileSync(vault.resolve('Home.md'), 'utf8'), '# Home\n');
});

test('new notes cannot overwrite existing files and identical writes do nothing', t => {
  const { vault } = fixture(t);
  const target = 'Projects/Lantern/Decision.md';
  assert.equal(vault.write(target, 'Decision', null).changed, true);
  assert.throws(() => vault.write(target, 'Accidental replacement', null));
  assert.equal(vault.write(target, 'Decision', hash('Decision')).changed, false);
});

test('tools exclude traversal, hidden files, host records, and linked paths', t => {
  const { base, root, vault } = fixture(t);
  for (const target of ['../outside.md', '/tmp/outside.md', 'C:\\outside.md', '.private/key.md', 'Projects/../outside.md']) {
    assert.throws(() => vault.resolve(target));
  }
  for (const target of ['Atlas/agent log.md', 'Atlas/NOTE AGENT ROLE.md', 'Projects/_index.md', 'AGENTS.md']) {
    assert.throws(() => vault.write(target, 'overwrite', null), /host/);
  }
  const external = path.join(base, 'external');
  fs.mkdirSync(external);
  fs.writeFileSync(path.join(external, 'outside.md'), 'Outside material');
  fs.symlinkSync(external, path.join(root, 'Projects', 'Linked'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => vault.read('Projects/Linked/outside.md'), /Linked filesystem/);
  assert.ok(!vault.list().some(p => p.includes('Linked')));
});

test('search returns source lines and does not index private directories', t => {
  const { root, vault } = fixture(t);
  fs.mkdirSync(path.join(root, '.private'));
  fs.writeFileSync(path.join(root, '.private', 'secret.md'), 'unresolved');
  const hits = vault.search('unresolved');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].matches[0].line, 1);
});

test('model selection requires its exact configured provider and ID', () => {
  const model = { provider: 'openrouter', id: 'vendor/exact' };
  const registry = { find: (p, id) => p === model.provider && id === model.id ? model : undefined };
  assert.throws(() => selectedModel(registry, { provider: 'openrouter' }), /Choose an exact/);
  assert.throws(() => selectedModel(registry, { provider: 'openrouter', model: 'exact' }), /no fallback/);
  assert.throws(() => selectedModel(registry, { provider: 'other', model: model.id }), /no fallback/);
  assert.equal(selectedModel(registry, { provider: model.provider, model: model.id }), model);
});

test('missing credentials prevents session creation', async t => {
  const { root } = fixture(t);
  let created = false;
  const sdk = { createAgentSession: () => { created = true; } };
  const registry = { find: () => ({ provider: 'openrouter', id: 'vendor/exact' }), hasConfiguredAuth: () => false };
  await assert.rejects(consult(sdk, registry, {}, { vault: root, provider: 'openrouter', model: 'vendor/exact' }, 'A supplied note.', {}), /Sign in/);
  assert.equal(created, false);
});

test('installed Pi SDK accepts the exact model and note tools without an inference call', async t => {
  const { root, vault } = fixture(t);
  const dir = packageDir();
  const sdk = await import(pathToFileURL(path.join(dir, 'dist', 'index.js')));
  const require = createRequire(path.join(dir, 'package.json'));
  const { Type } = await import(pathToFileURL(require.resolve('typebox')));
  const auth = sdk.AuthStorage.inMemory();
  const registry = sdk.ModelRegistry.inMemory(auth);
  const model = registry.getAll().find(m => m.provider === 'openrouter');
  assert.ok(model);
  const settingsManager = sdk.SettingsManager.inMemory({ retry: { enabled: false }, compaction: { enabled: false } });
  const resourceLoader = new sdk.DefaultResourceLoader({ cwd: root, agentDir: path.join(root, '.unused'), settingsManager,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true, systemPrompt: 'Keeper test.' });
  await resourceLoader.reload();
  const customTools = toolsFor(vault, Type);
  const { session } = await sdk.createAgentSession({ cwd: root, model, modelRegistry: registry, authStorage: auth,
    settingsManager, resourceLoader, sessionManager: sdk.SessionManager.inMemory(root), tools: customTools.map(t => t.name), customTools });
  try {
    assert.equal(session.model.id, model.id);
    assert.deepEqual(session.getActiveToolNames().sort(), ['vault_list', 'vault_read', 'vault_search', 'vault_write']);
    const readTool = customTools.find(t => t.name === 'vault_read');
    const read = JSON.parse((await readTool.execute('test', { path: 'Home.md' })).content[0].text);
    assert.equal(read.sha256, hash('# Home\n'));
  } finally {
    session.dispose();
  }
});

test('a simulated model handoff writes the note, refreshes its index, and records actual operations', async t => {
  const { root, base } = fixture(t);
  const dir = packageDir();
  const real = await import(pathToFileURL(path.join(dir, 'dist', 'index.js')));
  const require = createRequire(path.join(dir, 'package.json'));
  const { Type } = await import(pathToFileURL(require.resolve('typebox')));
  const model = { provider: 'openrouter', id: 'fixture/model' };
  const registry = { find: () => model, hasConfiguredAuth: () => true };
  const sdk = { ...real, createAgentSession: async options => ({ session: {
    model: options.model, messages: [], subscribe: () => {}, dispose: () => {},
    async prompt(packet) {
      assert.match(packet, /Supplied project findings/);
      const writer = options.customTools.find(tool => tool.name === 'vault_write');
      await writer.execute('fixture-write', { path: 'Projects/Lantern/Distilled.md', content: '# A sourced idea\n', expected_sha256: null });
      this.messages.push({ role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: 'Created [[Projects/Lantern/Distilled]].' }] });
    },
  } }) };
  const answer = await consult(sdk, registry, {}, { provider: model.provider, model: model.id, vault: root }, 'Supplied project findings', Type);
  assert.match(answer, /Distilled/);
  assert.match(fs.readFileSync(path.join(root, 'Projects', '_index.md'), 'utf8'), /Distilled.md/);
  assert.match(fs.readFileSync(path.join(root, 'Atlas', 'Agent Log.md'), 'utf8'), /Outcome: completed/);
  assert.equal(fs.readFileSync(path.join(root, 'Projects', 'Lantern', 'Original.md'), 'utf8'), 'An unresolved possibility.\n');
  assert.ok(!fs.readdirSync(path.join(base, 'state')).some(name => name.endsWith('.lock')));
});

test('partial edits remain visible after a simulated provider failure, and the lock releases', async t => {
  const { root, base } = fixture(t);
  const dir = packageDir();
  const real = await import(pathToFileURL(path.join(dir, 'dist', 'index.js')));
  const require = createRequire(path.join(dir, 'package.json'));
  const { Type } = await import(pathToFileURL(require.resolve('typebox')));
  const model = { provider: 'openrouter', id: 'fixture/model' };
  const registry = { find: () => model, hasConfiguredAuth: () => true };
  const sdk = { ...real, createAgentSession: async options => ({ session: {
    model: options.model, messages: [], subscribe: () => {}, dispose: () => {},
    async prompt() {
      await options.customTools.find(tool => tool.name === 'vault_write').execute('fixture-write', { path: 'Projects/Lantern/Partial.md', content: '# Pending review\n', expected_sha256: null });
      throw new Error('Simulated provider failure');
    },
  } }) };
  await assert.rejects(consult(sdk, registry, {}, { provider: model.provider, model: model.id, vault: root }, 'A supplied handoff', Type), /Simulated provider failure/);
  assert.match(fs.readFileSync(path.join(root, 'Atlas', 'Agent Log.md'), 'utf8'), /Outcome: incomplete/);
  assert.ok(fs.existsSync(path.join(root, 'Projects', 'Lantern', 'Partial.md')));
  assert.ok(!fs.readdirSync(path.join(base, 'state')).some(name => name.endsWith('.lock')));
});
