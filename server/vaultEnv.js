/**
 * Lê os segredos do HashiCorp Vault no arranque e coloca-os em `process.env`.
 *
 * É carregado por `node --import ./vaultEnv.js index.js`: o Node espera este módulo terminar antes
 * de avaliar o `index.js`, por isso o resto do código continua a ler `process.env` como sempre.
 *
 * Sem `VAULT_ROLE_ID` não faz nada (dev, CI e stacks que ainda usam as variáveis do Portainer).
 * Com ele, o valor do Vault vence a variável de mesmo nome; se a leitura falhar, o processo não sobe.
 * Ver docs/VAULT.md.
 */
const TIMEOUT_MS = 10_000;
/** Só o nome da variável é validado: estas controlam o próprio processo e não vêm de fora da stack. */
const RESERVED = /^(VAULT_|NODE_|PATH$|LD_)/;

const text = (value) => String(value ?? '').trim();

async function vaultRequest(fetchImpl, url, options, step) {
  let response;
  try {
    response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new Error(`${step}: Vault inacessível (${error?.cause?.code || error?.name || 'erro de rede'})`);
  }
  // O corpo da resposta não entra na mensagem: pode trazer dados que não devem ir para o log.
  if (!response.ok) throw new Error(`${step}: Vault respondeu HTTP ${response.status}`);
  return response.json();
}

/** @returns {Promise<string[]>} nomes das variáveis carregadas (nunca os valores). */
export async function loadVaultEnv(env = process.env, fetchImpl = fetch) {
  const roleId = text(env.VAULT_ROLE_ID);
  if (roleId === '') return [];

  const secretId = text(env.VAULT_SECRET_ID);
  const address = text(env.VAULT_ADDR).replace(/\/+$/, '');
  const path = text(env.VAULT_SECRET_PATH).replace(/^\/+|\/+$/g, '');
  const missing = Object.entries({ VAULT_SECRET_ID: secretId, VAULT_ADDR: address, VAULT_SECRET_PATH: path })
    .filter(([, value]) => value === '')
    .map(([name]) => name);
  if (missing.length > 0) throw new Error(`falta definir ${missing.join(', ')}`);

  const login = await vaultRequest(
    fetchImpl,
    `${address}/v1/auth/approle/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role_id: roleId, secret_id: secretId }),
    },
    'login',
  );
  const secret = await vaultRequest(
    fetchImpl,
    `${address}/v1/secret/data/${path}`,
    { headers: { 'X-Vault-Token': text(login?.auth?.client_token) } },
    `leitura de secret/${path}`,
  );

  const loaded = [];
  for (const [name, value] of Object.entries(secret?.data?.data ?? {})) {
    // Vazio conta como ausente: fica a variável da stack ou o padrão do compose.
    if (value === null || value === '' || RESERVED.test(name)) continue;
    env[name] = String(value);
    loaded.push(name);
  }
  if (loaded.length === 0) throw new Error(`secret/${path} não tem nenhum valor`);
  return loaded;
}

// Só corre sozinho no preload; ao ser importado pelos testes, não.
if (!process.env.NODE_TEST_CONTEXT) {
  try {
    const loaded = await loadVaultEnv();
    if (loaded.length > 0) console.log(`[vault] ${loaded.length} variáveis carregadas do Vault.`);
  } catch (error) {
    console.error(`[vault] ERRO: ${error.message}. O backend não vai subir (docs/VAULT.md).`);
    process.exit(1);
  }
}
