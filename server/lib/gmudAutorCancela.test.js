import test from 'node:test';
import assert from 'node:assert/strict';
import { ehAutorDaGmud, ehSomenteCancelamento } from './gmudAutorCancela.js';

test('autor: quem abriu ou o solicitante, sem diferenciar maiúsculas', () => {
  const req = { createdByEmail: 'Ana@sebratel.com.br', solicitanteEmail: 'beto@sebratel.com.br' };
  assert.equal(ehAutorDaGmud(req, 'ana@sebratel.com.br'), true);
  assert.equal(ehAutorDaGmud(req, ' BETO@sebratel.com.br '), true);
  assert.equal(ehAutorDaGmud(req, 'outro@sebratel.com.br'), false);
});

test('autor: sem e-mail ou sem GMUD nunca vale', () => {
  assert.equal(ehAutorDaGmud(null, 'ana@sebratel.com.br'), false);
  assert.equal(ehAutorDaGmud({ createdByEmail: '', solicitanteEmail: null }, ''), false);
  assert.equal(ehAutorDaGmud({ createdByEmail: null, solicitanteEmail: null }, 'ana@sebratel.com.br'), false);
});

test('só cancelamento: aceita encerrar como cancelada e nada mais', () => {
  assert.equal(ehSomenteCancelamento({ voalleProtocol: 1, ellevenEncerrado: { status: 'cancelada' } }), true);
  assert.equal(ehSomenteCancelamento({ ellevenEncerrado: { status: 'concluida' } }), false);
  assert.equal(ehSomenteCancelamento({ ellevenEncerrado: { status: 'cancelada' }, statusComite: 'aprovada' }), false);
  assert.equal(ehSomenteCancelamento({ ellevenEncerrado: { status: 'cancelada' }, statusExec: 'concluida' }), false);
  assert.equal(ehSomenteCancelamento({ ellevenEncerrado: { status: 'cancelada' }, rnc: 'RNC-1' }), false);
  assert.equal(ehSomenteCancelamento({ statusComite: 'aprovada' }), false);
  assert.equal(ehSomenteCancelamento(undefined), false);
});

test('autor só cancela com o protocolo aberto e a execução não iniciada', async () => {
  const { motivoAutorNaoPodeCancelar } = await import('./gmudAutorCancela.js');
  assert.equal(motivoAutorNaoPodeCancelar({ statusExec: 'pendente' }), null);
  assert.equal(motivoAutorNaoPodeCancelar({ statusExec: null }), null);
  assert.match(motivoAutorNaoPodeCancelar(null), /não encontrada/);
  assert.match(motivoAutorNaoPodeCancelar({ ellevenEncerradoEm: '2026-12-01' }), /encerrada/);
  assert.match(motivoAutorNaoPodeCancelar({ statusExec: 'em_execucao' }), /Comitê/);
  assert.match(motivoAutorNaoPodeCancelar({ statusExec: 'concluida' }), /Comitê/);
});
