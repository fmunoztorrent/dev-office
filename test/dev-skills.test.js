// The skills for working on this repository (.agents/skills): each one is complete, AGENTS.md says when to read it, and
// none of them reaches the office's users.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
// (an agent's tool may leave others there; the ones of the project are the ones AGENTS.md names)
const named = [...read('AGENTS.md').matchAll(/\]\(\.agents\/skills\/([\w-]+)\/SKILL\.md\)/g)].map((m) => m[1]);

test('cada skill del proyecto dice cuándo se usa y sus enlaces existen', () => {
  assert.ok(named.length >= 3);
  for (const id of named) {
    const file = `.agents/skills/${id}/SKILL.md`, text = read(file), [, head] = text.split('---\n');
    assert.match(head, new RegExp(`^name: ${id}$`, 'm'), file);
    const about = /^description: (.+)$/m.exec(head)?.[1] || '';
    assert.match(about, /SIEMPRE/, `${file}: di cuándo`);
    assert.ok(about.length <= 1024, `${file}: descripción de ${about.length} caracteres`);
    for (const [, link] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (!/^https?:/.test(link)) assert.ok(fs.existsSync(path.join(ROOT, path.dirname(file), decodeURI(link))), `${file} → ${link}`);
    }
  }
});

test('los skills del proyecto no se instalan a nadie ni van en el paquete', () => {
  const { files } = JSON.parse(read('package.json'));
  assert.ok(!files.some((f) => f.startsWith('.agents')));
  for (const id of named) assert.ok(!fs.existsSync(path.join(ROOT, 'skills', id)), `skills/${id} llegaría a los usuarios`);
});
