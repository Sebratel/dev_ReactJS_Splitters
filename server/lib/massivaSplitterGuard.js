/**
 * Regras puras da trava por splitter/CTO/PON na abertura de massiva (MBA-1979): sem banco, sem rede.
 *
 * Duas massivas abertas não podem ocupar o mesmo `splitter_code` ao mesmo tempo. Dois mecanismos:
 *  1) conflito com massiva JÁ aberta no histórico (findOpenSplitterConflicts);
 *  2) reserva (lock) no banco enquanto a abertura está em andamento, para duas pessoas não abrirem a
 *     mesma área ao mesmo tempo (acquireSplitterLocks) — com expiração, para não travar para sempre.
 * Qualquer operador libera o conflito com massiva escrevendo o relato; com GMUD em execução, só admin.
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

/** Justificativa suficiente; conflito com GMUD também exige admin. */
export function canOverrideSplitterConflict({ isAdmin, override, justification, hasGmudConflict }) {
  if (override !== true || String(justification ?? '').trim().length < MIN_OVERRIDE_JUSTIFICATION) return false;
  return isAdmin === true || hasGmudConflict !== true;
}

/**
 * Prefixos de site dos splitters ("SLE-C-1307-3-7-14/7" -> "SLE"). O rótulo do splitter começa com o código do site
 * e o POP/Site da GMUD (ex.: SLECE, SLESC, CANIG) começa com o mesmo código.
 */
export function sitePrefixesFromSplitterLabels(labels) {
  const out = new Set();
  for (const raw of Array.isArray(labels) ? labels : []) {
    const m = String(raw ?? '').trim().toUpperCase().match(/^([A-Z]{2,6})-/);
    if (m) out.add(m[1]);
  }
  return [...out];
}

/** GMUDs (linhas { voalle_protocol, titulo, pop_site, tipo }) cujo POP/Site pertence a algum dos prefixos. */
export function gmudsOnSitePrefixes(gmuds, prefixes) {
  const list = Array.isArray(prefixes) ? prefixes : [];
  const out = [];
  for (const g of Array.isArray(gmuds) ? gmuds : []) {
    const pop = String(g?.pop_site ?? '').trim().toUpperCase();
    if (pop === '' || !list.some((p) => pop.startsWith(p))) continue;
    out.push({
      protocol: Number(g.voalle_protocol),
      title: String(g.titulo ?? '').trim(),
      popSite: String(g.pop_site ?? '').trim(),
      tipo: String(g.tipo ?? '').trim(),
    });
  }
  return out.filter((g) => Number.isInteger(g.protocol) && g.protocol > 0);
}

export function buildSplitterConflictMessage(conflicts, held = [], gmudConflicts = []) {
  const parts = [];
  if (gmudConflicts.length > 0) {
    const list = gmudConflicts.map((g) => `${g.protocol} (${g.popSite}${g.tipo ? `, ${g.tipo}` : ''})`).join(', ');
    parts.push(`Há GMUD em execução de rede de acesso no mesmo site: ${list}.`);
  }
  if (conflicts.length > 0) {
    const list = conflicts.map((c) => `${c.protocol}${c.title ? ` (${c.title})` : ''}`).join(', ');
    parts.push(`Já existe massiva aberta no mesmo splitter: ${list}.`);
  }
  if (held.length > 0) {
    parts.push(`Outra abertura está em andamento nos splitters: ${held.map((h) => h.splitterCode).join(', ')}. Aguarde alguns minutos e tente de novo.`);
  }
  return parts.join(' ');
}
