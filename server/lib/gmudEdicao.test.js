import test from 'node:test';
import assert from 'node:assert/strict';
import { camposAlterados, motivoSemEdicao } from './gmudEdicao.js';

const gravada = {
  titulo: 'Troca de OLT',
  descricao: 'Trocar a placa',
  popSite: 'NHOPN',
  dataInicio: '2026-12-10',
  horaInicio: '22:00:00',
  dataFim: '2026-12-11',
  horaFim: '01:00:00',
  valorInvestido: 1234.5,
  ambienteAfetado: ['Rede de acesso/OLTs'],
  recursosAdministrativos: { 'T&TI/COR': 'executor' },
  categoriaData: { escopoSiteInteiro: false },
};

test('nada mudou: lista vazia (hora com ou sem segundos e valor em outro formato não contam)', () => {
  const igual = { ...gravada, horaInicio: '22:00', horaFim: '01:00', valorInvestido: '1.234,50' };
  assert.deepEqual(camposAlterados(gravada, igual), []);
});

test('lista só o que mudou, com o rótulo mostrado ao usuário', () => {
  const nova = {
    ...gravada,
    titulo: 'Troca de OLT (revisada)',
    horaInicio: '23:00',
    valorInvestido: '2.000,00',
    categoriaData: { escopoSiteInteiro: true },
  };
  assert.deepEqual(camposAlterados(gravada, nova), [
    'Título',
    'Hora de início',
    'Abrangência e dados da categoria',
    'Valor investido',
  ]);
});

test('valor investido apagado conta como mudança', () => {
  assert.deepEqual(camposAlterados(gravada, { ...gravada, valorInvestido: '' }), ['Valor investido']);
});

test('só edita enquanto o Comitê não decidiu e o protocolo está aberto', () => {
  assert.equal(motivoSemEdicao({ statusComite: 'pendente', ellevenEncerradoEm: null }), null);
  assert.match(motivoSemEdicao({ statusComite: 'aprovada' }), /Comitê já decidiu/);
  assert.match(motivoSemEdicao({ statusComite: 'negada' }), /Comitê já decidiu/);
  assert.match(motivoSemEdicao({ statusComite: 'pendente', ellevenEncerradoEm: '2026-12-01' }), /encerrada/);
  assert.match(motivoSemEdicao(null), /não encontrada/);
});
