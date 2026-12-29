/**
 * Exigência de login nas rotas `/api/massiva/*` e, via `auth_request` do nginx, em `/api/v1/*`.
 *
 * Dois níveis:
 * - sessão ativa: leituras que telas fora do módulo de Massivas também usam (Início, Splitters,
 *   Inteligência, Redistribuição, GMUD);
 * - `canViewMassiva`: todo o resto, inclusive tudo o que grava.
 */

export const MASSIVA_DENIED_MESSAGE = 'Voce nao tem permissao para operar massivas.';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const PAINEL = '/api/v1/splitters/painel';

/** POSTs do gateway abertos a qualquer usuário ativo: alerta de instalação e consultas com filtro no corpo. */
const GATEWAY_SESSION_ONLY_WRITES = new Set([
  'POST /api/v1/splitters/alertas-protocolo-pendente',
  `POST ${PAINEL}/splitters/rotas-por-pppoe`,
  `POST ${PAINEL}/onu-diagnostics/batch`,
  `POST ${PAINEL}/massiva/history/period-rollup`,
  `POST ${PAINEL}/massiva/history/period-links`,
  `POST ${PAINEL}/massiva/history/day-shift-recurrence`,
]);

/** Leituras do splitters-service que mostram dados de clientes em massiva: mesma regra das rotas do Node. */
const GATEWAY_MASSIVA_READS = [
  `${PAINEL}/massiva/connections`,
  `${PAINEL}/massiva/history/open-filter-splitter-codes`,
  `${PAINEL}/massiva/history/mttd-mttr-kpis`,
  `${PAINEL}/massiva/history/affected-verifications`,
  `${PAINEL}/eventos/`,
  '/api/v1/splitters/massivas/',
];

function readPermission(path) {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return 'canViewMassiva';
  }
  const clean = decoded.toLowerCase();
  if (GATEWAY_MASSIVA_READS.some((prefix) => clean.startsWith(prefix))) return 'canViewMassiva';
  // Nome de usuário pode vir com escape (`ana%40x`); barra, `..` ou `;` ali dentro trocariam a rota.
  const disguised = /\.\.|\/\/|;|\\/.test(decoded) || decoded.split('/').length !== path.split('/').length;
  return disguised && /painel|massivas/.test(clean) ? 'canViewMassiva' : null;
}

function statusFromError(error) {
  const status = Number(error?.statusCode ?? 500);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
}

function sendAuthError(res, error) {
  const status = statusFromError(error);
  return res.status(status).json({
    success: false,
    code: error?.code,
    // Erro inesperado (ex.: Firestore fora) não expõe detalhe a quem ainda não provou quem é.
    message: error?.statusCode ? error.message : 'Falha ao conferir o acesso.',
  });
}

/**
 * Permissão exigida para uma chamada ao gateway: `null` = basta sessão ativa.
 * Escrita desconhecida cai em `canViewMassiva` (fecha por padrão). Path com escape, `..`, `//`
 * ou `;` também: o gateway pode interpretá-lo de outro jeito que esta função.
 */
export function gatewayPermissionFor(method, originalUri) {
  const verb = String(method ?? '').trim().toUpperCase();
  const path = String(originalUri ?? '').split('?')[0];
  if (READ_METHODS.has(verb)) return readPermission(path);

  if (/%|\.\.|\/\/|;|\\/.test(path)) return 'canViewMassiva';
  if (GATEWAY_SESSION_ONLY_WRITES.has(`${verb} ${path}`)) return null;
  if (path.startsWith('/api/v1/gmud/')) return 'canViewGmud';
  return 'canViewMassiva';
}

/**
 * @param {{
 *   requireUser: (req: import('express').Request) => Promise<object>,
 *   requirePermission: (req: import('express').Request, permission: string, message?: string) => Promise<object>,
 * }} deps
 */
export function createMassivaAuthGuards({ requireUser, requirePermission }) {
  const guard = (check) => async (req, res, next) => {
    try {
      req.splittersUser = await check(req);
    } catch (error) {
      return sendAuthError(res, error);
    }
    return next();
  };

  return {
    /** Qualquer usuário ativo do Splitters. */
    requireActiveSession: guard((req) => requireUser(req)),
    /** Só quem vê o módulo de Massivas (admin passa). */
    requireMassivaAccess: guard((req) =>
      requirePermission(req, 'canViewMassiva', MASSIVA_DENIED_MESSAGE),
    ),
    /** Alvo do `auth_request` do nginx: 204 libera; 401/403 barram antes do gateway. */
    gatewayCheck: async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const permission = gatewayPermissionFor(
          req.headers['x-original-method'],
          req.headers['x-original-uri'],
        );
        const user = permission === null
          ? await requireUser(req)
          : await requirePermission(req, permission);
        // O nginx repassa ao gateway como X-Splitters-User: lá só chega o Basic do sistema, não a pessoa.
        const name = String(user?.profile?.displayName || user?.profile?.email || '').trim();
        if (name) res.setHeader('X-Splitters-User', encodeURIComponent(name));
        if (user?.profile?.permissions?.isAdmin === true) res.setHeader('X-Splitters-Admin', 'true');
        return res.status(204).end();
      } catch (error) {
        return sendAuthError(res, error);
      }
    },
  };
}
