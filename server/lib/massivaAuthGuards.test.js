import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { createMassivaAuthGuards, gatewayPermissionFor } from './massivaAuthGuards.js';

const PERMISSIONS = {
  massiva: { canViewMassiva: true },
  gmud: { canViewGmud: true },
  comum: { canViewSplitters: true },
  admin: { isAdmin: true },
};

const authError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

// Mesmo contrato de firebaseAdminAuth.js, sem Firebase: o Bearer é o nome do perfil.
async function requireUser(req) {
  const token = String(req.headers.authorization ?? '').replace(/^Bearer /, '');
  if (token === 'firestore-fora') throw new Error('detalhe interno');
  if (!PERMISSIONS[token]) throw authError('Sessao expirada ou nao autorizada.', 401);
  return { profile: { email: `${token}@teste`, permissions: PERMISSIONS[token] } };
}
async function requirePermission(req, permission, message = 'Sem permissao.') {
  const actor = await requireUser(req);
  const perms = actor.profile.permissions;
  if (perms.isAdmin === true || perms[permission] === true) return actor;
  throw authError(message, 403);
}

const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
const routes = [...source.matchAll(/^app\.(get|post|put|patch|delete)\('(\/api\/massivas?\/[^']*)',(.*)$/gm)].map(
  (match) => {
    const end = source.indexOf('\n});', match.index);
    return { method: match[1], path: match[2], head: match[3], body: source.slice(match.index, end) };
  },
);

const SESSION_ONLY = [
  '/api/massiva/history/day-shift-recurrence',
  '/api/massiva/history/list',
  '/api/massiva/history/open-splitter-codes',
  '/api/massiva/history/period-links',
  '/api/massiva/history/period-rollup',
  '/api/massiva/history/splitter-stats',
  '/api/massiva/routes',
];
const MASSIVA_ONLY = [
  '/api/massiva/connections',
  '/api/massiva/connections/batch',
  '/api/massiva/connections/batch-summary',
  '/api/massiva/history/affected-clients',
  '/api/massiva/history/affected-verifications',
  '/api/massiva/history/cancel',
  '/api/massiva/history/close',
  '/api/massiva/history/mark-closed-by-protocols',
  '/api/massiva/history/mttd-mttr-kpis',
  '/api/massiva/history/open',
  '/api/massiva/history/open-filter-splitter-codes',
  '/api/massiva/history/update-classification',
  '/api/massiva/history/update-expected-close',
  '/api/massiva/history/verify-affected-clients',
];

describe('rotas /api/massiva em index.js', () => {
  it('nenhuma fica sem checagem de sessão', () => {
    assert.ok(routes.length >= 30, `só ${routes.length} rotas encontradas`);
    const open = routes.filter(
      (r) =>
        !/requireActiveSession|requireMassivaAccess/.test(r.head) &&
        !/await requireSplittersPermission\(req,/.test(r.body),
    );
    assert.deepEqual(open.map((r) => `${r.method} ${r.path}`), []);
  });

  it('só as leituras usadas fora de Massivas aceitam qualquer usuário logado', () => {
    const using = (guard) => routes.filter((r) => r.head.includes(guard)).map((r) => r.path).sort();
    assert.deepEqual(using('requireActiveSession'), SESSION_ONLY);
    assert.deepEqual(using('requireMassivaAccess'), MASSIVA_ONLY);
  });
});

describe('guardas por HTTP', () => {
  let server;
  let base;
  let handled = 0;

  before(async () => {
    const guards = createMassivaAuthGuards({ requireUser, requirePermission });
    const app = express();
    const ok = (req, res) => {
      handled += 1;
      res.json({ email: req.splittersUser.profile.email });
    };
    // Monta cada rota com a guarda que o index.js declara para ela.
    for (const r of routes) {
      const guard = r.head.match(/requireActiveSession|requireMassivaAccess/)?.[0];
      if (guard) app[r.method](r.path, guards[guard], ok);
    }
    app.get('/check', guards.gatewayCheck);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server.close());

  const call = (path, method, token, headers = {}) =>
    fetch(base + path, {
      method: method.toUpperCase(),
      headers: { ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });

  for (const path of [...SESSION_ONLY, ...MASSIVA_ONLY]) {
    const sessionOnly = SESSION_ONLY.includes(path);
    it(`${path}: 401 sem token, ${sessionOnly ? 200 : 403} sem canViewMassiva, 200 com`, async () => {
      const { method } = routes.find((r) => r.path === path);
      handled = 0;
      assert.equal((await call(path, method)).status, 401);
      assert.equal(handled, 0, 'o handler não pode rodar sem sessão');
      assert.equal((await call(path, method, 'comum')).status, sessionOnly ? 200 : 403);
      const allowed = await call(path, method, 'massiva');
      assert.equal(allowed.status, 200);
      assert.deepEqual(await allowed.json(), { email: 'massiva@teste' });
      assert.equal((await call(path, method, 'admin')).status, 200);
    });
  }

  it('falha interna da autenticação vira 500 sem expor o detalhe', async () => {
    const res = await call('/api/massiva/history/list', 'get', 'firestore-fora');
    assert.equal(res.status, 500);
    assert.doesNotMatch(await res.text(), /detalhe interno/);
  });

  it('gateway-check separa leitura, massiva e GMUD', async () => {
    const check = async (token, method, uri) =>
      (await call('/check', 'get', token, { 'X-Original-Method': method, 'X-Original-URI': uri })).status;
    const open = '/api/v1/massivas/salvar-massiva-via-api';
    assert.equal(await check(null, 'GET', '/api/v1/massivas/recuperar-pelo-banco'), 401);
    assert.equal(await check(null, 'POST', open), 401);
    assert.equal(await check('comum', 'GET', '/api/v1/massivas/recuperar-pelo-banco'), 204);
    assert.equal(await check('comum', 'POST', open), 403);
    assert.equal(await check('gmud', 'POST', open), 403);
    assert.equal(await check('massiva', 'POST', open), 204);
    assert.equal(await check('gmud', 'DELETE', '/api/v1/gmud/encerrar-via-api'), 204);
  });

  it('gateway-check informa quem é a pessoa só quando libera', async () => {
    const headers = { 'X-Original-Method': 'POST', 'X-Original-URI': '/api/v1/splitters/massivas/abrir-evento' };
    const allowed = await call('/check', 'get', 'massiva', headers);
    assert.equal(allowed.headers.get('x-splitters-user'), encodeURIComponent('massiva@teste'));
    assert.equal(allowed.headers.get('x-splitters-admin'), null);
    assert.equal((await call('/check', 'get', 'admin', headers)).headers.get('x-splitters-admin'), 'true');
    assert.equal((await call('/check', 'get', 'comum', headers)).headers.get('x-splitters-user'), null);
  });
});

describe('leituras pelo splitters-service', () => {
  const painel = '/api/v1/splitters/painel';

  it('as abertas continuam abertas e as de clientes em massiva exigem o módulo', () => {
    for (const path of ['/olts', '/massiva/routes', '/onu-diagnostics/by-username/ana%40x', '/massiva/history/list?limit=1']) {
      assert.equal(gatewayPermissionFor('GET', painel + path), null, path);
    }
    for (const path of ['/massiva/connections?apCode=1', '/massiva/history/mttd-mttr-kpis', '/eventos/massiva/1/clientes-excluidos', '/../massivas/abrir-evento/k']) {
      assert.equal(gatewayPermissionFor('GET', painel + path), 'canViewMassiva', path);
    }
  });

  it('resultado de uma abertura exige o módulo', () => {
    assert.equal(gatewayPermissionFor('GET', '/api/v1/splitters/massivas/abrir-evento/k'), 'canViewMassiva');
    assert.equal(gatewayPermissionFor('POST', '/api/v1/splitters/massivas/abrir-evento'), 'canViewMassiva');
  });

  it('path disfarçado não escapa', () => {
    for (const path of ['/massiva/%63onnections', '/olts/../massiva/connections', '/olts/%2e%2e/massiva/connections', '/x%2Fy', '//massiva/connections', '/massiva;a=1/connections', '/%E0%A4%A']) {
      assert.equal(gatewayPermissionFor('GET', painel + path), 'canViewMassiva', path);
    }
  });

  it('POST de consulta aceita sessão; trava, HSM e classificação exigem o módulo', () => {
    assert.equal(gatewayPermissionFor('POST', `${painel}/massiva/history/period-rollup`), null);
    assert.equal(gatewayPermissionFor('POST', `${painel}/onu-diagnostics/batch`), null);
    for (const path of ['/massiva/splitter-guard/reserve', '/massivas/hsm', '/massiva/history/update-classification', '/massiva/connections/batch']) {
      assert.equal(gatewayPermissionFor('POST', painel + path), 'canViewMassiva', path);
    }
  });
});

describe('gatewayPermissionFor', () => {
  it('escrita exige a permissão do módulo e o desconhecido fecha em canViewMassiva', () => {
    assert.equal(gatewayPermissionFor('DELETE', '/api/v1/massivas/finalizar-chamado-via-api'), 'canViewMassiva');
    assert.equal(gatewayPermissionFor('POST', '/api/v1/afetados?x=1'), 'canViewMassiva');
    assert.equal(gatewayPermissionFor('POST', '/api/v1/gmud/abrir-via-api'), 'canViewGmud');
    assert.equal(gatewayPermissionFor('POST', '/api/v1/splitters/alertas-protocolo-pendente'), null);
    assert.equal(gatewayPermissionFor(undefined, undefined), 'canViewMassiva');
  });

  it('path disfarçado de GMUD não escapa', () => {
    for (const uri of ['/api/v1/gmud/../massivas/x', '/api/v1/gmud/%2e%2e/massivas/x', '/api/v1/gmud//x']) {
      assert.equal(gatewayPermissionFor('POST', uri), 'canViewMassiva');
    }
  });
});
