import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSplitterConflictMessage,
  canOverrideSplitterConflict,
  groupSplitterConflicts,
  normalizeSplitterCodes,
} from './massivaSplitterGuard.js';

test('normalizeSplitterCodes remove vazios e repetidos', () => {
  assert.deepEqual(normalizeSplitterCodes([' A1 ', 'A1', '', null, 'B2']), ['A1', 'B2']);
  assert.deepEqual(normalizeSplitterCodes('x'), []);
});

test('groupSplitterConflicts agrupa por protocolo e junta os splitters', () => {
  const out = groupSplitterConflicts([
    { protocol: 20, title: 'Massiva B', opened_at: '2026-12-01T10:00:00Z', splitter_code: 'S2' },
    { protocol: 10, title: 'Massiva A', opened_at: '2026-12-01T09:00:00Z', splitter_code: 'S1' },
    { protocol: 10, title: 'Massiva A', opened_at: '2026-12-01T09:00:00Z', splitter_code: 'S3' },
    { protocol: 10, title: 'Massiva A', opened_at: '2026-12-01T09:00:00Z', splitter_code: 'S3' },
    { protocol: 'x', splitter_code: 'S9' },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].protocol, 10);
  assert.deepEqual(out[0].splitterCodes, ['S1', 'S3']);
});

test('override exige admin, flag e justificativa suficiente', () => {
  const ok = { isAdmin: true, override: true, justification: 'Áreas diferentes na mesma CTO' };
  assert.equal(canOverrideSplitterConflict(ok), true);
  assert.equal(canOverrideSplitterConflict({ ...ok, isAdmin: false }), false);
  assert.equal(canOverrideSplitterConflict({ ...ok, override: false }), false);
  assert.equal(canOverrideSplitterConflict({ ...ok, justification: 'curto' }), false);
});

test('mensagem lista protocolos em conflito e splitters reservados', () => {
  const msg = buildSplitterConflictMessage(
    [{ protocol: 10, title: 'Massiva A' }],
    [{ splitterCode: 'S1' }],
  );
  assert.match(msg, /10 \(Massiva A\)/);
  assert.match(msg, /S1/);
});
