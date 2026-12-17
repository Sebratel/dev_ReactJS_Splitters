import test from 'node:test';
import assert from 'node:assert/strict';
import { popSiteDaCategoria } from './gmudPopSite.js';

test('Rede Externa mantém o POP/Site', () => {
  assert.equal(popSiteDaCategoria('rede_externa', 'CANIG'), 'CANIG');
});

test('Sistemas Internos e Externos descartam o POP/Site que sobrou no formulário', () => {
  assert.equal(popSiteDaCategoria('sistemas_internos', 'CANIG'), '');
  assert.equal(popSiteDaCategoria('sistemas_externos', 'CANIG'), '');
  assert.equal(popSiteDaCategoria(undefined, 'CANIG'), '');
});

test('sem valor devolve vazio', () => {
  assert.equal(popSiteDaCategoria('rede_externa', undefined), '');
});
