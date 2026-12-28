import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadVaultEnv } from './vaultEnv.js';

const serverDir = path.dirname(fileURLToPath(import.meta.url));
let vault;
let address;
let stored;

before(async () => {
  vault = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const send = (status, json) => res.writeHead(status).end(JSON.stringify(json));
      if (req.method === 'POST' && req.url === '/v1/auth/approle/login') {
        const { role_id: role, secret_id: secret } = JSON.parse(body);
        return role === 'papel' && secret === 'segredo'
          ? send(200, { auth: { client_token: 'token-teste' } })
          : send(400, { errors: ['valor-que-nao-pode-vazar'] });
      }
      if (req.url === '/v1/secret/data/splitters/teste' && req.headers['x-vault-token'] === 'token-teste') {
        return send(200, { data: { data: stored } });
      }
      return send(403, { errors: ['permission denied'] });
    });
  });
  await new Promise((resolve) => vault.listen(0, '127.0.0.1', resolve));
  address = `http://127.0.0.1:${vault.address().port}`;
});

after(() => vault.close());

const baseEnv = () => ({
  VAULT_ROLE_ID: 'papel',
  VAULT_SECRET_ID: 'segredo',
  VAULT_ADDR: `${address}/`,
  VAULT_SECRET_PATH: 'splitters/teste',
});

test('sem VAULT_ROLE_ID não chama o Vault nem altera o ambiente', async () => {
  const env = { DB_PASSWORD: 'da-stack', VAULT_ROLE_ID: '' };
  assert.deepEqual(await loadVaultEnv(env, () => assert.fail('não devia chamar')), []);
  assert.deepEqual(env, { DB_PASSWORD: 'da-stack', VAULT_ROLE_ID: '' });
});

test('o Vault vence a stack; vazio e variável reservada são ignorados', async () => {
  stored = { DB_PASSWORD: 'do-vault', DB_PORT: 5432, HUB_APP_ID: '', NODE_OPTIONS: '--inspect', VAULT_ADDR: 'x' };
  const env = { ...baseEnv(), DB_PASSWORD: 'da-stack', HUB_APP_ID: 'da-stack' };
  assert.deepEqual(await loadVaultEnv(env), ['DB_PASSWORD', 'DB_PORT']);
  assert.equal(env.DB_PASSWORD, 'do-vault');
  assert.equal(env.DB_PORT, '5432');
  assert.equal(env.HUB_APP_ID, 'da-stack');
  assert.equal(env.NODE_OPTIONS, undefined);
});

test('erros dizem a etapa e não repetem a resposta do Vault', async () => {
  stored = { A: '1' };
  await assert.rejects(loadVaultEnv({ ...baseEnv(), VAULT_SECRET_ID: 'errado' }), (error) => {
    assert.match(error.message, /login: Vault respondeu HTTP 400/);
    assert.doesNotMatch(error.message, /vazar|errado/);
    return true;
  });
  await assert.rejects(loadVaultEnv({ ...baseEnv(), VAULT_SECRET_PATH: 'outro' }), /secret\/outro: Vault respondeu HTTP 403/);
  await assert.rejects(loadVaultEnv({ ...baseEnv(), VAULT_SECRET_PATH: '' }), /falta definir VAULT_SECRET_PATH/);
  await assert.rejects(loadVaultEnv({ ...baseEnv(), VAULT_ADDR: 'http://127.0.0.1:1' }), /Vault inacessível/);
});

test('segredo sem valores é erro', async () => {
  stored = { A: '' };
  await assert.rejects(loadVaultEnv(baseEnv()), /não tem nenhum valor/);
});

function childEnv(extra) {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  return env;
}
const preload = ['--import', './vaultEnv.js', '--input-type=module', '-e', 'console.log("app:" + process.env.DB_PASSWORD)'];

test('preload: a aplicação só começa depois de os valores chegarem', async () => {
  stored = { DB_PASSWORD: 'do-vault' };
  const child = spawn(process.execPath, preload, { cwd: serverDir, env: childEnv(baseEnv()) });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  const code = await new Promise((resolve) => child.on('close', resolve));
  assert.equal(code, 0);
  assert.match(output, /1 variáveis carregadas/);
  assert.match(output, /app:do-vault/);
});

test('preload: com o Vault fora do ar a aplicação não sobe', () => {
  const env = childEnv({ ...baseEnv(), VAULT_ADDR: 'http://127.0.0.1:1' });
  const result = spawnSync(process.execPath, preload, { cwd: serverDir, env, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /app:/);
});
