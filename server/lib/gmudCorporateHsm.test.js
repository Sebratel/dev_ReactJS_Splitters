import test from 'node:test';
import assert from 'node:assert/strict';
import { origemClientesHsm, recebeHsmCorporativo } from './gmudCorporateHsm.js';

test('recebeHsmCorporativo: só GMUD de rede ainda aberta', () => {
  assert.equal(recebeHsmCorporativo({ categoria: 'rede_externa' }), true);
  assert.equal(recebeHsmCorporativo({ categoria: null }), true, 'GMUD antiga, sem categoria');
  assert.equal(recebeHsmCorporativo({ categoria: '  ' }), true);
  assert.equal(recebeHsmCorporativo({ categoria: 'sistemas_internos', popSite: 'NHOPN' }), false);
  assert.equal(recebeHsmCorporativo({ categoria: 'sistemas_externos', popSite: 'NHOPN' }), false);
  assert.equal(recebeHsmCorporativo({ categoria: 'rede_externa', ellevenEncerradoEm: '2026-12-15 10:00:00' }), false, 'cancelada');
  assert.equal(recebeHsmCorporativo(null), false);
});

test('origemClientesHsm: rotas escolhidas mandam', () => {
  const escopoRotas = [{ apCode: 'AP1' }];
  assert.equal(origemClientesHsm({ escopoRotas, escopoSiteInteiro: false }), 'rotas');
  assert.equal(origemClientesHsm({ escopoRotas, escopoSiteInteiro: true }), 'rotas');
});

test('origemClientesHsm: sem rotas, site inteiro só quando marcado ou GMUD antiga', () => {
  assert.equal(origemClientesHsm({ escopoRotas: [], escopoSiteInteiro: true }), 'site');
  assert.equal(origemClientesHsm({ escopoRotas: [] }), 'site', 'GMUD antiga, sem o campo');
  assert.equal(origemClientesHsm({ escopoRotas: [], escopoSiteInteiro: false }), 'nenhum');
  assert.equal(origemClientesHsm(), 'site');
});
