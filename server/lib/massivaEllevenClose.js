/**
 * Encerra/cancela uma massiva no Elleven pelo gateway, a partir do backend (sem depender do navegador).
 *
 * Antes, o navegador fazia os 3 passos (Elleven -> limpar afetados -> gravar MySQL) e, se a aba fechasse
 * no meio, o Elleven ficava encerrado e o histórico local "aberta". Agora o backend faz os 3 passos em
 * uma única requisição que continua rodando mesmo se o navegador desconectar.
 *
 * Config (env do backend): GATEWAY_ORIGIN, GATEWAY_BASIC_AUTH_USER, GATEWAY_BASIC_AUTH_PASSWORD (as mesmas
 * do cancelamento de GMUD). Opcionais: MASSIVA_CLOSE_PATH, MASSIVA_CLOSE_INCIDENT_STATUS_ID (4),
 * MASSIVA_CANCEL_INCIDENT_STATUS_ID (8), MASSIVA_AFFECTED_USERS_PATH.
 */

const DEFAULT_CLOSE_PATH = '/api/v1/massivas/finalizar-chamado-via-api';
const DEFAULT_AFFECTED_PATH = '/api/v1/afetados';

export const MASSIVA_FINALIZE_MODES = Object.freeze({ ENCERRAR: 'encerrar', CANCELAR: 'cancelar' });

function gatewayConfig(env) {
  const origin = String(env.GATEWAY_ORIGIN ?? '').trim().replace(/\/+$/, '');
  const user = String(env.GATEWAY_BASIC_AUTH_USER ?? '').trim();
  const password = String(env.GATEWAY_BASIC_AUTH_PASSWORD ?? '');
  if (origin === '' || user === '' || password === '') return null;
  return { origin, authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` };
}

function normalizePath(path, fallback) {
  const trimmed = String(path ?? '').trim() || fallback;
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function isMassivaGatewayConfigured(env = process.env) {
  return gatewayConfig(env) !== null;
}

/** Data/hora de Brasília no formato `yyyy-MM-ddTHH:mm:ss` (igual ao que o frontend enviava em closedAt). */
export function nowBrazilIsoLike(now = new Date()) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const m = new Map(parts.map((p) => [p.type, p.value]));
  const hour = m.get('hour') === '24' ? '00' : m.get('hour');
  return `${m.get('year')}-${m.get('month')}-${m.get('day')}T${hour}:${m.get('minute')}:${m.get('second')}`;
}

/**
 * Encerra (incidentStatusId 4) ou cancela (8) o protocolo no Elleven.
 * Retorna { ok:true } | { ok:false, notConfigured?:true, reason }.
 */
export async function finalizeMassivaInElleven(
  { assignmentId, description, mode },
  { env = process.env, fetchImpl = fetch } = {},
) {
  const cfg = gatewayConfig(env);
  if (!cfg) {
    return { ok: false, notConfigured: true, reason: 'Gateway não configurado no backend (GATEWAY_ORIGIN / GATEWAY_BASIC_AUTH_*).' };
  }
  const id = Number(assignmentId);
  if (!Number.isFinite(id) || id <= 0) {
    return { ok: false, reason: 'assignmentId inválido.' };
  }
  const cancelar = mode === MASSIVA_FINALIZE_MODES.CANCELAR;
  const body = {
    assignmentId: String(id),
    incidentStatusId: String(
      cancelar ? env.MASSIVA_CANCEL_INCIDENT_STATUS_ID || '8' : env.MASSIVA_CLOSE_INCIDENT_STATUS_ID || '4',
    ),
    description,
    progress: '0',
    priority: '35',
    notificationTarget: '0',
    privateReport: 'true',
  };
  try {
    const response = await fetchImpl(`${cfg.origin}${normalizePath(env.MASSIVA_CLOSE_PATH, DEFAULT_CLOSE_PATH)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: cfg.authorization },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      return { ok: false, reason: `Elleven/gateway recusou (HTTP ${response.status}).` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: `Falha ao chamar o gateway: ${error?.message ?? 'erro desconhecido'}` };
  }
}

/** Limpa os afetados do protocolo no gateway. Auxiliar: nunca lança; devolve { ok }. */
export async function cleanupMassivaAffected({ protocol }, { env = process.env, fetchImpl = fetch } = {}) {
  const cfg = gatewayConfig(env);
  const proto = Number(protocol);
  if (!cfg || !Number.isFinite(proto) || proto <= 0) return { ok: false, skipped: true };
  try {
    const base = normalizePath(env.MASSIVA_AFFECTED_USERS_PATH, DEFAULT_AFFECTED_PATH).replace(/\/+$/, '');
    const response = await fetchImpl(`${cfg.origin}${base}/protocol/${encodeURIComponent(String(proto))}`, {
      method: 'DELETE',
      headers: { Authorization: cfg.authorization },
      signal: AbortSignal.timeout(15000),
    });
    return { ok: response.ok };
  } catch {
    return { ok: false };
  }
}

/**
 * Cancelar a massiva cancela também o protocolo de infraestrutura aberto junto com ela (se houver).
 * Chamada DEPOIS de a massiva ser cancelada no Elleven: qualquer falha aqui vira aviso, nunca erro.
 * ENCERRAR a massiva não mexe na infra: o encerramento da infra fica a cargo do setor responsável.
 * Infra compartilhada (1 por evento, várias massivas): só é cancelada junto com a ÚLTIMA massiva aberta dela.
 * Retorna null (sem infra, ou modo encerrar), { protocol, ok, reason? } ou, se a infra ainda atende outras
 * massivas abertas, { protocol, ok: true, keptOpen: true, openMassivas: [protocolos] }.
 * `unverified: true` numa falha = não deu para saber se outras massivas dependem da infra.
 *  - getLink(protocol): { infraProtocol, infraAssignmentId } | null (do histórico local);
 *  - getOpenMassivas(infraAssignmentId): [{ protocol }] das massivas ABERTAS ligadas à infra;
 *  - finalize({ assignmentId, description, mode }): mesma função usada para cancelar a massiva.
 */
export const PENDING_KIND_INFRA = 'massiva_para_infra';
export const PENDING_KIND_MASSIVA = 'infra_para_massiva';

/** Guarda a cascata que falhou para nova tentativa. Nunca lança (a falha de registro só vai para o log). */
async function safeRecord(recordPending, entry, logger) {
  if (typeof recordPending !== 'function') return;
  try {
    await recordPending(entry);
  } catch (error) {
    logger?.warn?.('[massiva-finalize] Não foi possível registrar a cascata pendente.', { error: error?.message });
  }
}

/** Protocolos das massivas abertas ligadas à infra, fora `exceptProtocol`. */
async function openMassivasOnInfra(infraAssignmentId, getOpenMassivas, exceptProtocol = null) {
  const rows = (await getOpenMassivas(infraAssignmentId)) ?? [];
  return rows.map((m) => Number(m?.protocol)).filter((p) => p > 0 && p !== Number(exceptProtocol));
}

export async function cancelLinkedInfraProtocol(
  { protocol, description, mode = MASSIVA_FINALIZE_MODES.CANCELAR },
  { getLink, getOpenMassivas, finalize, recordPending, logger } = {},
) {
  if (mode !== MASSIVA_FINALIZE_MODES.CANCELAR) return null;
  let link = null;
  let checked = false;
  const text = `Cancelado junto com a massiva ${protocol}: ${description}`.slice(0, 4000);
  try {
    link = await getLink(protocol);
    if (!link || !(Number(link.infraAssignmentId) > 0)) return null;
    // Se esta consulta falhar, cai no catch: na dúvida a infra NÃO é cancelada (vira aviso e nova tentativa).
    const others = await openMassivasOnInfra(link.infraAssignmentId, getOpenMassivas, protocol);
    checked = true;
    if (others.length > 0) {
      logger?.info?.('[massiva-finalize] Infra mantida aberta: ainda atende outras massivas.', { protocol, infra: link.infraProtocol, openMassivas: others });
      return { protocol: link.infraProtocol ?? null, ok: true, keptOpen: true, openMassivas: others };
    }
    const result = await finalize({
      assignmentId: link.infraAssignmentId,
      description: text,
      mode,
    });
    if (!result.ok) {
      logger?.warn?.('[massiva-finalize] Massiva cancelada, mas o protocolo de infra não.', { protocol, infra: link.infraProtocol, reason: result.reason });
      await safeRecord(recordPending, {
        kind: PENDING_KIND_INFRA,
        originProtocol: protocol,
        targetProtocol: link.infraProtocol ?? null,
        targetAssignmentId: link.infraAssignmentId,
        description: text,
        mode,
        error: result.reason,
      }, logger);
      return { protocol: link.infraProtocol ?? null, ok: false, reason: result.reason };
    }
    return { protocol: link.infraProtocol ?? null, ok: true };
  } catch (error) {
    logger?.warn?.('[massiva-finalize] Falha ao cancelar o protocolo de infra.', { protocol, error: error?.message });
    const reason = error?.message ?? 'erro desconhecido';
    if (Number(link?.infraAssignmentId) > 0) {
      // A nova tentativa confere de novo se há outra massiva aberta antes de cancelar a infra.
      await safeRecord(recordPending, {
        kind: PENDING_KIND_INFRA,
        originProtocol: protocol,
        targetProtocol: link.infraProtocol ?? null,
        targetAssignmentId: link.infraAssignmentId,
        description: text,
        mode,
        error: reason,
      }, logger);
    }
    return { protocol: link?.infraProtocol ?? null, ok: false, ...(checked ? {} : { unverified: true }), reason };
  }
}

/**
 * Cancelamento reverso (MBA-1982): cancelar o protocolo de INFRA cancela também as massivas abertas
 * que apontam para ele (`infra_assignment_id`). Chamada DEPOIS de a infra ser cancelada no Elleven.
 * Anti-laço: usa `finalize` direto (nunca o endpoint), então o cancelamento da massiva não volta para a infra.
 * Falha em uma massiva não impede as outras. Retorna null (nada ligado) ou { cancelled: [protocolos], failed: [{ protocol, reason }] }.
 *  - getLinked(infraAssignmentId): [{ protocol, assignmentId }] das massivas ABERTAS ligadas à infra;
 *  - finalize({ assignmentId, description, mode }), cleanup({ protocol }), registerCancel({...}).
 */
export async function cancelLinkedMassivaProtocols(
  { infraAssignmentId, infraProtocol, description, closedBy, closedAt, mode = MASSIVA_FINALIZE_MODES.CANCELAR },
  { getLinked, finalize, cleanup, registerCancel, recordPending, logger } = {},
) {
  try {
    const infraId = Number(infraAssignmentId);
    if (!(infraId > 0)) return null;
    const linked = (await getLinked(infraId)) ?? [];
    const targets = linked.filter(
      (m) => Number(m?.protocol) > 0 && Number(m?.assignmentId) > 0 && Number(m.assignmentId) !== infraId,
    );
    if (targets.length === 0) return null;

    const cancelled = [];
    const failed = [];
    const verbo = mode === MASSIVA_FINALIZE_MODES.ENCERRAR ? 'Encerrado' : 'Cancelado';
    const text = `${verbo} junto com a infra ${infraProtocol ?? infraId}: ${description}`.slice(0, 4000);
    for (const m of targets) {
      try {
        const result = await finalize({ assignmentId: m.assignmentId, description: text, mode });
        if (!result.ok) {
          failed.push({ protocol: m.protocol, reason: result.reason });
          logger?.warn?.('[massiva-finalize] Infra cancelada, mas a massiva ligada não.', { infraAssignmentId: infraId, protocol: m.protocol, reason: result.reason });
          await safeRecord(recordPending, { kind: PENDING_KIND_MASSIVA, originProtocol: infraProtocol ?? null, targetProtocol: m.protocol, targetAssignmentId: m.assignmentId, description: text, mode, error: result.reason }, logger);
          continue;
        }
        await cleanup?.({ protocol: m.protocol });
        try {
          await registerCancel?.({ protocol: m.protocol, assignmentId: m.assignmentId, closeDescription: text, closedAt, closedBy, mode });
        } catch (localError) {
          logger?.warn?.('[massiva-finalize] Massiva cancelada no Elleven, mas o histórico local falhou.', { protocol: m.protocol, error: localError?.message });
        }
        cancelled.push(m.protocol);
      } catch (error) {
        failed.push({ protocol: m.protocol, reason: error?.message ?? 'erro desconhecido' });
        await safeRecord(recordPending, { kind: PENDING_KIND_MASSIVA, originProtocol: infraProtocol ?? null, targetProtocol: m.protocol, targetAssignmentId: m.assignmentId, description: text, mode, error: error?.message }, logger);
      }
    }
    return { cancelled, failed };
  } catch (error) {
    logger?.warn?.('[massiva-finalize] Falha ao cancelar as massivas ligadas à infra.', { infraAssignmentId, error: error?.message });
    return { cancelled: [], failed: [{ protocol: null, reason: error?.message ?? 'erro desconhecido' }] };
  }
}

/**
 * Nova tentativa das cascatas que falharam (MBA-1982). Para cada pendência: cancela o alvo no Elleven (se o
 * Elleven já o tem finalizado, o finalize pode recusar — por isso a tela/relatório mostra a última falha).
 * Alvo massiva: também limpa afetados e grava o cancelamento local. Alvo infra: só o Elleven.
 * Pendência massiva -> infra que não vale mais é baixada sem tocar no Elleven (`discarded`): a de modo
 * encerrar (regra antiga; hoje encerrar a massiva não encerra a infra) e a de infra que ainda atende massiva
 * aberta (o cancelamento da última refaz a cascata).
 * Nunca lança. Retorna { tried, resolved, failed, discarded }.
 */
export async function retryPendingCascades(
  { closedBy, closedAt } = {},
  { listPending, resolve, fail, finalize, cleanup, registerCancel, getOpenMassivas, logger } = {},
) {
  const out = { tried: 0, resolved: 0, failed: 0, discarded: 0 };
  let pending = [];
  try {
    pending = (await listPending()) ?? [];
  } catch (error) {
    logger?.warn?.('[massiva-cascade] Falha ao listar pendências.', { error: error?.message });
    return out;
  }
  for (const p of pending) {
    out.tried += 1;
    try {
      const mode = p.mode === MASSIVA_FINALIZE_MODES.ENCERRAR ? MASSIVA_FINALIZE_MODES.ENCERRAR : MASSIVA_FINALIZE_MODES.CANCELAR;
      if (p.kind === PENDING_KIND_INFRA) {
        const obsolete =
          mode === MASSIVA_FINALIZE_MODES.ENCERRAR ||
          (await openMassivasOnInfra(p.targetAssignmentId, getOpenMassivas, p.originProtocol)).length > 0;
        if (obsolete) {
          await resolve({ id: p.id });
          out.discarded += 1;
          logger?.info?.('[massiva-cascade] Pendência baixada sem cancelar a infra.', { id: p.id, mode, infra: p.targetProtocol });
          continue;
        }
      }
      const result = await finalize({ assignmentId: p.targetAssignmentId, description: p.description, mode });
      if (!result.ok) throw new Error(result.reason || 'Elleven recusou o cancelamento.');
      if (p.kind === PENDING_KIND_MASSIVA && p.targetProtocol) {
        await cleanup?.({ protocol: p.targetProtocol });
        await registerCancel?.({ protocol: p.targetProtocol, assignmentId: p.targetAssignmentId, closeDescription: p.description, closedAt, closedBy, mode });
      }
      await resolve({ id: p.id });
      out.resolved += 1;
    } catch (error) {
      out.failed += 1;
      logger?.warn?.('[massiva-cascade] Nova tentativa falhou.', { id: p.id, kind: p.kind, error: error?.message });
      try {
        await fail({ id: p.id, error: error?.message });
      } catch {
        /* melhor esforço */
      }
    }
  }
  return out;
}
