import test from 'node:test';
import assert from 'node:assert/strict';
import { createGmudClientsSource } from './gmudClientsSource.js';

const row = (contrato, pppoe, extra = {}) => ({ contrato, pppoe, corporativo: false, 'PONTO DE ACESSO CODE': 'AP1', ...extra });

function source(rows, { throws = false, match } = {}) {
  const queries = [];
  const pool = { query: async (sql, params) => { queries.push(params); if (throws) throw new Error('pg fora'); return { rows }; } };
  const s = createGmudClientsSource({
    pool,
    baseQuery: 'SELECT 1',
    normalizeEscopoRotas: (cd) => (Array.isArray(cd?.escopoRotas) ? cd.escopoRotas : cd?.escopoRede ? [cd.escopoRede] : []).map((r) => ({ apCode: 'AP1', ...r })),
    rowMatchesEscopoRotas: match ?? (() => true),
    normalizeClientesSemSplitter: (cd) => (Array.isArray(cd?.clientesSemSplitter) ? cd.clientesSemSplitter : []),
  });
  return { s, queries };
}

test('site inteiro: todos os clientes com PPPoE e contrato, sem repetir contrato', async () => {
  const { s, queries } = source([row('10', 'ana'), row('10', 'ana'), row('11', 'beto', { corporativo: true }), row('x', 'sem-contrato'), row('12', '')]);
  const out = await s.listClients({ popSite: 'SLESC', categoriaData: null });
  assert.equal(out.ok, true);
  assert.deepEqual(out.clients, [
    { contractId: 10, pppoe: 'ana', corporate: false, nome: '', pontoAcesso: '' },
    { contractId: 11, pppoe: 'beto', corporate: true, nome: '', pontoAcesso: '' },
  ]);
  assert.deepEqual(queries[0], ['SLESC']);
});

test('com afunilamento só ficam as linhas que batem com o escopo', async () => {
  const { s } = source([row('10', 'ana', { slot: 1 }), row('11', 'beto', { slot: 2 })], { match: (r) => r.slot === 2 });
  const out = await s.listClients({ popSite: 'SLESC', categoriaData: { escopoRede: { apCode: 'AP1', slot: 2 } } });
  assert.deepEqual(out.clients.map((c) => c.contractId), [11]);
});

test('várias rotas: entra quem bate com qualquer uma', async () => {
  const { s } = source([row('10', 'ana', { slot: 1 }), row('11', 'beto', { slot: 2 }), row('12', 'caio', { slot: 3 })], {
    match: (r, rotas) => rotas.some((x) => x.slot === r.slot),
  });
  const out = await s.listClients({ popSite: 'SLESC', categoriaData: { escopoRotas: [{ slot: 1 }, { slot: 3 }] } });
  assert.deepEqual(out.clients.map((c) => c.contractId), [10, 12]);
});

test('sem POP/Site não há como localizar os clientes', async () => {
  const { s } = source([]);
  const out = await s.listClients({ popSite: '  ' });
  assert.equal(out.ok, false);
});

test('falha do banco vira erro, sem lançar', async () => {
  const { s } = source([], { throws: true });
  const out = await s.listClients({ popSite: 'SLESC' });
  assert.equal(out.ok, false);
  assert.match(out.reason, /pg fora/);
});

test('clientes escolhidos à mão (sem splitter) entram pelo contrato, com ou sem PPPoE, sem repetir', async () => {
  const { s } = source([row('10', 'ana'), row('11', 'beto')]);
  const out = await s.listClients({
    popSite: 'SLESC',
    categoriaData: {
      clientesSemSplitter: [
        { contractId: 10, pppoe: 'ana-repetida' }, // já veio do splitter: não duplica
        { contractId: 77, pppoe: 'p2p-1' },
        { contractId: 88, pppoe: '' }, // fibra apagada: só contrato
      ],
    },
  });
  assert.equal(out.ok, true);
  assert.deepEqual(out.clients, [
    { contractId: 10, pppoe: 'ana', corporate: false, nome: '', pontoAcesso: '' },
    { contractId: 11, pppoe: 'beto', corporate: false, nome: '', pontoAcesso: '' },
    { contractId: 77, pppoe: 'p2p-1', corporate: true, nome: '', pontoAcesso: '' },
    { contractId: 88, pppoe: '', corporate: true, nome: '', pontoAcesso: '' },
  ]);
});

test('formulário novo sem "site inteiro" e sem rota: o site não entra, só os clientes escolhidos à mão', async () => {
  const { s, queries } = source([row('10', 'ana'), row('11', 'beto')]);
  const so = await s.listClients({ popSite: 'SLESC', categoriaData: { escopoSiteInteiro: false } });
  assert.deepEqual(so, { ok: true, clients: [] });
  assert.equal(queries.length, 0, 'não consulta a base de conexões quando nada foi escolhido na rede');

  const manual = await s.listClients({
    popSite: 'SLESC',
    categoriaData: { escopoSiteInteiro: false, clientesSemSplitter: [{ contractId: 77, pppoe: 'p2p-1', nome: 'Empresa X' }] },
  });
  assert.deepEqual(manual.clients, [{ contractId: 77, pppoe: 'p2p-1', corporate: true, nome: 'Empresa X', pontoAcesso: '' }]);
});

test('"site inteiro" marcado traz o site todo; GMUD antiga (sem o campo) também', async () => {
  const { s } = source([row('10', 'ana'), row('11', 'beto')]);
  const marcado = await s.listClients({ popSite: 'SLESC', categoriaData: { escopoSiteInteiro: true } });
  assert.deepEqual(marcado.clients.map((c) => c.contractId), [10, 11]);
  const antiga = await s.listClients({ popSite: 'SLESC', categoriaData: { tipoIndisponibilidade: 'Total' } });
  assert.deepEqual(antiga.clients.map((c) => c.contractId), [10, 11]);
});

test('com rota escolhida a rota vale, mesmo com escopoSiteInteiro false', async () => {
  const { s } = source([row('10', 'ana', { slot: 1 }), row('11', 'beto', { slot: 2 })], { match: (r) => r.slot === 2 });
  const out = await s.listClients({ popSite: 'SLESC', categoriaData: { escopoSiteInteiro: false, escopoRede: { apCode: 'AP1', slot: 2 } } });
  assert.deepEqual(out.clients.map((c) => c.contractId), [11]);
});
