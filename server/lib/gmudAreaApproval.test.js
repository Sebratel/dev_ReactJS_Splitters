import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AREA_STATUS,
  buildGmudHubUrl,
  buildGmudUrl,
  computeAreasStatus,
  deriveApprovalAreas,
  papelDaArea,
  deriveNotificationAreas,
  generateApprovalToken,
  hashApprovalToken,
  podeDecidirPelaArea,
  validarDecisaoArea,
} from './gmudAreaApproval.js';
import { buildAreaDenialDescription, cancelGmudInElleven } from './gmudEllevenCancel.js';

test('deriveApprovalAreas: emergencial não tem aprovação por área', () => {
  const areas = deriveApprovalAreas({
    tipo: 'Emergencial',
    categoria: 'sistemas_internos',
    categoriaData: { areasImpactadas: ['Comercial'] },
  });
  assert.deepEqual(areas, []);
});

test('deriveApprovalAreas: sistemas internos usa áreas impactadas, sem repetir', () => {
  const areas = deriveApprovalAreas({
    tipo: 'Programada',
    categoria: 'sistemas_internos',
    categoriaData: { areasImpactadas: ['Comercial', ' Comercial ', 'RH', ''] },
  });
  assert.deepEqual(areas, ['Comercial', 'RH']);
});

test('deriveApprovalAreas: sistemas externos usa áreas afetadas', () => {
  const areas = deriveApprovalAreas({
    tipo: 'Programada',
    categoria: 'sistemas_externos',
    categoriaData: { areasAfetadas: ['Atendimento'], areasImpactadas: ['Ignorada'] },
  });
  assert.deepEqual(areas, ['Atendimento']);
});

test('deriveApprovalAreas: rede externa usa Executor, Validador e Observador da matriz', () => {
  const areas = deriveApprovalAreas({
    tipo: 'Programada',
    categoria: 'rede_externa',
    recursosAdministrativos: {
      'Oper/Infra': 'executor',
      'T&TI/CGR': 'validador',
      'T&TI/COR': 'na',
    },
  });
  assert.deepEqual(areas, ['Oper/Infra', 'T&TI/CGR']);
});

test('deriveApprovalAreas: Observador também aprova (e N/A não)', () => {
  const areas = deriveApprovalAreas({
    tipo: 'Programada',
    categoria: 'rede_externa',
    recursosAdministrativos: { 'Oper/Infra': 'observador', 'T&TI/COR': 'na' },
  });
  assert.deepEqual(areas, ['Oper/Infra']);
});

test('deriveApprovalAreas: sistemas internos soma áreas impactadas e matriz, sem duplicar', () => {
  const areas = deriveApprovalAreas({
    tipo: 'Programada',
    categoria: 'sistemas_internos',
    categoriaData: { areasImpactadas: ['Atendimento', 'Comercial'] },
    recursosAdministrativos: { Comercial: 'validador', 'T&TI/CGR': 'observador', 'Oper/Infra': 'na' },
  });
  assert.deepEqual(areas, ['Atendimento', 'Comercial', 'T&TI/CGR']);
});

test('deriveApprovalAreas: sistemas externos soma áreas afetadas e matriz', () => {
  const areas = deriveApprovalAreas({
    tipo: 'Programada',
    categoria: 'sistemas_externos',
    categoriaData: { areasAfetadas: ['Atendimento'] },
    recursosAdministrativos: { 'T&TI/CGR': 'executor' },
  });
  assert.deepEqual(areas, ['Atendimento', 'T&TI/CGR']);
});

test('deriveApprovalAreas: emergencial não tem aprovação por área', () => {
  const areas = deriveApprovalAreas({
    tipo: 'Emergencial',
    categoria: 'sistemas_internos',
    categoriaData: { areasImpactadas: ['Atendimento'] },
    recursosAdministrativos: { 'T&TI/CGR': 'executor' },
  });
  assert.deepEqual(areas, []);
});

test('deriveNotificationAreas: emergencial avisa as áreas marcadas (impactadas + matriz)', () => {
  const areas = deriveNotificationAreas({
    tipo: 'Emergencial',
    categoria: 'rede_externa',
    recursosAdministrativos: { Financeiro: 'executor', Comercial: 'validador', RH: 'observador', TI: 'na' },
  });
  assert.deepEqual(areas, ['Financeiro', 'Comercial', 'RH']);
});

test('deriveApprovalAreas: sem dados devolve lista vazia', () => {
  assert.deepEqual(deriveApprovalAreas({}), []);
  assert.deepEqual(deriveApprovalAreas(), []);
});

test('computeAreasStatus', () => {
  assert.equal(computeAreasStatus([]), AREA_STATUS.NAO_APLICAVEL);
  assert.equal(computeAreasStatus(['aprovada', 'aprovada']), AREA_STATUS.APROVADA);
  assert.equal(computeAreasStatus(['aprovada', 'pendente']), AREA_STATUS.PENDENTE);
  assert.equal(computeAreasStatus(['pendente', 'negada', 'aprovada']), AREA_STATUS.NEGADA);
});

test('token_hash: valor único de 64 caracteres por pessoa', () => {
  const a = generateApprovalToken();
  const b = generateApprovalToken();
  assert.notEqual(a.hash, b.hash);
  assert.equal(a.hash, hashApprovalToken(a.token));
  assert.equal(a.hash.length, 64);
});

test('buildGmudUrl: link do e-mail abre a própria GMUD (sem código público)', () => {
  assert.equal(buildGmudUrl('https://app.exemplo.com/', 123), 'https://app.exemplo.com/gmud/123');
  assert.equal(buildGmudUrl('', 7), 'http://localhost:5173/gmud/7');
});

test('podeDecidirPelaArea: compara e-mail sem caixa nem espaços', () => {
  const emails = ['Ana@Sebratel.com.br', ' bruno@sebratel.com.br '];
  assert.equal(podeDecidirPelaArea(emails, 'ana@sebratel.com.br'), true);
  assert.equal(podeDecidirPelaArea(emails, 'BRUNO@sebratel.com.br'), true);
  assert.equal(podeDecidirPelaArea(emails, 'carla@sebratel.com.br'), false);
  assert.equal(podeDecidirPelaArea(emails, ''), false);
  assert.equal(podeDecidirPelaArea(null, 'ana@sebratel.com.br'), false);
});

test('validarDecisaoArea: aprovar não exige motivo', () => {
  assert.deepEqual(validarDecisaoArea({ decision: 'aprovada' }), { decision: 'aprovada', motivo: null });
  assert.deepEqual(validarDecisaoArea({ decision: 'aprovada', motivo: ' ok ' }), { decision: 'aprovada', motivo: 'ok' });
});

test('validarDecisaoArea: reprovar exige motivo e corta em 500', () => {
  assert.throws(() => validarDecisaoArea({ decision: 'negada', motivo: ' x ' }), (e) => e.statusCode === 400);
  const longo = validarDecisaoArea({ decision: 'negada', motivo: 'a'.repeat(800) });
  assert.equal(longo.motivo.length, 500);
  assert.ok(longo.motivo.endsWith('…'));
});

test('validarDecisaoArea: rejeita decisão desconhecida', () => {
  for (const bad of [undefined, '', 'pendente', 'APROVADA']) {
    assert.throws(() => validarDecisaoArea({ decision: bad }), (e) => e.statusCode === 400);
  }
});

test('cancelGmudInElleven: sem configuração do gateway não chama a rede', async () => {
  let chamou = false;
  const r = await cancelGmudInElleven(
    { assignmentId: 10, description: 'x' },
    { env: {}, fetchImpl: async () => { chamou = true; } },
  );
  assert.equal(r.ok, false);
  assert.equal(r.skipped, true);
  assert.equal(chamou, false);
});

test('cancelGmudInElleven: sem assignmentId não chama a rede', async () => {
  let chamou = false;
  const env = { GATEWAY_ORIGIN: 'https://gw.exemplo', GATEWAY_BASIC_AUTH_USER: 'u', GATEWAY_BASIC_AUTH_PASSWORD: 'p' };
  const r = await cancelGmudInElleven({ assignmentId: null, description: 'x' }, { env, fetchImpl: async () => { chamou = true; } });
  assert.equal(r.skipped, true);
  assert.equal(chamou, false);
});

test('cancelGmudInElleven: envia DELETE com Basic e status 8, e não vaza a senha no retorno', async () => {
  let captured;
  const env = { GATEWAY_ORIGIN: 'https://gw.exemplo/', GATEWAY_BASIC_AUTH_USER: 'usuario', GATEWAY_BASIC_AUTH_PASSWORD: 'segredo' };
  const r = await cancelGmudInElleven(
    { assignmentId: 123, description: 'motivo' },
    { env, fetchImpl: async (url, init) => { captured = { url, init }; return { ok: true, status: 200 }; } },
  );
  assert.deepEqual(r, { ok: true });
  assert.equal(captured.url, 'https://gw.exemplo/api/v1/gmud/encerrar-via-api');
  assert.equal(captured.init.method, 'DELETE');
  assert.equal(
    captured.init.headers.Authorization,
    `Basic ${Buffer.from('usuario:segredo').toString('base64')}`,
  );
  const body = JSON.parse(captured.init.body);
  assert.equal(body.assignmentId, '123');
  assert.equal(body.incidentStatusId, '8');
  assert.equal(body.description, 'motivo');
});

test('cancelGmudInElleven: resposta de erro e falha de rede viram ok:false com motivo', async () => {
  const env = { GATEWAY_ORIGIN: 'https://gw.exemplo', GATEWAY_BASIC_AUTH_USER: 'u', GATEWAY_BASIC_AUTH_PASSWORD: 'p' };
  const erroHttp = await cancelGmudInElleven({ assignmentId: 1, description: 'x' }, { env, fetchImpl: async () => ({ ok: false, status: 502 }) });
  assert.equal(erroHttp.ok, false);
  assert.match(erroHttp.reason, /502/);
  const erroRede = await cancelGmudInElleven({ assignmentId: 1, description: 'x' }, { env, fetchImpl: async () => { throw new Error('timeout'); } });
  assert.equal(erroRede.ok, false);
  assert.match(erroRede.reason, /timeout/);
  assert.ok(!JSON.stringify(erroRede).includes('p'.repeat(5)));
});

test('buildAreaDenialDescription cita a área e quem negou', () => {
  const texto = buildAreaDenialDescription({ areaLabel: 'Comercial', byName: 'Fulano', at: new Date(2026, 9, 28, 14, 5) });
  assert.match(texto, /área Comercial \(Fulano\)/);
  assert.match(texto, /28\/10\/2026 14:05/);
});

test('papelDaArea: papel da matriz sem diferenciar caixa; N/A e ausente viram vazio', () => {
  const m = { Financeiro: 'executor', Comercial: 'validador', RH: 'observador', TI: 'na' };
  assert.equal(papelDaArea(m, 'financeiro '), 'executor');
  assert.equal(papelDaArea(m, 'Comercial'), 'validador');
  assert.equal(papelDaArea(m, 'RH'), 'observador');
  assert.equal(papelDaArea(m, 'TI'), '');
  assert.equal(papelDaArea(m, 'Outra'), '');
  assert.equal(papelDaArea(null, 'RH'), '');
});

test('buildGmudHubUrl: com HUB_ONLY o link vai para o Hub, que abre a GMUD (destino)', () => {
  assert.equal(
    buildGmudHubUrl('https://hub.exemplo.com/', 'app-splitters-sebratel', 1935099),
    'https://hub.exemplo.com/app/app-splitters-sebratel?destino=%2Fgmud%2F1935099',
  );
});

test('buildGmudHubUrl: sem endereço do Hub ou sem id do app devolve null (cai no link direto)', () => {
  assert.equal(buildGmudHubUrl('', 'app', 1), null);
  assert.equal(buildGmudHubUrl('https://hub.exemplo.com', '', 1), null);
  assert.equal(buildGmudHubUrl(undefined, undefined, 1), null);
});
