import crypto from 'node:crypto';

/**
 * Regras puras da aprovação por área (sem banco, sem rede) — testáveis isoladamente.
 *
 * Fluxo: ao abrir a GMUD, cada área envolvida recebe um pedido de aprovação; basta UMA pessoa
 * da área decidir, dentro da própria GMUD (com login). Todas as áreas aprovando, falta só o
 * Comitê; uma área reprovando, a GMUD fica negada. Quando o Comitê (ou um admin) aprova, as
 * áreas que ainda não responderam são aprovadas junto.
 */

export const AREA_STATUS = Object.freeze({
  PENDENTE: 'pendente',
  APROVADA: 'aprovada',
  NEGADA: 'negada',
  NAO_APLICAVEL: 'nao_aplicavel',
});

const asList = (value) => (Array.isArray(value) ? value : []);
const cleanLabels = (list) => [
  ...new Set(list.map((a) => String(a ?? '').trim()).filter((a) => a !== '')),
];

/**
 * Áreas que precisam aprovar a GMUD.
 * - Emergencial: nenhuma (vai direto ao Comitê).
 * - Sistemas internos: "Áreas impactadas". Sistemas externos: "Áreas afetadas".
 * - Em TODAS as categorias: áreas da matriz "Recursos administrativos" com papel Executor,
 *   Validador ou Observador (somam às impactadas/afetadas; N/A não aprova).
 */
const PAPEIS_QUE_APROVAM = new Set(['executor', 'validador', 'observador']);

/**
 * Áreas marcadas na GMUD (impactadas/afetadas + Executor/Validador/Observador da matriz), de qualquer
 * tipo. Na Emergencial elas não aprovam, mas são AVISADAS por e-mail (sem link).
 */
export function deriveNotificationAreas({ categoria, categoriaData, recursosAdministrativos } = {}) {
  const data = categoriaData && typeof categoriaData === 'object' ? categoriaData : {};
  const base =
    categoria === 'sistemas_internos'
      ? asList(data.areasImpactadas)
      : categoria === 'sistemas_externos'
        ? asList(data.areasAfetadas)
        : [];
  const matriz =
    recursosAdministrativos && typeof recursosAdministrativos === 'object'
      ? Object.entries(recursosAdministrativos)
          .filter(([, papel]) => PAPEIS_QUE_APROVAM.has(papel))
          .map(([area]) => area)
      : [];
  return cleanLabels([...base, ...matriz]);
}

/**
 * Papel de cada área na matriz "Recursos administrativos" (executor, validador ou observador).
 * Área marcada só como impactada/afetada não tem papel (string vazia). Comparação sem caixa/espaços.
 */
export function papelDaArea(recursosAdministrativos, areaLabel) {
  if (!recursosAdministrativos || typeof recursosAdministrativos !== 'object') return '';
  const alvo = String(areaLabel ?? '').trim().toLowerCase();
  if (alvo === '') return '';
  for (const [area, papel] of Object.entries(recursosAdministrativos)) {
    if (String(area).trim().toLowerCase() === alvo && PAPEIS_QUE_APROVAM.has(papel)) return papel;
  }
  return '';
}

export function deriveApprovalAreas(input = {}) {
  // Emergencial vai direto ao Comitê; Pré-aprovada não passa por aprovação nenhuma.
  const tipo = String(input?.tipo ?? '').trim();
  if (tipo === 'Emergencial' || tipo === 'Pré-aprovada') return [];
  return deriveNotificationAreas(input);
}

/** Situação geral das áreas de uma GMUD a partir do status de cada uma. */
export function computeAreasStatus(statuses) {
  const list = asList(statuses);
  if (list.length === 0) return AREA_STATUS.NAO_APLICAVEL;
  if (list.includes(AREA_STATUS.NEGADA)) return AREA_STATUS.NEGADA;
  if (list.every((s) => s === AREA_STATUS.APROVADA)) return AREA_STATUS.APROVADA;
  return AREA_STATUS.PENDENTE;
}

/**
 * Valor aleatório da coluna `token_hash` (chave única de gmud_area_approval_tokens). Até 12/2026 o
 * código ia num link público de aprovação; hoje a decisão é feita dentro da GMUD, com login, e a
 * tabela só guarda quem foi chamado a decidir por cada área.
 */
export function generateApprovalToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashApprovalToken(token) };
}

export function hashApprovalToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/** Link da GMUD na plataforma (vai no e-mail que pede a aprovação da área). */
export function buildGmudUrl(baseUrl, protocol) {
  const base = String(baseUrl ?? '').trim().replace(/\/+$/, '') || 'http://localhost:5173';
  return `${base}/gmud/${protocol}`;
}

/**
 * Link da GMUD pelo Hub Apps (HUB_ONLY ligado: o Splitters não abre fora do Hub). O Hub abre o app
 * embutido já na tela da GMUD: <hub>/app/<id do app>?destino=/gmud/<protocolo>.
 */
export function buildGmudHubUrl(hubUrl, appId, protocol) {
  const hub = String(hubUrl ?? '').trim().replace(/\/+$/, '');
  const id = String(appId ?? '').trim();
  if (hub === '' || id === '') return null;
  return `${hub}/app/${encodeURIComponent(id)}?destino=${encodeURIComponent(`/gmud/${protocol}`)}`;
}

const normalizeEmail = (value) => String(value ?? '').trim().toLowerCase();

/**
 * Quem está logado responde pela área? `emails`: as pessoas chamadas quando a GMUD foi aberta
 * somadas às cadastradas na área hoje (quem entrou depois também decide).
 */
export function podeDecidirPelaArea(emails, email) {
  const alvo = normalizeEmail(email);
  if (alvo === '') return false;
  return asList(emails).some((e) => normalizeEmail(e) === alvo);
}

/** Motivo gravado nas áreas aprovadas junto com o Comitê. */
export const MOTIVO_APROVADA_COM_COMITE = 'Aprovada junto com a aprovação do Comitê';

/**
 * Confere a decisão de uma área. Reprovar exige motivo (mín. 3 caracteres, corta em 500).
 * Devolve `{ decision, motivo }` (motivo nulo na aprovação sem texto) ou lança 400.
 */
export function validarDecisaoArea({ decision, motivo } = {}) {
  if (decision !== AREA_STATUS.APROVADA && decision !== AREA_STATUS.NEGADA) {
    throw Object.assign(new Error('Decisão inválida.'), { statusCode: 400 });
  }
  const texto = String(motivo ?? '').trim();
  // A coluna `motivo` é VARCHAR(500): com as reticências, cabe exatamente.
  const cortado = texto.length > 500 ? `${texto.slice(0, 499)}…` : texto;
  if (decision === AREA_STATUS.NEGADA && cortado.length < 3) {
    throw Object.assign(new Error('Informe o motivo da reprovação.'), { statusCode: 400 });
  }
  return { decision, motivo: cortado || null };
}
