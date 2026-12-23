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

/** Escritas do gateway usadas fora de Massivas e abertas a qualquer usuário ativo (alerta de instalação). */
const GATEWAY_SESSION_ONLY_WRITES = new Set(['POST /api/v1/splitters/alertas-protocolo-pendente']);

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
  if (READ_METHODS.has(verb)) return null;

  const path = String(originalUri ?? '').split('?')[0];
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
        if (permission === null) await requireUser(req);
        else await requirePermission(req, permission);
        return res.status(204).end();
      } catch (error) {
        return sendAuthError(res, error);
      }
    },
  };
}
