import test from 'node:test';
import assert from 'node:assert/strict';
import { cancelLinkedMassivaProtocols } from './massivaEllevenClose.js';

const base = { infraAssignmentId: 555, infraProtocol: 1900, description: 'Infra aberta errada', closedBy: 'Fulano', closedAt: '2026-12-16T10:00:00' };

function deps(over = {}) {
  const calls = { finalize: [], cleanup: [], cancel: [] };
  return {
    calls,
    d: {
      getLinked: async () => [{ protocol: 1888, assignmentId: 777 }],
      finalize: async (x) => { calls.finalize.push(x); return { ok: true }; },
      cleanup: async (x) => { calls.cleanup.push(x); return { ok: true }; },
      registerCancel: async (x) => { calls.cancel.push(x); return { updated: 1 }; },
      ...over,
    },
  };
}

test('cancela a massiva aberta ligada à infra, limpa afetados e grava o histórico', async () => {
  const { calls, d } = deps();
  const out = await cancelLinkedMassivaProtocols(base, d);
  assert.deepEqual(out, { cancelled: [1888], failed: [] });
  assert.equal(calls.finalize[0].assignmentId, 777);
  assert.equal(calls.finalize[0].mode, 'cancelar');
  assert.match(calls.finalize[0].description, /Cancelado junto com a infra 1900: Infra aberta errada/);
  assert.deepEqual(calls.cleanup, [{ protocol: 1888 }]);
  assert.equal(calls.cancel[0].protocol, 1888);
  assert.equal(calls.cancel[0].closedBy, 'Fulano');
});

test('sem massiva ligada: nada a cancelar', async () => {
  const { calls, d } = deps({ getLinked: async () => [] });
  assert.equal(await cancelLinkedMassivaProtocols(base, d), null);
  assert.equal(calls.finalize.length, 0);
});

test('anti-laço: ignora massiva cujo assignment é o da própria infra', async () => {
  const { calls, d } = deps({ getLinked: async () => [{ protocol: 1900, assignmentId: 555 }] });
  assert.equal(await cancelLinkedMassivaProtocols(base, d), null);
  assert.equal(calls.finalize.length, 0);
});

test('falha em uma massiva não impede as outras e é reportada', async () => {
  const { calls, d } = deps({
    getLinked: async () => [{ protocol: 1, assignmentId: 11 }, { protocol: 2, assignmentId: 22 }],
    finalize: async (x) => (x.assignmentId === 11 ? { ok: false, reason: 'gateway fora' } : { ok: true }),
  });
  const out = await cancelLinkedMassivaProtocols(base, d);
  assert.deepEqual(out.cancelled, [2]);
  assert.deepEqual(out.failed, [{ protocol: 1, reason: 'gateway fora' }]);
  assert.equal(calls.cancel.length, 1);
});

test('erro ao buscar as massivas ligadas vira aviso, não exceção', async () => {
  const { d } = deps({ getLinked: async () => { throw new Error('mysql fora'); } });
  const out = await cancelLinkedMassivaProtocols(base, d);
  assert.deepEqual(out.cancelled, []);
  assert.equal(out.failed[0].reason, 'mysql fora');
});
