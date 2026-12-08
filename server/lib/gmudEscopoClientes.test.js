import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESCOPO_MAX_ROTAS,
  chaveEscopoClientes,
  createCacheCurto,
  createLimitador,
  validarEscopoClientes,
} from './gmudEscopoClientes.js';

test('escolher só o POP/Site sem marcar site inteiro não repassa site inteiro', () => {
  const r = validarEscopoClientes({ popSite: ' POP A ', escopoRotas: [], clientesSemSplitter: [] });
  assert.equal(r.ok, true);
  assert.equal(r.escopo.popSite, 'POP A');
  assert.equal(r.escopo.escopoSiteInteiro, false);
});

test('repassa escopoSiteInteiro só quando é exatamente true', () => {
  assert.equal(validarEscopoClientes({ popSite: 'A', escopoSiteInteiro: true }).escopo.escopoSiteInteiro, true);
  assert.equal(validarEscopoClientes({ popSite: 'A', escopoSiteInteiro: 'true' }).escopo.escopoSiteInteiro, false);
});

test('rejeita tipos errados e excesso de itens', () => {
  assert.equal(validarEscopoClientes({ popSite: 5 }).ok, false);
  assert.equal(validarEscopoClientes({ popSite: 'A', escopoRotas: 'x' }).ok, false);
  assert.equal(validarEscopoClientes({ popSite: 'A', clientesSemSplitter: {} }).ok, false);
  const muitas = Array.from({ length: ESCOPO_MAX_ROTAS + 1 }, (_, i) => ({ apCode: `AP${i}` }));
  assert.equal(validarEscopoClientes({ popSite: 'A', escopoRotas: muitas }).ok, false);
  assert.equal(validarEscopoClientes({ popSite: 'x'.repeat(201) }).ok, false);
});

test('rota sem ponto de acesso é inválida e a normalizada descarta campos soltos', () => {
  assert.equal(validarEscopoClientes({ popSite: 'A', escopoRotas: [{ slot: 1 }] }).ok, false);
  const r = validarEscopoClientes({
    popSite: 'A',
    escopoRotas: [{ apCode: 'AP1', slot: 2, ports: [1, '2', 'x'], splitters: [{ code: 'S1', extra: 1 }], lixo: 1 }],
    clientesSemSplitter: [{ contractId: '10', nome: 'Fulano', tipo: 'invalido' }, { contractId: 'abc' }, { contractId: 10 }],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.escopo.escopoRotas[0].ports, [1, 2]);
  assert.equal('lixo' in r.escopo.escopoRotas[0], false);
  assert.equal(r.escopo.clientesSemSplitter.length, 1);
  assert.equal(r.escopo.clientesSemSplitter[0].tipo, 'ponto_a_ponto');
});

test('a chave do cache muda com o site inteiro e é a mesma para o mesmo escopo', () => {
  const a = validarEscopoClientes({ popSite: 'A', escopoSiteInteiro: true }).escopo;
  const b = validarEscopoClientes({ popSite: 'A', escopoSiteInteiro: false }).escopo;
  assert.notEqual(chaveEscopoClientes(a), chaveEscopoClientes(b));
  assert.equal(chaveEscopoClientes(a), chaveEscopoClientes(validarEscopoClientes({ popSite: 'A', escopoSiteInteiro: true }).escopo));
});

test('cache expira e descarta a entrada mais antiga acima do teto', () => {
  let t = 0;
  const c = createCacheCurto({ ttlMs: 100, maxEntradas: 2, agora: () => t });
  c.set('a', 1);
  c.set('b', 2);
  c.set('c', 3);
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('b'), 2);
  t = 100;
  assert.equal(c.get('b'), undefined);
});

test('limitador barra acima do máximo na janela e libera depois', () => {
  let t = 0;
  const l = createLimitador({ max: 2, janelaMs: 1000, agora: () => t });
  assert.equal(l.tentar('u'), true);
  assert.equal(l.tentar('u'), true);
  assert.equal(l.tentar('u'), false);
  assert.equal(l.tentar('outro'), true);
  t = 1000;
  assert.equal(l.tentar('u'), true);
});
