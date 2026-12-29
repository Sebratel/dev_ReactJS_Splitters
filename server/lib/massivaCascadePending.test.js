import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelLinkedInfraProtocol,
  cancelLinkedMassivaProtocols,
  retryPendingCascades,
  PENDING_KIND_INFRA,
  PENDING_KIND_MASSIVA,
} from './massivaEllevenClose.js';
import { createConferenciaService } from './massivaConferenciaElleven.js';

test('infra que não cancelou fica registrada para nova tentativa (massiva -> infra)', async () => {
  const pend = [];
  const out = await cancelLinkedInfraProtocol(
    { protocol: 10, description: 'erro de abertura' },
    {
      getLink: async () => ({ infraProtocol: 20, infraAssignmentId: 200 }),
      getOpenMassivas: async () => [],
      finalize: async () => ({ ok: false, reason: 'gateway fora' }),
      recordPending: async (e) => pend.push(e),
    },
  );
  assert.equal(out.ok, false);
  assert.equal(pend.length, 1);
  assert.equal(pend[0].kind, PENDING_KIND_INFRA);
  assert.equal(pend[0].targetAssignmentId, 200);
  assert.equal(pend[0].originProtocol, 10);
});

test('massiva que não cancelou fica registrada (infra -> massiva), e falha ao registrar não derruba', async () => {
  const pend = [];
  const out = await cancelLinkedMassivaProtocols(
    { infraAssignmentId: 5, infraProtocol: 50, description: 'x'.repeat(5), closedBy: 'a', closedAt: 'b' },
    {
      getLinked: async () => [{ protocol: 11, assignmentId: 111 }, { protocol: 12, assignmentId: 112 }],
      finalize: async ({ assignmentId }) => (assignmentId === 111 ? { ok: false, reason: 'recusou' } : { ok: true }),
      registerCancel: async () => ({}),
      recordPending: async (e) => { pend.push(e); throw new Error('banco caiu'); },
    },
  );
  assert.deepEqual(out.cancelled, [12]);
  assert.equal(out.failed.length, 1);
  assert.equal(pend[0].kind, PENDING_KIND_MASSIVA);
  assert.equal(pend[0].targetProtocol, 11);
});

test('retryPendingCascades resolve o que funciona e conta tentativa do que falha', async () => {
  const resolved = [];
  const failed = [];
  const cancelled = [];
  const out = await retryPendingCascades(
    { closedBy: 'op', closedAt: 't' },
    {
      listPending: async () => [
        { id: 1, kind: PENDING_KIND_MASSIVA, targetProtocol: 11, targetAssignmentId: 111, description: 'd' },
        { id: 2, kind: PENDING_KIND_INFRA, targetProtocol: 21, targetAssignmentId: 211, description: 'd' },
        { id: 3, kind: PENDING_KIND_INFRA, targetProtocol: 31, targetAssignmentId: 311, description: 'd' },
      ],
      getOpenMassivas: async () => [],
      finalize: async ({ assignmentId }) => (assignmentId === 311 ? { ok: false, reason: 'ainda fora' } : { ok: true }),
      cleanup: async () => {},
      registerCancel: async (x) => cancelled.push(x.protocol),
      resolve: async ({ id }) => resolved.push(id),
      fail: async (x) => failed.push(x),
    },
  );
  assert.deepEqual(out, { tried: 3, resolved: 2, failed: 1, discarded: 0 });
  assert.deepEqual(resolved, [1, 2]);
  assert.deepEqual(cancelled, [11]); // só massiva grava histórico local
  assert.equal(failed[0].id, 3);
  assert.match(failed[0].error, /ainda fora/);
});

const ENV = { GATEWAY_ORIGIN: 'https://gw.example', GATEWAY_BASIC_AUTH_USER: 'u', GATEWAY_BASIC_AUTH_PASSWORD: 'p' };
const NOW = new Date('2026-11-12T12:00:00-03:00');
const logger = { info() {}, warn() {}, error() {} };

test('conferência: grava o desfecho local e cascateia infra cancelada direto no Elleven', async () => {
  const items = [
    { protocolo: '100', id: 1100, criacao: '2026-11-12T08:00:00', finalizado: '2026-11-12T09:00:00', status: 'Cancelado', pontoDeAcesso: 'OLT' },
    { protocolo: '200', id: 1200, criacao: '2026-11-12T08:00:00', finalizado: '2026-11-12T09:30:00', status: 'Cancelado', pontoDeAcesso: 'INFRA' },
  ];
  const reconciled = [];
  const cascades = [];
  const store = {
    configured: true,
    async getLocalStatusByProtocols() { return new Map([[100, 'aberta']]); },
    async insertRecovered() { return { duplicate: true }; },
    async countRecovered() { return 0; },
    async reconcileFinalizada(x) { reconciled.push(x); return { updated: true }; },
    async getOpenMassivasLinkedToInfra(ids) { return ids.includes(1200) ? [{ protocol: 100, assignmentId: 1100, infraAssignmentId: 1200 }] : []; },
  };
  let retried = 0;
  const service = createConferenciaService({
    store, env: ENV, logger, nowFn: () => NOW, notify: async () => ({}),
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => items }),
    onInfraCancelled: async (x) => { cascades.push(x); return { cancelled: [100], failed: [] }; },
    onRetryPending: async () => { retried += 1; return { tried: 0, resolved: 0, failed: 0 }; },
  });
  const r = await service.runOnce();
  assert.equal(r.ok, true);
  assert.equal(reconciled.length, 1);
  assert.equal(reconciled[0].protocol, 100);
  assert.equal(reconciled[0].status, 'cancelada');
  assert.equal(cascades[0].infraAssignmentId, 1200);
  assert.equal(cascades[0].infraProtocol, 200);
  assert.equal(retried, 1);
  assert.equal(r.reconciliacao.atualizadas.length, 1);
});

test('conferência em simulação não grava nem cascateia', async () => {
  const items = [{ protocolo: '100', id: 1100, criacao: '2026-11-12T08:00:00', finalizado: '2026-11-12T09:00:00', status: 'Cancelado' }];
  let touched = false;
  const store = {
    configured: true,
    async getLocalStatusByProtocols() { return new Map([[100, 'aberta']]); },
    async insertRecovered() { return { duplicate: true }; },
    async reconcileFinalizada() { touched = true; return { updated: true }; },
    async getOpenMassivasLinkedToInfra() { touched = true; return []; },
  };
  const service = createConferenciaService({
    store, env: { ...ENV, MASSIVA_CONFERENCIA_DRY_RUN: 'true' }, logger, nowFn: () => NOW, notify: async () => ({}),
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => items }),
    onInfraCancelled: async () => { touched = true; },
    onRetryPending: async () => { touched = true; },
  });
  await service.runOnce();
  assert.equal(touched, false);
});

test('retryPendingCascades baixa sem tocar no Elleven: infra de modo encerrar e infra que ainda atende massiva aberta', async () => {
  const resolved = [];
  const sent = [];
  const out = await retryPendingCascades(
    {},
    {
      listPending: async () => [
        { id: 1, kind: PENDING_KIND_INFRA, mode: 'encerrar', targetAssignmentId: 100, description: 'd' },
        { id: 2, kind: PENDING_KIND_INFRA, mode: 'cancelar', targetAssignmentId: 200, description: 'd' },
        { id: 3, kind: PENDING_KIND_INFRA, mode: 'cancelar', originProtocol: 30, targetAssignmentId: 300, description: 'd' },
        { id: 4, kind: PENDING_KIND_MASSIVA, mode: 'encerrar', targetProtocol: 40, targetAssignmentId: 400, description: 'd' },
      ],
      getOpenMassivas: async (id) => (id === 200 ? [{ protocol: 77 }] : [{ protocol: 30 }]), // 30 = a própria origem, que não conta
      finalize: async ({ assignmentId }) => { sent.push(assignmentId); return { ok: true }; },
      registerCancel: async () => {},
      resolve: async ({ id }) => resolved.push(id),
      fail: async () => { throw new Error('não devia falhar'); },
    },
  );
  assert.deepEqual(out, { tried: 4, resolved: 2, failed: 0, discarded: 2 });
  assert.deepEqual(sent, [300, 400]);
  assert.deepEqual(resolved, [1, 2, 3, 4]);
});

test('encerrar a infra encerra as massivas ligadas, com texto e modo corretos', async () => {
  const sent = [];
  const regs = [];
  const out = await cancelLinkedMassivaProtocols(
    { infraAssignmentId: 5, infraProtocol: 50, description: 'fim', closedBy: 'a', closedAt: 'b', mode: 'encerrar' },
    {
      getLinked: async () => [{ protocol: 11, assignmentId: 111 }],
      finalize: async (x) => { sent.push(x); return { ok: true }; },
      registerCancel: async (x) => regs.push(x),
    },
  );
  assert.deepEqual(out.cancelled, [11]);
  assert.equal(sent[0].mode, 'encerrar');
  assert.match(sent[0].description, /^Encerrado junto com a infra 50/);
  assert.equal(regs[0].mode, 'encerrar');
});
