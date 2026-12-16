/**
 * Regras puras da trava por splitter/CTO/PON na abertura de massiva (MBA-1979): sem banco, sem rede.
 *
 * Duas massivas abertas não podem ocupar o mesmo `splitter_code` ao mesmo tempo. Dois mecanismos:
 *  1) conflito com massiva JÁ aberta no histórico (findOpenSplitterConflicts);
 *  2) reserva (lock) no banco enquanto a abertura está em andamento, para duas pessoas não abrirem a
 *     mesma área ao mesmo tempo (acquireSplitterLocks) — com expiração, para não travar para sempre.
 * Perfil admin pode passar por cima do conflito com justificativa (fica no log).
 */

export const MAX_SPLITTER_CODES = 500;
export const MIN_OVERRIDE_JUSTIFICATION = 10;
export const SPLITTER_LOCK_TTL_SECONDS = 600;

/** Códigos únicos, sem vazio, limitados a MAX_SPLITTER_CODES. */
export function normalizeSplitterCodes(input) {
  const out = new Set();
  for (const raw of Array.isArray(input) ? input : []) {
    const code = String(raw ?? '').trim();
    if (code !== '' && code.length <= 190) out.add(code);
    if (out.size >= MAX_SPLITTER_CODES) break;
  }
  return [...out];
}

const toIso = (value) => {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** Linhas (protocol, title, opened_at, splitter_code) -> eventos { protocol, title, openedAt, splitterCodes }. */
export function groupSplitterConflicts(rows) {
  const byProtocol = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const protocol = Number(r?.protocol);
    const code = String(r?.splitter_code ?? '').trim();
    if (!Number.isInteger(protocol) || protocol <= 0 || code === '') continue;
    let ev = byProtocol.get(protocol);
    if (!ev) {
      ev = { protocol, title: String(r?.title ?? '').trim(), openedAt: toIso(r?.opened_at), splitterCodes: [] };
      byProtocol.set(protocol, ev);
    }
    if (!ev.splitterCodes.includes(code)) ev.splitterCodes.push(code);
  }
  return [...byProtocol.values()].sort((a, b) => a.protocol - b.protocol);
}

/** Admin + justificativa suficiente. */
export function canOverrideSplitterConflict({ isAdmin, override, justification }) {
  return override === true && isAdmin === true && String(justification ?? '').trim().length >= MIN_OVERRIDE_JUSTIFICATION;
}

export function buildSplitterConflictMessage(conflicts, held = []) {
  const parts = [];
  if (conflicts.length > 0) {
    const list = conflicts.map((c) => `${c.protocol}${c.title ? ` (${c.title})` : ''}`).join(', ');
    parts.push(`Já existe massiva aberta no mesmo splitter: ${list}.`);
  }
  if (held.length > 0) {
    parts.push(`Outra abertura está em andamento nos splitters: ${held.map((h) => h.splitterCode).join(', ')}. Aguarde alguns minutos e tente de novo.`);
  }
  return parts.join(' ');
}
