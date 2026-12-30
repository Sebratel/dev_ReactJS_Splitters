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

test('Dado um operador com relato, Quando o conflito é só com massiva, Então libera', () => {
  const ok = { isAdmin: false, override: true, justification: 'Áreas diferentes na mesma CTO' };
  assert.equal(canOverrideSplitterConflict(ok), true);
  assert.equal(canOverrideSplitterConflict({ ...ok, override: false }), false);
  assert.equal(canOverrideSplitterConflict({ ...ok, justification: 'curto' }), false);
});

test('Dado um conflito com GMUD, Quando o operador não é admin, Então não libera', () => {
  const gmud = { override: true, justification: 'Áreas diferentes na mesma CTO', hasGmudConflict: true };
  assert.equal(canOverrideSplitterConflict({ ...gmud, isAdmin: false }), false);
  assert.equal(canOverrideSplitterConflict({ ...gmud, isAdmin: true }), true);
});

test('mensagem lista protocolos em conflito e splitters reservados', () => {
  const msg = buildSplitterConflictMessage(
    [{ protocol: 10, title: 'Massiva A' }],
    [{ splitterCode: 'S1' }],
  );
  assert.match(msg, /10 \(Massiva A\)/);
  assert.match(msg, /S1/);
});

import { gmudsOnSitePrefixes, sitePrefixesFromSplitterLabels, buildSplitterConflictMessage as buildMsg } from './massivaSplitterGuard.js';

test('prefixo do site vem do rótulo do splitter', () => {
  assert.deepEqual(
    sitePrefixesFromSplitterLabels(['SLE-C-1307-3-7-14/7', 'NHO-C-1950-6-1-7/5', 'sle-x', 'sem-padrao?', '123-x', '']).sort(),
    ['NHO', 'SEM', 'SLE'],
  );
});

test('GMUD só conflita quando o POP/Site começa com o prefixo do splitter', () => {
  const gmuds = [
    { voalle_protocol: 1, titulo: 'a', pop_site: 'SLECE', tipo: 'Emergencial' },
    { voalle_protocol: 2, titulo: 'b', pop_site: 'CANIG', tipo: 'Pré-aprovada' },
  ];
  const out = gmudsOnSitePrefixes(gmuds, ['SLE']);
  assert.equal(out.length, 1);
  assert.equal(out[0].protocol, 1);
  assert.deepEqual(gmudsOnSitePrefixes(gmuds, []), []);
  assert.match(buildMsg([], [], out), /GMUD em execução.*1 \(SLECE, Emergencial\)/);
});
