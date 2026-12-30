import express from 'express';
import pkg from 'pg';
import cors from 'cors';
import helmet from 'helmet';
import cron from 'node-cron';
import dotenv from 'dotenv';
import path from 'path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { createMassivaHistoryStore } from './massivaHistoryStore.js';
import { createMassivaConferenciaStore } from './massivaConferenciaStore.js';
import {
  buildConferenciaStatus,
  createConferenciaService,
  startConferenciaScheduler,
} from './lib/massivaConferenciaElleven.js';
import { createMassivaClientConflictsStore } from './massivaClientConflictsStore.js';
import { MAX_CONTRACT_IDS, normalizeContractIds } from './lib/massivaClientConflicts.js';
import { createGmudClientSyncStore } from './gmudClientSyncStore.js';
import { createGmudClientSyncService, startGmudClientSyncScheduler } from './lib/gmudClientSyncService.js';
import { createGmudGatewayClient } from './lib/gmudGatewayClient.js';
import { createGmudClientsSource } from './lib/gmudClientsSource.js';
import { composeClientesTexto, normalizeClientesSemSplitter } from './lib/gmudClientesSemSplitter.js';
import { createClientesEllevenSearch } from './lib/gmudClientesElleven.js';
import { createCorListaSender, createGmudCorListaService, startGmudCorListaScheduler } from './lib/gmudCorListaService.js';
import { isNetworkGmud as isGmudNetwork, readClientSyncConfig as readGmudClientSyncConfig } from './lib/gmudClientSync.js';
import { createEventSuppressedStore } from './eventSuppressedStore.js';
import { isPreAprovada, podeAbrirPreAprovada, MSG_SEM_PERMISSAO_PRE_APROVADA } from './lib/gmudPreAprovada.js';
import { serializeClientesLista } from './lib/gmudClientesLista.js';
import {
  GMUD_OPEN_SQL,
  buildGmudSummarySql,
  gmudSummaryFromRow,
} from './lib/gmudListFilters.js';
import {
  agruparSituacoes,
  buildGmudPainelCountsSql,
  buildGmudPainelWhere,
  buildGmudSolicitantesSql,
  gmudPainelCountsFromRow,
  gmudPainelNeeds,
  parseGmudPainelFilters,
  semanaAtual,
} from './lib/gmudPainelFiltros.js';
import { buildReuniaoSemanal, parseReuniaoSemanalQuery, reagendadasParaFora } from './lib/gmudReuniaoSemanal.js';
import { createEventReinclusionService, startEventReinclusionScheduler } from './lib/eventReinclusionService.js';
import { SYNC_STATUS as GMUD_SYNC_STATUS, brazilNowNaive } from './lib/gmudClientSync.js';
import {
  analyzeStreetReliefContext,
  evaluateReliefForSplitter,
  evaluateReliefForMapMirror,
  fetchOsrmFootDistanceRowMeters,
  hasIntraCondominiumFreePortSibling,
  isCondominiumSplitterTitle,
  normalizeStreetForRelief,
  queryFullOccupancySplitterCandidates,
  querySplitterNeighborsWithOrigin,
  splitterIdentifierMatchSql,
  SPLITTER_MAP_STRAIGHT_RADIUS_METERS,
  STREET_RELIEF_MAX_ROUTE_METERS,
  RELIEF_NEIGHBOR_GEOCODE_MAX,
} from './splitterNeighborRouting.js';
import { buildSplittersFilterContext } from './splittersFilterContext.js';
import {
  extractBlockFromTitle,
  extractFloorFromTitle,
  extractFloorFromComplement,
  extractBlockFromComplement,
  extractCondominiumName,
  isCondominiumTitle,
  isResidenceTitle,
  isAlcapaoTitle,
  normalizeCondoNameForGrouping,
} from './condominiumClassifier.js';
import { aggregateCancellations, aggregateSplitterCancellations, correlateMassivaChurn } from './cancellationsInsights.js';
import { isAutoIspAuthConfigured, getAutoIspToken } from './autoIspAuth.js';
import {
  buildSplitterOperationalScore,
  compareRiskEntries,
} from './splittersOperationalScore.js';
import {
  askPlanningAssistant,
  isPlanningAssistantConfigured,
} from './planningAssistant.js';
import {
  isFirebaseAdminAccessConfigured,
  mintHubFirebaseCustomToken,
  requireAuthenticatedSplittersUser,
  requireIsaAdminAccess,
  requireSplittersAdminAccess,
  requireSplittersPermission,
} from './firebaseAdminAuth.js';
import { hubAppId, hubOnlyActive, hubSsoConfigured, verifyHubLaunchToken } from './hubSso.js';
import { createMassivaAuthGuards } from './lib/massivaAuthGuards.js';
import {
  readIsaPromptConfig,
  resetIsaPromptConfig,
  saveIsaPromptConfig,
} from './isaPromptConfigStore.js';
import { pruneExpiredCacheEntries } from './lib/cacheUtils.js';
import {
  addPlatformSuggestionComment,
  createPlatformSuggestion,
  getPlatformSuggestionsAppId,
  isPlatformSuggestionsReadOnly,
  listPlatformSuggestions,
  updatePlatformSuggestionStatus,
  voteOnPlatformSuggestion,
} from './platformSuggestionsStore.js';
import {
  normalizeMassivaRouteRowTituloPreferido,
  rowMatchesMassivaOltRoute,
} from './splitterTitleOltDerivation.js';
import { formatEscopoRotas, normalizeEscopoRotas, rowMatchesEscopoRotas } from './lib/gmudEscopoRede.js';
import {
  recordUsageEvents,
  summarizeUsage,
} from './usageAnalyticsStore.js';
import {
  createGmudRequest,
  editGmudRequest,
  minDataProgramada,
  getGmudExtrasByProtocols,
  setGmudApproval,
  addMassivaLink,
  removeMassivaLink,
  getMassivaLinks,
  getMassivaLinkCounts,
  listPendingGmuds,
  getPendingGmudCount,
  getGmudApprovalState,
  listScheduledGmuds,
  rescheduleGmud,
  logGmudEvent,
  getGmudEvents,
  getGmudRequest,
  listGmudRequestsCreatedBetween,
  listGmudEventsBetween,
  getLinksWithAffected,
  listRegisteredGmudProtocols,
  listRegisteredGmudProtocolsByTipos,
  listGmudSituacaoRows,
  listGmudsWithWindowBetween,
  listGmudRequestsByProtocols,
  listGmudReagendadaEvents,
  getGmudConfigLists,
  addGmudConfigItem,
  deactivateGmudConfigItem,
  addGmudAttachment,
  listGmudAttachments,
  getGmudAttachment,
  softDeleteGmudAttachment,
  getGmudFlowchart,
  saveGmudFlowchart,
  deleteGmudFlowchart,
  getAllTeamApprovers,
  addTeamApprover,
  getConfigListKey,
  removeTeamApprover,
  resolveAreasWithApprovers,
  ensureGmudCorItem,
  listGmudCorRecipients,
  listGmudsForCorLista,
  getLatestGmudEventsByTypes,
  createAreaApprovals,
  getAreaApprovals,
  decideAreaApprovalAsUser,
  approvePendingAreasWithCommittee,
  listPendingAreaApprovalsFor,
  overrideAreaApproval,
  listGmudUpcomingForHsm,
  getGmudCommittee,
  isGmudCommitteeMember,
  assertGmudCommitteeMember,
  listGmudsForClientSync,
  getGmudLinksByMassivas,
  listGmudsAccessNetworkInWindow,
} from './gmudStore.js';
import {
  assertPodeGerirLista,
  changesCommitteeDecision,
  COMMITTEE_LIST_KEY,
  isGmudAprovadaFinal,
  podeDecidirComoComite,
} from './lib/gmudCommittee.js';
import { aggregatePlatform, aggregateVoalle } from './gmudIndicators.js';
import { validateGmudDateWindow, canEditGmudRequest, safeErrorMessage as _safeErrorMessage } from './gmudValidation.js';
import {
  generateGmudFlowchart,
  assistGmudFlowchart,
  isPlanningAssistantConfigured as isGeminiConfigured,
} from './gmudFlowchartAI.js';
import {
  buildGmudHubUrl,
  buildGmudUrl,
  deriveApprovalAreas,
  papelDaArea,
  deriveNotificationAreas,
} from './lib/gmudAreaApproval.js';
import { buildAreaDenialDescription, cancelGmudInElleven } from './lib/gmudEllevenCancel.js';
import { ehAutorDaGmud, ehSomenteCancelamento, motivoAutorNaoPodeCancelar } from './lib/gmudAutorCancela.js';
import {
  chaveEscopoClientes,
  createCacheCurto,
  createLimitador,
  validarEscopoClientes,
} from './lib/gmudEscopoClientes.js';
import { camposAlterados, motivoSemEdicao, motivoSemReenvio } from './lib/gmudEdicao.js';
import { origemClientesHsm, recebeHsmCorporativo } from './lib/gmudCorporateHsm.js';
import {
  MASSIVA_FINALIZE_MODES,
  cleanupMassivaAffected,
  finalizeMassivaInElleven,
  nowBrazilIsoLike,
  cancelLinkedInfraProtocol,
  cancelLinkedMassivaProtocols,
  retryPendingCascades,
} from './lib/massivaEllevenClose.js';
import {
  buildSplitterConflictMessage,
  canOverrideSplitterConflict,
  groupSplitterConflicts,
  gmudsOnSitePrefixes,
  sitePrefixesFromSplitterLabels,
  normalizeSplitterCodes,
  SPLITTER_LOCK_TTL_SECONDS,
} from './lib/massivaSplitterGuard.js';
import logger, { captureConsole } from './logger.js';
import { ROTA_POR_PPPOE_SQL, parseRotaPorPppoeBody } from './lib/rotaPorPppoe.js';

const { Pool } = pkg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local'), override: true });

// ─── Upload de anexos GMUD ────────────────────────────────────────────────────
// Arquivos ficam em /uploads/gmud/{protocol}/ com nome UUID+extensão.
// O diretório é criado on-demand no handler (não no startup).
const GMUD_UPLOADS_ROOT = path.resolve(
  process.env.GMUD_UPLOADS_DIR || path.join(__dirname, '..', 'uploads', 'gmud'),
);
const GMUD_ALLOWED_MIMETYPES = new Set([
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
]);
const GMUD_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const gmudUpload = multer({
  storage: multer.diskStorage({
    destination(req, _file, cb) {
      const protocol = String(req.params.protocol ?? '').trim();
      if (!/^\d+$/.test(protocol)) return cb(new Error('Protocolo inválido.'));
      const dir = path.join(GMUD_UPLOADS_ROOT, protocol);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename(_req, file, cb) {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${uuidv4()}${ext}`);
    },
  }),
  limits: { fileSize: GMUD_MAX_FILE_BYTES },
  fileFilter(_req, file, cb) {
    cb(null, GMUD_ALLOWED_MIMETYPES.has(file.mimetype));
  },
});
// ─────────────────────────────────────────────────────────────────────────────

if (!String(process.env.REVERSE_GEOCODE_ENDPOINT ?? '').trim()) {
  const viteReverse = String(process.env.VITE_REVERSE_GEOCODE_ENDPOINT ?? '').trim();
  if (viteReverse !== '') {
    process.env.REVERSE_GEOCODE_ENDPOINT = viteReverse;
  }
}

captureConsole();

const app = express();
const port = process.env.PORT || 3001;
const geogridBaseUrl = (
  process.env.GEOGRID_BASE_URL ||
  process.env.VITE_GEOGRID_BASE_URL ||
  ''
).replace(/\/+$/, '');
const geogridApiKey =
  process.env.GEOGRID_API_KEY ||
  process.env.VITE_GEOGRID_API_KEY ||
  '';
const hubBaseUrl = (
  process.env.HUB_BASE_URL ||
  process.env.VITE_HUB_ORIGIN ||
  'https://sebratel-hub.web.app'
).replace(/\/+$/, '');
// Helmet: headers de segurança (X-Frame-Options, HSTS, X-Content-Type-Options, etc.)
// CSP desabilitado: o BFF serve apenas JSON/proxy — quem serve o SPA é o nginx.
app.use(helmet({ contentSecurityPolicy: false }));

// CORS: em produção restringe às origens configuradas; em dev permite qualquer origem.
const allowedOrigins = process.env.CORS_ALLOWED_ORIGINS
  ? process.env.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
  : [];
app.use(
  cors(
    allowedOrigins.length > 0
      ? {
          origin: (origin, callback) => {
            // Requisições sem origin (server-to-server, nginx proxy) são sempre permitidas.
            if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
            callback(Object.assign(new Error('CORS: origin não permitida'), { statusCode: 403 }));
          },
          credentials: true,
        }
      : undefined, // undefined = cors() sem restrição (dev local)
  ),
);

app.use(express.json({ limit: '512kb' }));

const { requireActiveSession, requireMassivaAccess, gatewayCheck } = createMassivaAuthGuards({
  requireUser: requireAuthenticatedSplittersUser,
  requirePermission: requireSplittersPermission,
});

// safeErrorMessage, validateGmudDateWindow e canEditGmudRequest importados de gmudValidation.js
const safeErrorMessage = (error, fallback) => _safeErrorMessage(error, fallback);

// Observabilidade aditiva: um id de correlação por requisição, gerado
// sincronamente (antes de qualquer trabalho assíncrono) e logado como
// 'http_request_start'. Ao final (res.on('finish')), loga 'http_request_finish'
// com o mesmo id, path da rota (quando disponível), status e duração.
// Puramente aditiva — não altera comportamento, resposta ou status code.
// Usuário autenticado só fica disponível aqui se alguma rota já tiver
// anexado req.user/req.splittersUser (hoje `requireAuthenticatedSplittersUser`
// retorna o actor sem anexar a req, então userEmail normalmente virá
// undefined — ver relatório).
app.use((req, res, next) => {
  const id = crypto.randomUUID();
  const startedAt = Date.now();
  req.observabilityRequestId = id;

  logger.debug('http_request_start', {
    id,
    method: req.method,
    path: req.originalUrl,
    timestamp: new Date(startedAt).toISOString(),
    poolStats: getPostgresPoolStats(pool),
  });

  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    const status = res.statusCode;
    const userEmail =
      req.user?.email ||
      req.splittersUser?.email ||
      req.splittersUser?.profile?.email ||
      req.actor?.profile?.email ||
      undefined;
    const meta = {
      id,
      method: req.method,
      path: req.route?.path || req.originalUrl,
      status,
      durationMs,
      userEmail,
    };
    if (status >= 500) {
      logger.error('http_request_finish', meta);
    } else {
      logger.info('http_request_finish', meta);
    }
  });
  next();
});

function normalizeNumericSql(expression) {
  return `NULLIF(REPLACE(REGEXP_REPLACE(TRIM(${expression}::text), '[^0-9,.-]', '', 'g'), ',', '.'), '')::double precision`;
}

function normalizeGeoName(name) {
  return String(name)
    .toUpperCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function geogridProxyGetJson(relativePath) {
  if (!geogridBaseUrl || !geogridApiKey) {
    const missing = [];
    if (!geogridBaseUrl) missing.push('GEOGRID_BASE_URL');
    if (!geogridApiKey) missing.push('GEOGRID_API_KEY');
    throw new Error(`GeoGrid não configurado no backend (${missing.join(', ')})`);
  }

  const rel = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  const startedAt = Date.now();
  logger.debug('geogrid_proxy_get_start', { path: rel });
  const response = await fetch(`${geogridBaseUrl}${rel}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'api-key': geogridApiKey,
    },
  });

  if (!response.ok) {
    const bodyText = await response.text();
    logger.error('geogrid_proxy_get_error', {
      path: rel,
      status: response.status,
      durationMs: Date.now() - startedAt,
    });
    throw new Error(`GeoGrid HTTP ${response.status}: ${bodyText}`);
  }

  logger.debug('geogrid_proxy_get_finish', {
    path: rel,
    status: response.status,
    durationMs: Date.now() - startedAt,
  });
  return response.json();
}

async function hubProxyGet(relativePath, authorizationHeader) {
  const rel = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  const headers = {
    Accept: 'application/json',
  };

  if (authorizationHeader && authorizationHeader.trim() !== '') {
    headers.Authorization = authorizationHeader;
  }

  const startedAt = Date.now();
  logger.debug('hub_proxy_get_start', { path: rel });
  const response = await fetch(`${hubBaseUrl}${rel}`, {
    method: 'GET',
    headers,
  });

  const text = await response.text();
  logger.debug('hub_proxy_get_finish', {
    path: rel,
    status: response.status,
    ok: response.ok,
    durationMs: Date.now() - startedAt,
  });
  return {
    ok: response.ok,
    status: response.status,
    contentType: response.headers.get('content-type') || 'application/json',
    text,
  };
}

// Configuração do Pool de conexões
const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
});

// Pool separado para o banco de monitoramento de ONUs (diagnóstico de sinal).
// As tabelas onu_statuses/onu_infos/gpon_macs/gpon_clients/olts vivem em outro
// servidor PostgreSQL, distinto do banco principal (dbemp00100).
const onuPool = process.env.ONU_DB_HOST
  ? new Pool({
      host: process.env.ONU_DB_HOST,
      port: parseInt(process.env.ONU_DB_PORT || '5432'),
      database: process.env.ONU_DB_NAME,
      user: process.env.ONU_DB_USER,
      password: process.env.ONU_DB_PASSWORD,
      ssl: process.env.ONU_DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
      max: parseInt(process.env.ONU_DB_POOL_MAX || '6'),
      connectionTimeoutMillis: 6000,
      idleTimeoutMillis: 30000,
    })
  : null;

if (onuPool) {
  onuPool.on('error', (err) => {
    console.error('[onu] Erro inesperado no pool PostgreSQL de monitoramento:', err.message);
  });
  onuPool.connect().then((client) => {
    client.release();
    console.log('[onu] Conexão com banco de monitoramento estabelecida com sucesso.');
  }).catch((err) => {
    console.error('[onu] Falha ao conectar no banco de monitoramento ONU:', err.message);
  });
}

if (!onuPool) {
  console.warn(
    '[onu] ONU_DB_HOST não definido — rotas /api/onu-diagnostics responderão 503 até configurar o banco de monitoramento.',
  );
}

// Observabilidade aditiva: snapshot barato e síncrono do pool `pg` usando os
// getters públicos documentados (totalCount/idleCount/waitingCount). Nunca
// lança — se o pool ainda não existir (ex.: onuPool ausente), retorna zeros.
function getPostgresPoolStats(pgPool) {
  if (!pgPool) return { total: 0, inUse: 0, idle: 0, waiting: 0 };
  const total = pgPool.totalCount ?? 0;
  const idle = pgPool.idleCount ?? 0;
  const waiting = pgPool.waitingCount ?? 0;
  return { total, inUse: Math.max(0, total - idle), idle, waiting };
}

// Trunca o SQL só para exibição no log (nunca loga parâmetros — podem conter
// PPPoE/e-mail/etc.). Colapsa espaços para o evento ficar legível/filtrável.
function previewSql(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
}

// Observabilidade aditiva: envolve `pgPool.query` (usado hoje em ~35 pontos
// espalhados por este arquivo, em rotas e funções auxiliares) com log de
// início/fim/erro, sem alterar assinatura, retorno ou comportamento — sempre
// delega para o `query` original e relança qualquer erro. Cobre TODAS as
// chamadas a `pool.query`/`onuPool.query` de uma vez, sem editar cada uma.
//
// 'query_start' é emitido de forma síncrona, antes do await interno, com o id
// de correlação e o snapshot do pool no momento em que a query foi disparada
// — então uma query que trava para sempre aparece no Kibana como um
// 'query_start' sem 'query_finish'/'query_error' correspondente (mesmo id).
function instrumentPgPool(pgPool, poolName) {
  if (!pgPool || typeof pgPool.query !== 'function') return pgPool;
  const originalQuery = pgPool.query.bind(pgPool);

  pgPool.query = (...args) => {
    const id = crypto.randomUUID();
    const startedAt = Date.now();
    const text = typeof args[0] === 'string' ? args[0] : args[0]?.text;

    logger.debug('query_start', {
      id,
      pool: poolName,
      sql: previewSql(text),
      timestamp: new Date(startedAt).toISOString(),
      poolStats: getPostgresPoolStats(pgPool),
      paramCount: args[1]?.length ?? 0,
    });

    const result = originalQuery(...args);

    // Só instrumenta o caminho Promise (todo o código deste arquivo usa
    // `await pool.query(...)` sem callback) — se algum dia um callback for
    // passado, `result` não é uma Promise e devolvemos como veio, sem logar
    // duas vezes nem quebrar o callback.
    if (!result || typeof result.then !== 'function') return result;

    return result.then(
      (value) => {
        logger.debug('query_finish', {
          id,
          pool: poolName,
          sql: previewSql(text),
          durationMs: Date.now() - startedAt,
          ok: true,
          rowCount: value?.rowCount ?? undefined,
          poolStats: getPostgresPoolStats(pgPool),
        });
        return value;
      },
      (error) => {
        logger.error('query_error', {
          id,
          pool: poolName,
          sql: previewSql(text),
          durationMs: Date.now() - startedAt,
          ok: false,
          error: error instanceof Error ? { name: error.name, message: error.message } : error,
        });
        throw error;
      },
    );
  };

  return pgPool;
}

instrumentPgPool(pool, 'postgres_main');
instrumentPgPool(onuPool, 'postgres_onu');

// Log periódico (~7s) do estado dos pools de conexão (Postgres principal,
// Postgres de monitoramento ONU quando configurado, e MySQL do histórico de
// massivas). Puramente aditivo/observacional; unref() garante que o timer não
// mantém o processo vivo nem atrapalha testes.
const poolStatsIntervalHandle = setInterval(() => {
  logger.info('pool_stats', { pool: 'postgres_main', ...getPostgresPoolStats(pool) });
  if (onuPool) {
    logger.info('pool_stats', { pool: 'postgres_onu', ...getPostgresPoolStats(onuPool) });
  }
  if (typeof massivaHistoryStore?.getMysqlPoolStats === 'function') {
    logger.info('pool_stats', { pool: 'mysql_massiva', ...massivaHistoryStore.getMysqlPoolStats() });
  }
}, 7000);
poolStatsIntervalHandle.unref?.();

function isTransientPgError(error) {
  const code = String(error?.code ?? '').toUpperCase();
  const message = String(error?.message ?? '').toLowerCase();
  return (
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === '57P01' ||
    message.includes('connection terminated unexpectedly') ||
    message.includes('terminating connection due to administrator command')
  );
}

async function queryWithTransientRetry(queryText, values = [], options = {}) {
  const retries = Number.isFinite(options.retries) ? Number(options.retries) : 1;
  const delayMs = Number.isFinite(options.delayMs) ? Number(options.delayMs) : 180;
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await pool.query(queryText, values);
    } catch (error) {
      lastError = error;
      const canRetry = attempt < retries && isTransientPgError(error);
      if (!canRetry) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}

function coercePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeAssistantText(value) {
  return String(value ?? '').trim();
}

const EMPTY_ASSISTANT_MASSIVA_STATS = {
  totalTickets: 0,
  openTickets: 0,
  closedTickets: 0,
  affectedClientsTotal: 0,
  latestOpenedAt: null,
};

const EMPTY_ASSISTANT_TREND = {
  label: 'Sem historico',
  currentUsagePercent: 0,
  delta7d: 0,
  delta30d: 0,
  capturedAt: null,
};

async function buildPlanningAssistantContext({ splitterCode, straightRadiusMeters, maxRouteMeters }) {
  /** Alívio e badge "Apoio" do mapa usam 200 m em linha reta; pedidos maiores são limitados aqui. */
  const neighborStraightRadiusMeters = Math.min(
    Math.max(Number(straightRadiusMeters) || SPLITTER_MAP_STRAIGHT_RADIUS_METERS, 1),
    SPLITTER_MAP_STRAIGHT_RADIUS_METERS,
  );
  /** A ISA deve seguir a mesma régua operacional da fila de alívio: até 200 m pela rota. */
  const effectiveMaxRouteMeters = Math.min(Math.max(Number(maxRouteMeters) || 200, 1), 200);

  const context = {
    generatedAt: new Date().toISOString(),
    reliefRule: {
      straightRadiusMeters: neighborStraightRadiusMeters,
      straightRadiusMetersSolicitado:
        Number(straightRadiusMeters) > neighborStraightRadiusMeters
          ? Number(straightRadiusMeters)
          : null,
      maxRouteMeters: effectiveMaxRouteMeters,
      crossStreetMaxRouteMeters: 30,
      sameStreetOnlyForFullRouteLimit: true,
    },
    splitter: null,
    networkContext: null,
    trendSummary: null,
    recentSnapshots: [],
    massivaSummary: null,
    recentMassivaHistory: [],
    operationalPriority: null,
    neighborsSample: [],
    reliefEvaluation: null,
  };

  const normalizedCode = normalizeAssistantText(splitterCode);
  if (normalizedCode === '') return context;

  const splitterResult = await queryWithTransientRetry(
    `
      SELECT DISTINCT ON (base."ID[SPLT.SECUNDARIO]")
        base."ID[SPLT.SECUNDARIO]" AS id,
        base."CÓDIGO[SPLT.SECUNDARIO]" AS code,
        base."SPLT.SECUNDARIO" AS title,
        base."CAPACIDADE[SPLT.SECUNDARIO]" AS "outPorts",
        base."BUSY_COUNT" AS "busyCount",
        base."SPLT.PRIMARIO" AS "primarySplitterTitle",
        base."PORTA[SPLT.PRIMARIO]" AS "primarySplitterPort",
        base."PONTO DE ACESSO CODE" AS "accessPointCode",
        base."PONTO DE ACESSO" AS "accessPointTitle",
        base."CONCENTRADOR_CODE" AS "concentratorCode",
        base."CONCENTRADOR" AS "concentratorTitle",
        base."SLOT[SPLT.SECUNDARIO]" AS slot,
        base."PORTA EXTRAÍDA[SPLT.SECUNDARIO]" AS "ponPort",
        base."RUA[SPLT.SECUNDARIO]" AS street,
        base."BAIRRO[SPLT.SECUNDARIO]" AS neighborhood,
        base."CIDADE[SPLT.SECUNDARIO]" AS city,
        base."TIPO LOCAL" AS "tipoLocal",
        base."NOME CONDOMÍNIO" AS "nomeCondominio",
        base."TEM_CORPORATIVO_SPLITTER" AS "hasCorporateClients"
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE (
        TRIM(base."CÓDIGO[SPLT.SECUNDARIO]"::text) = TRIM($1::text)
        OR TRIM(base."SPLT.SECUNDARIO"::text) = TRIM($1::text)
      )
      ORDER BY base."ID[SPLT.SECUNDARIO]" ASC
      LIMIT 1
    `,
    [normalizedCode],
    { retries: 1, delayMs: 180 },
  );

  const splitterRow = splitterResult.rows?.[0] ?? null;
  if (!splitterRow) {
    context.splitter = {
      code: normalizedCode,
      found: false,
    };
    return context;
  }

  context.splitter = {
    found: true,
    id: Number(splitterRow.id ?? 0),
    code: normalizeAssistantText(splitterRow.code),
    title: normalizeAssistantText(splitterRow.title),
    outPorts: Number(splitterRow.outPorts ?? 0),
    busyCount: Number(splitterRow.busyCount ?? 0),
    street: normalizeAssistantText(splitterRow.street),
    neighborhood: normalizeAssistantText(splitterRow.neighborhood),
    city: normalizeAssistantText(splitterRow.city),
    tipoLocal: normalizeAssistantText(splitterRow.tipoLocal),
    nomeCondominio: normalizeAssistantText(splitterRow.nomeCondominio),
    hasCorporateClients: Boolean(splitterRow.hasCorporateClients),
    isCondominium: isCondominiumSplitterTitle(splitterRow.title),
  };

  context.networkContext = {
    primarySplitterTitle: normalizeAssistantText(splitterRow.primarySplitterTitle),
    primarySplitterPort: Number(splitterRow.primarySplitterPort ?? 0),
    accessPointCode: normalizeAssistantText(splitterRow.accessPointCode),
    accessPointTitle: normalizeAssistantText(splitterRow.accessPointTitle),
    concentratorCode: normalizeAssistantText(splitterRow.concentratorCode),
    concentratorTitle: normalizeAssistantText(splitterRow.concentratorTitle),
    slot: Number(splitterRow.slot ?? 0),
    ponPort: Number(splitterRow.ponPort ?? 0),
  };

  const [
    trendMap,
    massivaStatsMap,
    massivaRollup,
    recentSnapshots,
    recentMassivaHistory,
  ] = await Promise.all([
    massivaHistoryStore.getSplitterTrends([normalizedCode]),
    massivaHistoryStore.getSplitterStats([normalizedCode]),
    massivaHistoryStore.getMassivaPeriodRollup([normalizedCode]),
    massivaHistoryStore.getRecentSplitterSnapshots(normalizedCode, 6),
    massivaHistoryStore.getRecentHistoryBySplitter(normalizedCode, 5),
  ]);

  const massivaStats =
    massivaStatsMap.get(normalizedCode) ?? EMPTY_ASSISTANT_MASSIVA_STATS;
  const trendSummary = trendMap.get(normalizedCode) ?? EMPTY_ASSISTANT_TREND;

  context.trendSummary = trendSummary;
  context.recentSnapshots = recentSnapshots;
  context.massivaSummary = {
    stats: massivaStats,
    rollup: massivaRollup,
  };
  context.recentMassivaHistory = recentMassivaHistory;
  context.operationalPriority = {
    ...buildSplitterOperationalScore(context.splitter, massivaStats),
    massivaStats,
  };

  const reliefAnalysis = await analyzeStreetReliefContext(pool, normalizedCode, {
    straightRadiusMeters: neighborStraightRadiusMeters,
    maxRouteMeters: effectiveMaxRouteMeters,
    reliefGeocodeNeighborMax: RELIEF_NEIGHBOR_GEOCODE_MAX,
  });
  context.reliefEvaluation = {
    hasReliefWithinRoute: Boolean(
      reliefAnalysis.reliefMatch || reliefAnalysis.condominiumRelief,
    ),
    routingOk: Boolean(reliefAnalysis.routingOk),
    straightNeighborsCount: Number(reliefAnalysis.straightNeighborsCount ?? 0),
    condominiumRelief: Boolean(reliefAnalysis.condominiumRelief),
    reliefNeighborCode: reliefAnalysis.reliefMatch
      ? normalizeAssistantText(reliefAnalysis.reliefMatch.code)
      : null,
    reliefNeighborTitle: reliefAnalysis.reliefMatch
      ? normalizeAssistantText(reliefAnalysis.reliefMatch.title)
      : null,
    reliefNeighborRouteMeters:
      reliefAnalysis.reliefMatch?.routeMeters == null
        ? null
        : Math.round(Number(reliefAnalysis.reliefMatch.routeMeters)),
  };

  context.origin = reliefAnalysis.origin;
  context.originStreet = normalizeAssistantText(
    reliefAnalysis.targetStreetDisplay ?? reliefAnalysis.targetStreetNormalized ?? '',
  );
  context.originIsCondominium = Boolean(reliefAnalysis.originIsCondominium);

  if (reliefAnalysis.origin && Array.isArray(reliefAnalysis.analyzedNeighbors)) {
    context.neighborsSample = reliefAnalysis.analyzedNeighbors.slice(0, 8).map((neighbor) => ({
      code: normalizeAssistantText(neighbor.code),
      title: normalizeAssistantText(neighbor.title),
      street: normalizeAssistantText(neighbor.streetDisplay ?? neighbor.street ?? ''),
      outPorts: Number(neighbor.outPorts ?? 0),
      busyCount: Number(neighbor.busyCount ?? 0),
      straightMeters: Number(neighbor.distanceMeters ?? 0),
      routeMeters:
        neighbor.routeMeters == null ? null : Math.round(Number(neighbor.routeMeters)),
      isCondominium: Boolean(neighbor.isCondominium),
      sameStreet: Boolean(neighbor.sameStreet),
    }));
  }

  return context;
}

const massivaHistoryStore = createMassivaHistoryStore({
  host: process.env.MASSIVA_MYSQL_HOST,
  port: process.env.MASSIVA_MYSQL_PORT,
  user: process.env.MASSIVA_MYSQL_USER,
  password: process.env.MASSIVA_MYSQL_PASSWORD,
  database: process.env.MASSIVA_MYSQL_DATABASE,
});

// Conferência com o Elleven: cria no histórico local as massivas que existem no Elleven e faltam aqui.
// Desligada por padrão (MASSIVA_CONFERENCIA_ENABLED=true liga). Ver lib/massivaConferenciaElleven.js.
const massivaConferenciaStore = createMassivaConferenciaStore({
  host: process.env.MASSIVA_MYSQL_HOST,
  port: process.env.MASSIVA_MYSQL_PORT,
  user: process.env.MASSIVA_MYSQL_USER,
  password: process.env.MASSIVA_MYSQL_PASSWORD,
  database: process.env.MASSIVA_MYSQL_DATABASE,
});
/** Grava o desfecho local da cascata: encerramento ou cancelamento, conforme o modo. */
function registerMassivaLocalByMode(input) {
  return input?.mode === MASSIVA_FINALIZE_MODES.ENCERRAR
    ? massivaHistoryStore.registerClose(input)
    : massivaHistoryStore.registerCancel(input);
}

// Nova tentativa das cascatas massiva<->infra que falharam (MBA-1982). Usada pela conferência e pelo endpoint manual.
function retryMassivaCascades(actorName = 'conferencia-elleven') {
  return retryPendingCascades(
    { closedBy: actorName, closedAt: nowBrazilIsoLike() },
    {
      listPending: () => massivaHistoryStore.listCascadePending({ limit: 50 }),
      resolve: (a) => massivaHistoryStore.resolveCascadePending(a),
      fail: (a) => massivaHistoryStore.failCascadePending(a),
      finalize: finalizeMassivaInElleven,
      cleanup: cleanupMassivaAffected,
      registerCancel: registerMassivaLocalByMode,
      getOpenMassivas: (id) => massivaHistoryStore.getOpenMassivasByInfraAssignment(id),
      logger,
    },
  );
}

const massivaConferenciaService = createConferenciaService({
  store: massivaConferenciaStore,
  env: process.env,
  logger,
  // Infra cancelada direto no Elleven: cancela as massivas abertas ligadas a ela.
  onInfraCancelled: ({ infraAssignmentId, infraProtocol, closedAt }) =>
    cancelLinkedMassivaProtocols(
      {
        infraAssignmentId,
        infraProtocol,
        description: 'Infra cancelada no Elleven (conferência).',
        closedBy: 'conferencia-elleven',
        closedAt: closedAt ?? nowBrazilIsoLike(),
      },
      {
        getLinked: (id) => massivaHistoryStore.getOpenMassivasByInfraAssignment(id),
        finalize: finalizeMassivaInElleven,
        cleanup: cleanupMassivaAffected,
        registerCancel: registerMassivaLocalByMode,
        recordPending: (e) => massivaHistoryStore.recordCascadePending(e),
        logger,
      },
    ),
  onRetryPending: () => retryMassivaCascades(),
});

// Só leitura: quais clientes já estão em outro evento aberto (aviso ao abrir nova massiva).
const massivaClientConflictsStore = createMassivaClientConflictsStore({
  host: process.env.MASSIVA_MYSQL_HOST,
  port: process.env.MASSIVA_MYSQL_PORT,
  user: process.env.MASSIVA_MYSQL_USER,
  password: process.env.MASSIVA_MYSQL_PASSWORD,
  database: process.env.MASSIVA_MYSQL_DATABASE,
});

function normalizeMassivaHistorySplitterEntries(entries) {
  const byCode = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    const code = String(entry?.code ?? '').trim();
    if (code === '') continue;
    const label = String(entry?.label ?? '').trim() || code;
    if (!byCode.has(code)) byCode.set(code, { code, label });
  }
  return [...byCode.values()];
}

function normalizeMassivaHistoryResults(results) {
  if (!Array.isArray(results)) return [];
  return results.map((result) => ({
    protocol: result?.protocol ?? null,
    assignmentId: result?.assignmentId ?? null,
    accessPointCode: String(result?.accessPointCode ?? '').trim(),
    title: String(result?.title ?? '').trim(),
    affectedClients: result?.affectedClients ?? null,
  }));
}

async function fetchCurrentSplitterSnapshotRows() {
  const query = `
    SELECT DISTINCT ON (base."CÓDIGO[SPLT.SECUNDARIO]")
      base."CÓDIGO[SPLT.SECUNDARIO]" AS "splitterCode",
      base."SPLT.SECUNDARIO" AS "splitterTitle",
      COALESCE(NULLIF(TRIM(base."PONTO DE ACESSO CODE"), ''), TRIM(base."PONTO DE ACESSO")) AS "accessPointCode",
      base."ATIVO[SPLT.SECUNDARIO]" AS "active",
      COALESCE(base."CAPACIDADE[SPLT.SECUNDARIO]"::int, 0) AS "outPorts",
      COALESCE(base."BUSY_COUNT"::int, 0) AS "busyCount",
      CASE
        WHEN COALESCE(base."CAPACIDADE[SPLT.SECUNDARIO]"::int, 0) > 0
        THEN ROUND((
          COALESCE(base."BUSY_COUNT"::numeric, 0) * 100.0
        ) / NULLIF(base."CAPACIDADE[SPLT.SECUNDARIO]"::int, 0), 2)
        ELSE 0
      END AS "usagePercent",
      NULLIF(TRIM(base."CIDADE[SPLT.SECUNDARIO]"), '') AS "city",
      NULLIF(TRIM(base."RUA[SPLT.SECUNDARIO]"), '') AS "street",
      NULLIF(TRIM(base."TIPO LOCAL"), '') AS "tipoLocal",
      NULLIF(TRIM(base."NOME CONDOMÍNIO"), '') AS "nomeCondominio"
    FROM (${SPLITTERS_BASE_QUERY}) base
    WHERE base."ID[SPLT.SECUNDARIO]" IS NOT NULL
    ORDER BY base."CÓDIGO[SPLT.SECUNDARIO]" ASC, base."PORTA SPLITTER[SPLT.SECUNDARIO]" ASC
  `;

  const result = await pool.query(query);
  return result.rows;
}

const SPLITTERS_BASE_QUERY = `
WITH primary_splitters AS (
    SELECT
        ps.id,
        ps.created::date AS created_date,
        ps.title,
        ps.authentication_access_point_id
    FROM authentication_splitters ps
    WHERE
        ps.active = TRUE
        AND ps.deleted = FALSE
        AND ps.type = 2
),
secondary_splitters AS (
    SELECT
        ss.id,
        ss.active,
        ss.code,
        ss.title,
        ss.created,
        ss.out_ports,
        ss.street,
        ss."number",
        ss.neighborhood,
        ss.city,
        ss.lat,
        ss.lng,
        ss.type,
        ss.network_box_id,
        parts.parts,
        parts.parts_count,
        CASE
            WHEN parts.parts_count >= 3
                 AND parts.parts[parts.parts_count - 2] ~ '^\\d+$'
            THEN parts.parts[parts.parts_count - 2]::int
            ELSE NULL
        END AS slot,
        CASE
            WHEN parts.parts_count >= 2
                 AND parts.parts[parts.parts_count - 1] ~ '^\\d+$'
            THEN parts.parts[parts.parts_count - 1]::int
            ELSE NULL
        END AS porta_extraida,
        CASE
            WHEN ss.title ~* '\\m(RES|COND|ED)\\.' THEN 'CONDOMÍNIO'
            ELSE 'UNIDADE'
        END AS tipo_local,
        CASE
            WHEN ss.title ~* '\\mRES\\.'  THEN TRIM(REGEXP_REPLACE(ss.title, '.*RES\\. ?', '', 'i'))
            WHEN ss.title ~* '\\mCOND\\.' THEN TRIM(REGEXP_REPLACE(ss.title, '.*COND\\. ?', '', 'i'))
            WHEN ss.title ~* '\\mED\\.'   THEN TRIM(REGEXP_REPLACE(ss.title, '.*ED\\. ?', '', 'i'))
            ELSE NULL
        END AS nome_condominio
    FROM authentication_splitters ss
    CROSS JOIN LATERAL (
        SELECT
            string_to_array(ss.title, '-') AS parts,
            array_length(string_to_array(ss.title, '-'), 1) AS parts_count
    ) parts
),
splitter_corporate AS (
    SELECT
        ssp_elem.authentication_splitter_id AS splitter_id,
        BOOL_OR(
            LOWER(TRIM(COALESCE(ins_c.title, ''))) IN (
                'contrato corporativo',
                'contrato corporativo pme'
            )
        ) AS has_corporate
    FROM authentication_splitter_ports ssp_elem
    INNER JOIN authentication_contracts auth_cc ON auth_cc.id = ssp_elem.authentication_contract_id
    INNER JOIN contracts ctr_c ON ctr_c.id = auth_cc.contract_id
    INNER JOIN people cl_c ON cl_c.id = ctr_c.client_id
    LEFT JOIN insignias ins_c ON ins_c.id = cl_c.insignia_id
    WHERE ssp_elem.deleted IS FALSE
    GROUP BY ssp_elem.authentication_splitter_id
),
splitter_busy AS (
    SELECT
        authentication_splitter_id AS splitter_id,
        COUNT(*)::int AS busy_count
    FROM authentication_splitter_ports
    WHERE deleted IS FALSE
      AND busy IS TRUE
    GROUP BY authentication_splitter_id
)
SELECT
    ps.id                             AS "ID[SPLT.PRIMARIO]",
    ps.created_date                   AS "CRIADO EM:[SPLITTER PRIMARIO]",
    ps.title                          AS "SPLT.PRIMARIO",
    psp.port                          AS "PORTA[SPLT.PRIMARIO]",
    ss.active                         AS "ATIVO[SPLT.SECUNDARIO]",
    ss.id                             AS "ID[SPLT.SECUNDARIO]",
    ss.code                           AS "CÓDIGO[SPLT.SECUNDARIO]",
    ss.title                          AS "SPLT.SECUNDARIO",
    ss.created                        AS "CRIADO EM[SPLT.SECUNDARIO]",
    ssp.port                          AS "PORTA SPLITTER[SPLT.SECUNDARIO]",
    ssp."blocked"                     AS "BLOQUEIO",
    ssp.blocked_description           AS "DESCRICAO_PORTA",
    ss.slot                           AS "SLOT[SPLT.SECUNDARIO]",
    ss.porta_extraida                 AS "PORTA EXTRAÍDA[SPLT.SECUNDARIO]",
    concentrator.title                AS "CONCENTRADOR",
    concentrator.code                 AS "CONCENTRADOR_CODE",
    access_point.code                 AS "PONTO DE ACESSO CODE",
    access_point.title                AS "PONTO DE ACESSO",
    site.title                        AS "SITE",
    contract.id                       AS "CONTRATO ID[CLIENTE]",
    contract.v_stage                  AS "ESTAGIO_CONTRATO",
    contract.v_stage                  AS "ETAPA[CONTRATO]",
    contract.v_status                 AS "STATUS_CONTRATO",
    contract.v_status                 AS "STATUS[CONTRATO]",
    auth_contract.id                  AS "ID CONEXAO[CLIENTE]",
    auth_contract.integration_code    AS "CODIGO_INTEGRACAO",
    insig.title                       AS "INSIGNIA_CLIENTE",
    client.id                         AS "ID[CLIENTE]",
    client.id                         AS "ID CLIENTE",
    client.name                       AS "NOME CLIENTE",
    auth_contract.lat                 AS "LATITUDE_CLIENTE",
    auth_contract.lng                 AS "LONGITUDE_CLIENTE",
    auth_contract.user                AS "USUÁRIO[CLIENTE]",
    client.neighborhood               AS "BAIRRO",
    client.street                     AS "RUA",
    client."number"                   AS "NUMERO",
    client.address_complement         AS "ENDERECO COMPLE.",
    client.cell_phone_1               AS "CELULAR",
    client.city                       AS "CIDADE CLIENTE",
    client.state                      AS "UF",
    client.email                      AS "EMAIL",
    (
      LOWER(TRIM(COALESCE(insig.title, ''))) IN (
        'contrato corporativo',
        'contrato corporativo pme'
      )
    ) AS "CORPORATIVO",
    ss.out_ports                      AS "CAPACIDADE[SPLT.SECUNDARIO]",
    COALESCE(
      NULLIF(TRIM(ss.street::text), ''),
      NULLIF(TRIM(nba.street::text), '')
    )                                 AS "RUA[SPLT.SECUNDARIO]",
    ss."number"                       AS "NÚMERO[SPLT.SECUNDARIO]",
    ss.neighborhood                   AS "BAIRRO[SPLT.SECUNDARIO]",
    ss.city                           AS "CIDADE[SPLT.SECUNDARIO]",
    site.city                         AS "CIDADE[SITE]",
    COALESCE(nba.latitude, ss.lat)    AS "LATITUDE[SPLT.SECUNDARIO]",
    COALESCE(nba.longitude, ss.lng)   AS "LONGITUDE[SPLT.SECUNDARIO]",
    nba.latitude                      AS "LATITUDE_CAIXADEREDE",
    nba.longitude                     AS "LONGITUDE_CAIXADEREDE",
    ss.type                           AS "TIPO EQUIPAMENTO[SPLT.SECUNDARIO]",
    ssp.busy                          AS "OCUPADO:[SPLT.SECUNDARIO]",
    nb.title                          AS "CAIXA_DE_REDE",
    ss.tipo_local                     AS "TIPO LOCAL",
    ss.nome_condominio                AS "NOME CONDOMÍNIO",
    COALESCE(scorp.has_corporate, FALSE) AS "TEM_CORPORATIVO_SPLITTER",
    COALESCE(sbusy.busy_count, 0) AS "BUSY_COUNT"
FROM primary_splitters ps
LEFT JOIN authentication_splitter_ports psp
    ON psp.authentication_splitter_id = ps.id
   AND psp.deleted = FALSE
LEFT JOIN secondary_splitters ss
    ON ss.id = psp.children_authentication_splitter_id
LEFT JOIN splitter_corporate scorp
    ON scorp.splitter_id = ss.id
LEFT JOIN splitter_busy sbusy
    ON sbusy.splitter_id = ss.id
LEFT JOIN authentication_splitter_ports ssp
    ON ssp.authentication_splitter_id = ss.id
LEFT JOIN authentication_contracts auth_contract
    ON auth_contract.id = ssp.authentication_contract_id
LEFT JOIN contracts contract
    ON contract.id = auth_contract.contract_id
LEFT JOIN people client
    ON client.id = contract.client_id
LEFT JOIN insignias insig
    ON insig.id = client.insignia_id
LEFT JOIN authentication_access_points access_point
    ON access_point.id = ps.authentication_access_point_id
LEFT JOIN authentication_concentrators concentrator
    ON concentrator.id = access_point.authentication_concentrator_id
LEFT JOIN authentication_sites site
    ON site.id = access_point.authentication_site_id
LEFT JOIN network_boxes nb
    ON nb.id = ss.network_box_id
LEFT JOIN network_box_addresses nba
    ON nba.id = nb.network_box_address_id
`;


/** Data “operacional” no fuso de São Paulo (alinhada à captura diária). */
const DASHBOARD_KPI_TODAY_SQL = `(CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date`;

function buildNetworkStatsSql() {
  return `
      SELECT
        eq.catalog_equipment,
        eq.occupied_ports,
        eq.total_port_capacity,
        eq.equipment_occupancy_green,
        eq.equipment_occupancy_yellow,
        eq.equipment_occupancy_red,
        olts.olt_count
      FROM (
        SELECT
          COUNT(*)::bigint AS catalog_equipment,
          COALESCE(SUM(sub.busy_count), 0)::bigint AS occupied_ports,
          COALESCE(SUM(sub.out_ports), 0)::bigint AS total_port_capacity,
          COUNT(*) FILTER (WHERE sub.occupancy_band = 'green')::bigint AS equipment_occupancy_green,
          COUNT(*) FILTER (WHERE sub.occupancy_band = 'yellow')::bigint AS equipment_occupancy_yellow,
          COUNT(*) FILTER (WHERE sub.occupancy_band = 'red')::bigint AS equipment_occupancy_red
        FROM (
          SELECT
            busy_count,
            out_ports,
            CASE
              WHEN COALESCE(out_ports, 0) <= 0 THEN 'green'
              WHEN busy_count > out_ports THEN 'red'
              WHEN out_ports > 0 AND busy_count = out_ports THEN 'red'
              WHEN (busy_count::numeric * 100 / NULLIF(out_ports, 0)) > 70 THEN 'yellow'
              ELSE 'green'
            END AS occupancy_band
          FROM (
            SELECT DISTINCT ON (base."ID[SPLT.SECUNDARIO]")
              base."ID[SPLT.SECUNDARIO]",
              COALESCE(base."CAPACIDADE[SPLT.SECUNDARIO]"::int, 0) AS out_ports,
              COALESCE(base."BUSY_COUNT"::int, 0) AS busy_count
            FROM (${SPLITTERS_BASE_QUERY}) base
            ORDER BY base."ID[SPLT.SECUNDARIO]" ASC
          ) equip
        ) sub
      ) eq
      CROSS JOIN (
        SELECT COUNT(DISTINCT ac2.code)::bigint AS olt_count
        FROM authentication_concentrators ac2
        WHERE ac2.deleted IS FALSE
          AND ac2.active IS TRUE
          AND ac2.code IS NOT NULL
          AND TRIM(ac2.code) <> ''
      ) olts
    `;
}

function nStats(v) {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
}

/** Variação % vs valor da última captura anterior (arredondada a 1 casa). */
function pctChangeVsBaseline(current, baseline) {
  const c = nStats(current);
  const b = nStats(baseline);
  if (b === 0) return c === 0 ? 0 : 100;
  return Number((((c - b) / b) * 100).toFixed(1));
}

/** Fica false se o Postgres recusar DDL (ex.: réplica / sessão read-only, código 25006). */
let dashboardKpiSnapshotWritesEnabled = true;

function isPostgresReadOnlyError(error) {
  const code = error?.code;
  const msg = String(error?.message ?? '');
  return code === '25006' || /\bread-?only\b/i.test(msg);
}

async function ensureDashboardKpiTable(pgPool) {
  if (!dashboardKpiSnapshotWritesEnabled) return;
  try {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS dashboard_kpi_daily (
        snapshot_date date PRIMARY KEY,
        catalog_equipment bigint NOT NULL DEFAULT 0,
        occupied_ports bigint NOT NULL DEFAULT 0,
        equipment_occupancy_green bigint NOT NULL DEFAULT 0,
        equipment_occupancy_yellow bigint NOT NULL DEFAULT 0,
        equipment_occupancy_red bigint NOT NULL DEFAULT 0,
        olt_count bigint NOT NULL DEFAULT 0,
        massiva_open_count bigint NOT NULL DEFAULT 0,
        massiva_affected_open_sum bigint NOT NULL DEFAULT 0,
        captured_at timestamptz NOT NULL DEFAULT NOW()
      )
    `);
  } catch (error) {
    if (isPostgresReadOnlyError(error)) {
      dashboardKpiSnapshotWritesEnabled = false;
      console.warn(
        '[dashboard-kpi] PostgreSQL só leitura: não é possível criar/gravar dashboard_kpi_daily. ' +
          'O BFF sobe normalmente; tendências % ficam vazias. Use conexão com escrita (primário) para snapshots.',
      );
      return;
    }
    throw error;
  }
}

async function queryCurrentNetworkStatsRow(pgPool) {
  const result = await pgPool.query(buildNetworkStatsSql());
  return result.rows[0];
}

/** Última linha gravada (por dia + horário de captura). Inclui o dia corrente — assim % aparece logo após a 1.ª captura. */
async function fetchLatestDashboardKpiBaseline(pgPool) {
  try {
    const result = await pgPool.query(
      `SELECT *
       FROM dashboard_kpi_daily
       ORDER BY snapshot_date DESC, captured_at DESC
       LIMIT 1`,
    );
    return result.rows[0] ?? null;
  } catch (error) {
    if (error?.code === '42P01') return null;
    throw error;
  }
}

function buildDashboardTrendsPayload(prevRow, statsRow, massivaLive) {
  if (!prevRow) return null;
  return {
    occupied_ports_pct: pctChangeVsBaseline(statsRow.occupied_ports, prevRow.occupied_ports),
    active_splitters_pct: pctChangeVsBaseline(
      statsRow.catalog_equipment,
      prevRow.catalog_equipment,
    ),
    olt_count_pct: pctChangeVsBaseline(statsRow.olt_count, prevRow.olt_count),
    massiva_open_pct: pctChangeVsBaseline(
      massivaLive.openMassivas,
      prevRow.massiva_open_count,
    ),
    massiva_affected_open_pct: pctChangeVsBaseline(
      massivaLive.affectedClientsOpen,
      prevRow.massiva_affected_open_sum,
    ),
  };
}

app.get('/api/olts', async (req, res) => {
  try {
    const accessPointLatSql = normalizeNumericSql('aap.lat');
    const accessPointLngSql = normalizeNumericSql('aap.lng');
    const siteLatSql = normalizeNumericSql('as3.lat');
    const siteLngSql = normalizeNumericSql('as3.lng');

    const query = `
      SELECT DISTINCT ON (ac2.code)
        ac2.id AS "id",
        ac2.code AS "code",
        ac2.title AS "title",
        ac2.server_ip AS "ip",
        ac2.active AS "active",
        COALESCE(aap.slots_number, 0) AS "slotsNumber",
        COALESCE(aap.ports_number, 0) AS "portsNumber",
        COALESCE(aap.ports_first_number, 0) AS "portsFirstNumber",
        COALESCE(aap.integration_code_map, ac2.integration_code) AS "integrationCodeMap",
        COALESCE(aap.postal_code, as3.postal_code) AS "postalCode",
        COALESCE(aap.street, as3.street) AS "street",
        COALESCE(aap.street_number, as3.number) AS "streetNumber",
        COALESCE(aap.neighborhood, as3.neighborhood) AS "neighborhood",
        COALESCE(aap.city, as3.city) AS "city",
        COALESCE(aap.uf, as3.state) AS "uf",
        COALESCE(${accessPointLatSql}, ${siteLatSql}) AS "lat",
        COALESCE(${accessPointLngSql}, ${siteLngSql}) AS "lng"
      FROM authentication_concentrators ac2
      LEFT JOIN authentication_access_points aap
        ON aap.authentication_concentrator_id = ac2.id
        AND aap.deleted IS FALSE
      LEFT JOIN authentication_sites as3
        ON as3.id = COALESCE(aap.authentication_site_id, ac2.authentication_site_id)
        AND as3.deleted IS FALSE
      WHERE
        ac2.deleted IS FALSE
        AND ac2.active IS TRUE
        AND ac2.code IS NOT NULL
        AND TRIM(ac2.code) <> ''
      ORDER BY
        ac2.code ASC,
        CASE
          WHEN ${accessPointLatSql} IS NOT NULL AND ${accessPointLngSql} IS NOT NULL THEN 0
          WHEN ${siteLatSql} IS NOT NULL AND ${siteLngSql} IS NOT NULL THEN 1
          ELSE 2
        END ASC,
        aap.id ASC NULLS LAST
    `;

    const result = await pool.query(query);

    res.json({
      success: true,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (error) {
    console.error('Erro ao listar OLTs:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/splitters/primarios', async (req, res) => {
  try {
    const query = `
      SELECT DISTINCT
        TRIM(base."SPLT.PRIMARIO") AS "title"
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE
        base."SPLT.PRIMARIO" IS NOT NULL
        AND TRIM(base."SPLT.PRIMARIO") <> ''
      ORDER BY "title" ASC
    `;

    const result = await pool.query(query);
    res.json({
      success: true,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (error) {
    console.error('Erro ao listar splitters primários:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/geogrid/equipamentos/:integrationCode/portas', async (req, res) => {
  try {
    const { integrationCode } = req.params;
    const data = await geogridProxyGetJson(
      `/equipamentos/${encodeURIComponent(integrationCode)}/portas`,
    );
    res.json(data);
  } catch (error) {
    console.error('Erro ao consultar portas na GeoGrid:', error);
    res.status(502).json({ success: false, error: error.message });
  }
});

app.get('/api/geogrid/clientes/:idCliente', async (req, res) => {
  try {
    const { idCliente } = req.params;
    const data = await geogridProxyGetJson(
      `/clientes/${encodeURIComponent(idCliente)}`,
    );
    res.json(data);
  } catch (error) {
    console.error('Erro ao consultar cliente na GeoGrid:', error);
    res.status(502).json({ success: false, error: error.message });
  }
});

app.get('/api/geogrid/clientesAtendimentos', async (req, res) => {
  try {
    const nomesParam = Array.isArray(req.query.nomes)
      ? req.query.nomes.join(',')
      : String(req.query.nomes ?? '').trim();

    if (nomesParam === '') {
      return res.status(400).json({
        success: false,
        message: 'Informe ao menos um nome em `nomes`.',
      });
    }

    const pagina = Number.parseInt(String(req.query.pagina ?? '1'), 10);
    const registrosPorPagina = Number.parseInt(
      String(req.query.registrosPorPagina ?? '100'),
      10,
    );

    const params = new URLSearchParams({
      nomes: nomesParam,
      pagina: Number.isFinite(pagina) && pagina > 0 ? String(pagina) : '1',
      registrosPorPagina:
        Number.isFinite(registrosPorPagina) && registrosPorPagina > 0
          ? String(registrosPorPagina)
          : '100',
    });

    const data = await geogridProxyGetJson(
      `/clientesAtendimentos?${params.toString()}`,
    );
    res.json(data);
  } catch (error) {
    console.error('Erro ao consultar clientesAtendimentos na GeoGrid:', error);
    res.status(502).json({ success: false, error: error.message });
  }
});

app.get('/api/hub/session', async (req, res) => {
  try {
    const upstream = await hubProxyGet('/auth/session', req.headers.authorization);
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.contentType);
    res.send(upstream.text);
  } catch (error) {
    console.error('Erro ao consultar sessao no Hub:', error);
    res.status(502).json({ success: false, error: error.message });
  }
});

// ── Entrada pelo Hub Apps (iframe) — ver hubSso.js ───────────────────────────
// Público: a tela precisa saber, antes do login, se o "só pelo Hub" está valendo.
app.get('/api/auth/config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ hubSso: hubSsoConfigured(), hubOnly: hubOnlyActive(), hubAppId: hubSsoConfigured() ? hubAppId() : null });
});

// Troca o token de 5 min do Hub por um token personalizado do Firebase.
app.post('/api/auth/hub', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = verifyHubLaunchToken(req.body?.token);
  if (!result.ok) {
    logger.warn('hub_sso_rejected', { status: result.status, reason: result.error });
    return res.status(result.status).json({ success: false, message: result.error });
  }
  if (!isFirebaseAdminAccessConfigured()) {
    return res.status(503).json({
      success: false,
      message: 'Autenticacao do backend indisponivel: credenciais Firebase Admin ausentes.',
    });
  }
  try {
    const customToken = await mintHubFirebaseCustomToken(result);
    logger.info('hub_sso_accepted', { email: result.email });
    return res.json({ success: true, customToken, email: result.email, name: result.name });
  } catch (error) {
    logger.error('hub_sso_mint_error', { error: { name: error?.name, message: error?.message } });
    return res.status(500).json({
      success: false,
      message: 'Nao foi possivel abrir a sessao a partir do Hub. Tente de novo pelo Hub Apps.',
    });
  }
});

// A tela pergunta, depois do login, se esta sessão pode seguir (HUB_ONLY).
app.get('/api/auth/access', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const actor = await requireAuthenticatedSplittersUser(req);
    return res.json({ success: true, viaHub: actor.identity?.viaHub === true });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      code: error?.code,
      message: error instanceof Error ? error.message : 'Falha ao conferir o acesso.',
    });
  }
});

// Consultada pelo nginx (auth_request) antes de repassar /api/v1/* ao gateway, que só confere o
// Basic Auth injetado pelo próprio nginx e não sabe quem é o usuário.
app.get('/api/auth/gateway-check', gatewayCheck);

/**
 * Executa funções async com limite de concorrência (evita fila sequencial longa no PG/MySQL).
 */
async function runWithConcurrency(taskFns, concurrency) {
  if (taskFns.length === 0) return [];
  const results = new Array(taskFns.length);
  let index = 0;
  async function worker() {
    while (true) {
      const i = index++;
      if (i >= taskFns.length) break;
      results[i] = await taskFns[i]();
    }
  }
  const n = Math.min(Math.max(1, concurrency), taskFns.length);
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}

app.get('/api/splitters/operational-priority', async (req, res) => {
  try {
    const PAGE_SIZE =
      Number.parseInt(process.env.OPERATIONAL_PRIORITY_PAGE_SIZE || '2500', 10) || 2500;
    const PAGE_CONCURRENCY =
      Number.parseInt(process.env.OPERATIONAL_PRIORITY_PAGE_CONCURRENCY || '6', 10) || 6;
    const MASSIVA_CHUNK =
      Number.parseInt(process.env.OPERATIONAL_PRIORITY_MASSIVA_CHUNK || '800', 10) || 800;
    const MASSIVA_CONCURRENCY =
      Number.parseInt(process.env.OPERATIONAL_PRIORITY_MASSIVA_CONCURRENCY || '4', 10) || 4;

    const ctx = buildSplittersFilterContext(req, SPLITTERS_BASE_QUERY);
    const { whereSql, values, statusSql, currentParam } = ctx;

    const countQuery = `
      SELECT COUNT(*) AS total
      FROM (
        SELECT DISTINCT ON (base."ID[SPLT.SECUNDARIO]")
            base.*
        FROM (${SPLITTERS_BASE_QUERY}) base
        ${whereSql}
        ORDER BY base."ID[SPLT.SECUNDARIO]" ASC
      ) detailed
      ${statusSql}
    `;

    const countResult = await pool.query(countQuery, values);
    const totalCount = parseInt(countResult.rows[0].total, 10);

    const dataQuery = `
      SELECT *
      FROM (
        SELECT DISTINCT ON (base."ID[SPLT.SECUNDARIO]")
            base.*
        FROM (${SPLITTERS_BASE_QUERY}) base
        ${whereSql}
        ORDER BY base."ID[SPLT.SECUNDARIO]" ASC
      ) detailed
      ${statusSql}
      ORDER BY detailed."ID[SPLT.SECUNDARIO]" ASC
      LIMIT $${currentParam} OFFSET $${currentParam + 1}
    `;

    const maxPage = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
    const pageTasks = [];
    for (let pageNum = 1; pageNum <= maxPage; pageNum++) {
      const offset = (pageNum - 1) * PAGE_SIZE;
      pageTasks.push(() =>
        pool.query(dataQuery, [...values, PAGE_SIZE, offset]),
      );
    }
    const pageResults = await runWithConcurrency(pageTasks, PAGE_CONCURRENCY);
    const allRows = pageResults.flatMap((r) => r.rows);

    const codes = [
      ...new Set(
        allRows
          .map((r) => String(r['CÓDIGO[SPLT.SECUNDARIO]'] ?? '').trim())
          .filter(Boolean),
      ),
    ];

    const massivaByCode = new Map();
    const massivaTasks = [];
    for (let i = 0; i < codes.length; i += MASSIVA_CHUNK) {
      const slice = codes.slice(i, i + MASSIVA_CHUNK);
      massivaTasks.push(() => massivaHistoryStore.getSplitterStats(slice));
    }
    const massivaChunkResults = await runWithConcurrency(
      massivaTasks,
      MASSIVA_CONCURRENCY,
    );
    for (const batchMap of massivaChunkResults) {
      for (const [k, v] of batchMap.entries()) {
        massivaByCode.set(k, v);
      }
    }

    const emptyMassiva = {
      totalTickets: 0,
      openTickets: 0,
      closedTickets: 0,
      affectedClientsTotal: 0,
      latestOpenedAt: null,
    };

    const scored = allRows.map((row) => {
      const code = String(row['CÓDIGO[SPLT.SECUNDARIO]'] ?? '').trim();
      const outPorts = Number(row['CAPACIDADE[SPLT.SECUNDARIO]'] ?? 0) || 0;
      const busyCount = Number(row['BUSY_COUNT'] ?? 0) || 0;
      const splitter = {
        code,
        title: String(row['SPLT.SECUNDARIO'] ?? ''),
        busyCount,
        outPorts,
      };
      const massivaStats = massivaByCode.get(code) ?? emptyMassiva;
      const operationalScore = buildSplitterOperationalScore(splitter, massivaStats);
      return { splitter, massivaStats, operationalScore };
    });

    scored.sort(compareRiskEntries);
    /** Top 5 por pontuação no universo filtrado (inclui «Estável»), para a fila aparecer mesmo sem massivas no MySQL. */
    const top = scored.slice(0, 5);

    const data = top.map((s) => ({
      splitter: {
        code: s.splitter.code,
        title: s.splitter.title,
        busyCount: s.splitter.busyCount,
        outPorts: s.splitter.outPorts,
      },
      massivaStats: s.massivaStats,
      operationalScore: s.operationalScore,
    }));

    res.json({
      success: true,
      totalCount,
      scannedCount: allRows.length,
      truncated: allRows.length < totalCount,
      massivaSource: massivaHistoryStore.configured ? 'mysql-history' : 'none',
      data,
    });
  } catch (error) {
    console.error('Erro na fila operacional:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao calcular prioridade operacional.',
      error: error.message,
    });
  }
});

app.get('/api/splitters', async (req, res) => {
  try {
    const page = parseInt(req.query.page || '1');
    const limit = parseInt(req.query.limit || '20');
    const offset = (page - 1) * limit;
    const ctx = buildSplittersFilterContext(req, SPLITTERS_BASE_QUERY);
    const { whereSql, values, statusSql, currentParam } = ctx;

    const countQuery = `
      SELECT COUNT(*) AS total
      FROM (
        SELECT DISTINCT ON (base."ID[SPLT.SECUNDARIO]")
            base.*
        FROM (${SPLITTERS_BASE_QUERY}) base
        ${whereSql}
        ORDER BY base."ID[SPLT.SECUNDARIO]" ASC
      ) detailed
      ${statusSql}
    `;

    const dataQuery = `
      SELECT *
      FROM (
        SELECT DISTINCT ON (base."ID[SPLT.SECUNDARIO]")
            base.*
        FROM (${SPLITTERS_BASE_QUERY}) base
        ${whereSql}
        ORDER BY base."ID[SPLT.SECUNDARIO]" ASC
      ) detailed
      ${statusSql}
      ORDER BY detailed."ID[SPLT.SECUNDARIO]" ASC
      LIMIT $${currentParam} OFFSET $${currentParam + 1}
    `;

    const dataParams = [...values, limit, offset];
    const [countResult, result] = await Promise.all([
      pool.query(countQuery, values),
      pool.query(dataQuery, dataParams),
    ]);
    const totalCount = parseInt(countResult.rows[0].total, 10);

    res.json({
      success: true,
      count: result.rowCount,
      totalCount: totalCount,
      page,
      limit,
      data: result.rows
    });
  } catch (error) {
    console.error('Erro ao executar query paginada:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar o banco de dados.',
      error: error.message
    });
  }
});

app.get('/api/splitters/filter-options', async (_req, res) => {
  try {
    const query = `
      SELECT DISTINCT
        NULLIF(TRIM(base."RUA[SPLT.SECUNDARIO]"), '') AS "street",
        NULLIF(TRIM(base."CIDADE[SITE]"), '') AS "city",
        NULLIF(TRIM(base."NOME CONDOMÍNIO"), '') AS "condominium",
        -- Bloco extraído do título do splitter (ex.: "BL A" → "A"); espelha extractBlockFromTitle.
        NULLIF(UPPER((regexp_match(base."SPLT.SECUNDARIO", '\\yBL(?:OCO)?\\s+([A-Z0-9]+)', 'i'))[1]), '') AS "block"
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE base."ID[SPLT.SECUNDARIO]" IS NOT NULL
    `;
    const result = await pool.query(query);

    const streets = new Set();
    const cities = new Set();
    const condominiums = new Set();
    const blocks = new Set();

    for (const row of result.rows) {
      if (row.street) streets.add(String(row.street));
      if (row.city) cities.add(String(row.city));
      if (row.condominium) condominiums.add(String(row.condominium));
      if (row.block) blocks.add(String(row.block));
    }

    const sortPtBr = (a, b) => String(a).localeCompare(String(b), 'pt-BR');
    res.json({
      success: true,
      data: {
        streets: [...streets].sort(sortPtBr),
        cities: [...cities].sort(sortPtBr),
        condominiums: [...condominiums].sort(sortPtBr),
        blocks: [...blocks].sort(sortPtBr),
      },
    });
  } catch (error) {
    console.error('Erro ao listar opcoes de filtros de splitters:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar opções de filtro.',
      error: error.message,
    });
  }
});

app.get('/api/splitters/access-points', async (_req, res) => {
  try {
    const query = `
      SELECT DISTINCT
        COALESCE(NULLIF(TRIM(base."PONTO DE ACESSO CODE"), ''), TRIM(base."PONTO DE ACESSO")) AS "code",
        COALESCE(NULLIF(TRIM(base."PONTO DE ACESSO"), ''), TRIM(base."PONTO DE ACESSO CODE")) AS "title"
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE
        base."ID[SPLT.SECUNDARIO]" IS NOT NULL
        AND COALESCE(NULLIF(TRIM(base."PONTO DE ACESSO CODE"), ''), TRIM(base."PONTO DE ACESSO")) IS NOT NULL
      ORDER BY "title" ASC, "code" ASC
    `;

    const result = await pool.query(query);

    res.json({
      success: true,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (error) {
    console.error('Erro ao listar pontos de acesso para filtros de splitters:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/massiva/routes', requireActiveSession, async (req, res) => {
  try {
    const query = `
      SELECT DISTINCT
        COALESCE(NULLIF(base."PONTO DE ACESSO CODE", ''), base."PONTO DE ACESSO") AS "apCode",
        base."PONTO DE ACESSO" AS "apTitle",
        base."SITE" AS "siteTitle",
        base."CONCENTRADOR" AS "oltTitle",
        base."CONCENTRADOR_CODE" AS "oltCode",
        COALESCE(base."SLOT[SPLT.SECUNDARIO]", 0) AS "slot",
        COALESCE(base."PORTA EXTRAÍDA[SPLT.SECUNDARIO]", base."PORTA[SPLT.PRIMARIO]", 0) AS "port",
        base."CÓDIGO[SPLT.SECUNDARIO]" AS "splitterCode",
        base."SPLT.SECUNDARIO" AS "splitterTitle"
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE
        base."ID[SPLT.SECUNDARIO]" IS NOT NULL
        AND base."CÓDIGO[SPLT.SECUNDARIO]" IS NOT NULL
        AND TRIM(base."CÓDIGO[SPLT.SECUNDARIO]") <> ''
      ORDER BY
        "apCode" ASC,
        "slot" ASC,
        "port" ASC,
        "splitterCode" ASC
    `;

    const result = await pool.query(query);
    const data = result.rows.map((row) => normalizeMassivaRouteRowTituloPreferido(row));

    res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error('Erro ao listar rotas para Massiva:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Filtro opcional por AP / códigos de splitter.
 * Slot/porta na rota seguem a nomenclatura do título (`…-slot-porta/…`); o pareamento com linhas
 * do catálogo faz-se em memória via `rowMatchesMassivaOltRoute` (mesma regra do detalhe splitter).
 */
function buildMassivaConnectionsWhere({ apCode, apCodes, splitterCodes } = {}) {
  const values = [];
  const where = ['base."ID CONEXAO[CLIENTE]" IS NOT NULL'];
  let p = 1;

  // apCodes (array) tem precedência sobre apCode (string)
  const apArr = Array.isArray(apCodes)
    ? apCodes.map((c) => String(c ?? '').trim()).filter((c) => c !== '')
    : [];
  const singleAp = String(apCode ?? '').trim();

  if (apArr.length > 0) {
    where.push(
      `COALESCE(NULLIF(base."PONTO DE ACESSO CODE", ''), base."PONTO DE ACESSO") = ANY($${p})`,
    );
    values.push(apArr);
    p += 1;
  } else if (singleAp !== '') {
    where.push(
      `COALESCE(NULLIF(base."PONTO DE ACESSO CODE", ''), base."PONTO DE ACESSO") = $${p}`,
    );
    values.push(singleAp);
    p += 1;
  }

  const clean = Array.isArray(splitterCodes)
    ? splitterCodes.map((v) => String(v ?? '').trim()).filter((v) => v !== '')
    : [];
  if (clean.length > 0) {
    where.push(`base."CÓDIGO[SPLT.SECUNDARIO]" = ANY($${p})`);
    values.push(clean);
  }

  return { where, values };
}

function pickMassivaRowStrForDedupe(row, keys) {
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(row, k) && row[k] != null) {
      const t = String(row[k]).trim();
      if (t !== '') return t;
    }
  }
  return '';
}

function massivaRowDedupeKey(row) {
  const id = pickMassivaRowStrForDedupe(row, ['ID CONEXAO[CLIENTE]']);
  const code = pickMassivaRowStrForDedupe(row, ['CÓDIGO[SPLT.SECUNDARIO]']);
  const splitterPort = pickMassivaRowStrForDedupe(row, ['PORTA SPLITTER[SPLT.SECUNDARIO]']);
  return `${id}|${code}|${splitterPort}`;
}

function massivaConnectionsSelectQuery(where) {
  return `
    SELECT base.*
    FROM (${SPLITTERS_BASE_QUERY}) base
    WHERE ${where.join(' AND ')}
    ORDER BY
      base."ID[SPLT.SECUNDARIO]" ASC,
      base."PORTA SPLITTER[SPLT.SECUNDARIO]" ASC
  `;
}

/** Sem ORDER BY — mais rápido para contagem/amostra no batch-summary. */
function massivaConnectionsSummaryQuery(where) {
  return `
    SELECT base.*
    FROM (${SPLITTERS_BASE_QUERY}) base
    WHERE ${where.join(' AND ')}
  `;
}

app.get('/api/massiva/connections', requireMassivaAccess, async (req, res) => {
  try {
    const apCode = String(req.query.apCode ?? '').trim();
    const slotRaw = String(req.query.slot ?? '').trim();
    const portRaw = String(req.query.port ?? '').trim();
    const splitterCodesRaw = String(req.query.splitterCodes ?? '').trim();

    const slot = slotRaw === '' ? null : slotRaw;
    const port = portRaw === '' ? null : portRaw;
    const splitterCodes = splitterCodesRaw
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v !== '');

    const slotN =
      slot == null ? null : Number.parseInt(String(slot).trim(), 10);
    const portN =
      port == null ? null : Number.parseInt(String(port).trim(), 10);
    const slotPortFilter =
      slotN != null && portN != null && Number.isFinite(slotN) && Number.isFinite(portN);

    const { where, values } = buildMassivaConnectionsWhere({
      apCode: apCode || undefined,
      splitterCodes: splitterCodes.length > 0 ? splitterCodes : undefined,
    });

    const result = await queryWithTransientRetry(massivaConnectionsSelectQuery(where), values, {
      retries: 1,
      delayMs: 180,
    });
    let rows = result.rows;
    if (slotPortFilter) {
      rows = rows.filter((row) => rowMatchesMassivaOltRoute(slotN, portN, row));
    }
    res.json({
      success: true,
      count: rows.length,
      data: rows,
    });
  } catch (error) {
    console.error('Erro ao listar conexões para Massiva:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Normaliza código/título de splitter para match tolerante a caixa/acentos/pontuação
// (paridade EXATA com `filterConnectionsBySplitterCode` no frontend).
function canonicalSplitterToken(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

// A linha pertence a algum dos códigos de splitter selecionados? Set vazio = sem restrição.
function rowMatchesAnySplitterCode(row, canonicalCodes) {
  if (!canonicalCodes || canonicalCodes.size === 0) return true;
  const code = canonicalSplitterToken(
    row['CÓDIGO[SPLT.SECUNDARIO]'] ?? row['CÃ“DIGO[SPLT.SECUNDARIO]'],
  );
  if (code !== '' && canonicalCodes.has(code)) return true;
  const title = canonicalSplitterToken(row['SPLT.SECUNDARIO']);
  return title !== '' && canonicalCodes.has(title);
}

// Agrupa rotas por AP+slot+porta acumulando os splitterCodes (canônicos). Se alguma rota do
// mesmo (AP,slot,porta) vier sem códigos, marca `all=true` (PON inteira, sem filtro de splitter).
function buildMassivaRouteFilterMap(routes) {
  const map = new Map();
  const invalidIndexes = [];
  for (const [routeIndex, r] of routes.entries()) {
    const apCode = String(r?.apCode ?? r?.apId ?? '').trim();
    const slot = Number.parseInt(String(r?.slot ?? r?.slotOlt ?? ''), 10);
    const rawPort = r?.port ?? r?.porta ?? r?.portOlt;
    const port = Number.parseInt(String(rawPort ?? ''), 10);
    if (apCode === '' || !Number.isFinite(slot) || !Number.isFinite(port)) {
      invalidIndexes.push(routeIndex);
      continue;
    }
    const key = `${apCode}|${slot}|${port}`;
    let entry = map.get(key);
    if (!entry) {
      entry = { apCode, slot, port, codes: new Set(), all: false };
      map.set(key, entry);
    }
    const codes = Array.isArray(r?.splitterCodes)
      ? r.splitterCodes.map((c) => canonicalSplitterToken(c)).filter((c) => c !== '')
      : [];
    if (codes.length === 0) entry.all = true;
    else for (const c of codes) entry.codes.add(c);
  }
  return { entries: [...map.values()], invalidIndexes };
}

/**
 * POST /api/splitters/rotas-por-pppoe  — Body: { "pppoes": ["user1", "user2@dominio", ...] } (máx. 500)
 * Mesma lógica do splitters-service: só topologia (sem dados do cliente); PPPoE sem rota não aparece.
 */
app.post('/api/splitters/rotas-por-pppoe', async (req, res) => {
  try {
    const parsed = parseRotaPorPppoeBody(req.body);
    if (!parsed.ok) {
      return res.status(400).json({ success: false, error: parsed.error });
    }
    if (parsed.keys.length === 0) {
      return res.json({ success: true, count: 0, data: [] });
    }

    const result = await queryWithTransientRetry(ROTA_POR_PPPOE_SQL, [parsed.keys], {
      retries: 1,
      delayMs: 180,
    });
    // Só contagens no log: PPPoE identifica cliente.
    logger.info('rotas_por_pppoe', { chaves: parsed.keys.length, rotas: result.rows.length });
    return res.json({ success: true, count: result.rows.length, data: result.rows });
  } catch (error) {
    console.error('Erro ao resolver rotas por PPPoE:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/massiva/connections/batch', requireMassivaAccess, async (req, res) => {
  try {
    if (!Array.isArray(req.body?.routes)) {
      return res
        .status(400)
        .json({ success: false, error: 'Body deve incluir "routes" (array de rotas).' });
    }

    const routes = req.body.routes;
    if (routes.length === 0) {
      return res.json({ success: true, count: 0, data: [] });
    }
    // Filtro em memória (não no SQL): AP+slot+porta e, quando a rota traz `splitterCodes`,
    // também o splitter — normalizado (caixa/acentos/pontuação), igual ao pipeline do client.
    // O `= ANY(códigos)` no Postgres é exato e zerava o preview; por isso o match canônico aqui.
    const { entries: routeEntries, invalidIndexes } = buildMassivaRouteFilterMap(routes);

    if (routeEntries.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Nenhuma rota válida recebida no lote.',
        invalidRouteIndexes: invalidIndexes,
      });
    }

    const merged = [];
    const seenKeys = new Set();

    // O SQL filtra apenas por apCode (slot/porta/splitter em memória). Rotas do mesmo AP
    // compartilham a MESMA query — agrupamos por AP e consultamos UMA vez por AP (evita N
    // queries idênticas e timeout em massivas com muitas PONs do mesmo AP). Cada (slot,porta)
    // carrega os splitterCodes selecionados para o filtro em memória.
    const slotPortsByAp = new Map();
    for (const route of routeEntries) {
      const list = slotPortsByAp.get(route.apCode) ?? [];
      list.push({ slot: route.slot, port: route.port, codes: route.codes, all: route.all });
      slotPortsByAp.set(route.apCode, list);
    }
    const apEntries = Array.from(slotPortsByAp.entries());

    const chunkSizeRaw = Number.parseInt(
      String(process.env.MASSIVA_BATCH_ROUTE_CHUNK_SIZE ?? '80'),
      10,
    );
    const chunkSize =
      Number.isFinite(chunkSizeRaw) && chunkSizeRaw > 0 ? chunkSizeRaw : 80;
    let chunksProcessed = 0;

    for (let index = 0; index < apEntries.length; index += chunkSize) {
      const chunk = apEntries.slice(index, index + chunkSize);
      chunksProcessed += 1;

      const chunkResults = await Promise.all(
        chunk.map(async ([apCode, slotPorts]) => {
          const { where, values } = buildMassivaConnectionsWhere({ apCode });
          const result = await queryWithTransientRetry(
            massivaConnectionsSelectQuery(where),
            values,
            {
              retries: 1,
              delayMs: 180,
            },
          );
          return {
            rows: result.rows.filter((row) =>
              slotPorts.some((sp) =>
                rowMatchesMassivaOltRoute(sp.slot, sp.port, row) &&
                (sp.all || rowMatchesAnySplitterCode(row, sp.codes)),
              ),
            ),
          };
        }),
      );

      for (const pack of chunkResults) {
        for (const row of pack.rows) {
          const dk = massivaRowDedupeKey(row);
          if (seenKeys.has(dk)) continue;
          seenKeys.add(dk);
          merged.push(row);
        }
      }
    }
    res.json({
      success: true,
      count: merged.length,
      data: merged,
      ignoredInvalidRoutes: invalidIndexes.length,
      invalidRouteIndexes: invalidIndexes,
      totalRoutesReceived: routes.length,
      uniqueRoutesProcessed: routeEntries.length,
      uniqueApsProcessed: apEntries.length,
      chunkSize,
      chunksProcessed,
    });
  } catch (error) {
    console.error('Erro ao listar conexões (batch) para Massiva:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/massiva/connections/batch-summary', requireMassivaAccess, async (req, res) => {
  try {
    if (!Array.isArray(req.body?.routes)) {
      return res
        .status(400)
        .json({ success: false, error: 'Body deve incluir "routes" (array de rotas).' });
    }

    const routes = req.body.routes;
    if (routes.length === 0) {
      return res.json({
        success: true,
        counts: { total: 0, pppoe: 0, corporate: 0, uniqueAuthIds: 0 },
        sample: [],
      });
    }

    const { entries: uniqueRoutes, invalidIndexes } = buildMassivaRouteFilterMap(routes);

    if (uniqueRoutes.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Nenhuma rota válida recebida no lote.',
        invalidRouteIndexes: invalidIndexes,
      });
    }

    // Uma única query para todos os APs do lote — CTEs pesados rodam uma só vez
    const apCodes = [...new Set(uniqueRoutes.map((r) => r.apCode))];
    const { where, values } = buildMassivaConnectionsWhere({ apCodes });
    const result = await queryWithTransientRetry(
      massivaConnectionsSummaryQuery(where),
      values,
      { retries: 1, delayMs: 180 },
    );

    // Filtra em memória: cada linha deve corresponder a alguma rota (apCode + slot/porta)
    const merged = [];
    const seenKeys = new Set();
    for (const row of result.rows) {
      const rowAp = String(
        row['PONTO DE ACESSO CODE'] || row['PONTO DE ACESSO'] || '',
      ).trim();
      const matches = uniqueRoutes.some(
        (route) =>
          route.apCode === rowAp &&
          rowMatchesMassivaOltRoute(route.slot, route.port, row) &&
          (route.all || rowMatchesAnySplitterCode(row, route.codes)),
      );
      if (!matches) continue;
      const dk = massivaRowDedupeKey(row);
      if (seenKeys.has(dk)) continue;
      seenKeys.add(dk);
      merged.push(row);
    }

    // Aggregate server-side — never transfer all rows to the client
    const CORPORATE_KEYS = [
      'CORPORATIVO', 'CLIENTE CORPORATIVO', 'FL_CORPORATIVO', 'IS_CORPORATE', 'corporativo',
    ];
    const seenPppoes = new Set();
    const seenAuthIds = new Set();
    let corporate = 0;

    for (const row of merged) {
      const authId = row['ID CONEXAO[CLIENTE]'];
      if (authId != null) {
        const s = String(authId).trim();
        if (s !== '') seenAuthIds.add(s);
      }
      const user = String(
        row['USUARIO[CLIENTE]'] ?? row['USUÁRIO[CLIENTE]'] ?? '',
      ).trim().toLowerCase();
      if (user !== '') seenPppoes.add(user);

      for (const key of CORPORATE_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(row, key)) continue;
        const v = row[key];
        if (v === undefined || v === null) continue;
        let isCorp = false;
        if (v === true) isCorp = true;
        else if (v !== false) {
          if (typeof v === 'number') isCorp = v === 1;
          else {
            const t = String(v).trim().toLowerCase();
            isCorp = t === '1' || t === 'true' || t === 't' || t === 's' || t === 'sim' || t === 'y' || t === 'yes';
          }
        }
        if (isCorp) corporate += 1;
        break;
      }
    }

    res.json({
      success: true,
      counts: {
        total: merged.length,
        pppoe: seenPppoes.size,
        corporate,
        uniqueAuthIds: seenAuthIds.size,
      },
      sample: merged.slice(0, 50),
    });
  } catch (error) {
    console.error('Erro ao sumarizar conexões (batch-summary) para Massiva:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Quais destes contratos já fazem parte de OUTRO evento aberto? Não bloqueia nada: o front avisa o
// operador e deixa esses clientes de fora do novo evento (um cliente não entra em dois eventos).
app.post('/api/massiva/clientes-em-evento', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    const requested = req.body?.contractIds;
    if (Array.isArray(requested) && requested.length > MAX_CONTRACT_IDS) {
      return res.status(400).json({ success: false, message: `Máximo de ${MAX_CONTRACT_IDS} contratos por consulta.` });
    }
    const contractIds = normalizeContractIds(requested);
    if (contractIds.length === 0) {
      return res.json({ success: true, data: { events: [], contractIds: [] } });
    }
    const data = await massivaClientConflictsStore.findOpenEventConflicts(contractIds);
    return res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao consultar clientes em outro evento.',
    });
  }
});

// ---------------------------------------------------------------------------
// Trava por splitter/CTO/PON (MBA-1979). Chamada pelo front ANTES de abrir no Elleven:
//  - bloqueia (409) se já há massiva aberta no mesmo splitter ou se outra abertura está reservando-o;
//  - o conflito com massiva é liberado com relato (registrado em log); com GMUD em execução, só por admin;
//  - reserva os splitters no banco por alguns minutos (chave única), liberada ao fim da abertura.
// Sem MySQL de massivas configurado, não bloqueia (devolve skipped).
// ---------------------------------------------------------------------------
/** Massivas abertas nos mesmos splitters e GMUDs de rede de acesso em execução no mesmo site. Somente leitura. */
async function findSplitterGuardConflicts({ codes, labels }) {
  const conflicts = groupSplitterConflicts(await massivaHistoryStore.findOpenSplitterConflicts({ splitterCodes: codes }));
  // GMUD de rede de acesso em execução agora no mesmo site (prefixo do rótulo do splitter x POP/Site da GMUD).
  let gmudConflicts = [];
  const prefixes = sitePrefixesFromSplitterLabels(labels);
  if (prefixes.length > 0) {
    try {
      gmudConflicts = gmudsOnSitePrefixes(await listGmudsAccessNetworkInWindow(brazilNowNaive()), prefixes);
    } catch (gmudError) {
      logger.warn('[massiva-splitter-guard] Falha ao consultar GMUDs em execução; seguindo sem essa regra.', { error: gmudError?.message });
    }
  }
  return { conflicts, gmudConflicts };
}

// Prévia da trava para a tela avisar ANTES do clique em "Abrir massiva". Não reserva nem bloqueia nada.
app.post('/api/massiva/splitter-guard/check', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    const codes = normalizeSplitterCodes(req.body?.splitterCodes);
    if (!massivaHistoryStore.configured || codes.length === 0) {
      return res.json({ success: true, data: { conflicts: [], gmudConflicts: [], canOverride: false } });
    }
    const perms = actor?.profile?.permissions ?? actor?.permissions ?? {};
    const found = await findSplitterGuardConflicts({ codes, labels: req.body?.splitterLabels });
    return res.json({ success: true, data: { ...found, canOverride: perms.isAdmin === true } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao consultar os splitters.'),
    });
  }
});

app.post('/api/massiva/splitter-guard/reserve', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    const codes = normalizeSplitterCodes(req.body?.splitterCodes);
    if (!massivaHistoryStore.configured || codes.length === 0) {
      return res.json({ success: true, data: { skipped: true, token: null } });
    }
    const perms = actor?.profile?.permissions ?? actor?.permissions ?? {};
    const { conflicts, gmudConflicts } = await findSplitterGuardConflicts({ codes, labels: req.body?.splitterLabels });
    const override = canOverrideSplitterConflict({
      isAdmin: perms.isAdmin === true,
      override: req.body?.override === true,
      justification: req.body?.justification,
      hasGmudConflict: gmudConflicts.length > 0,
    });
    if ((conflicts.length > 0 || gmudConflicts.length > 0) && !override) {
      return res.status(409).json({
        success: false,
        code: 'splitter_conflict',
        message: buildSplitterConflictMessage(conflicts, [], gmudConflicts),
        data: { conflicts, gmudConflicts, canOverride: perms.isAdmin === true },
      });
    }

    const token = crypto.randomUUID();
    const locks = await massivaHistoryStore.acquireSplitterLocks({
      splitterCodes: codes,
      token,
      ownerEmail: gmudActorEmail(actor),
      ttlSeconds: SPLITTER_LOCK_TTL_SECONDS,
    });
    if (!locks.ok) {
      return res.status(409).json({
        success: false,
        code: 'splitter_locked',
        message: buildSplitterConflictMessage([], locks.held),
        data: { held: locks.held },
      });
    }
    if (conflicts.length > 0 || gmudConflicts.length > 0) {
      logger.warn('[massiva-splitter-guard] Conflito de splitter liberado.', {
        gmudProtocols: gmudConflicts.map((g) => g.protocol),
        by: gmudActorEmail(actor),
        justification: String(req.body?.justification ?? '').trim(),
        conflictProtocols: conflicts.map((c) => c.protocol),
        splitterCodes: codes,
      });
    }
    return res.json({ success: true, data: { token, overridden: conflicts.length > 0 || gmudConflicts.length > 0 } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao reservar os splitters.'),
    });
  }
});

// Cascatas massiva<->infra que falharam e aguardam nova tentativa (MBA-1982).
app.get('/api/massiva/cascade/pending', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    const data = await massivaHistoryStore.listCascadePending({ limit: 100 });
    res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    res.status(Number.isFinite(statusCode) ? statusCode : 500).json({ success: false, message: safeErrorMessage(error, 'Falha ao listar as cascatas pendentes.') });
  }
});

app.post('/api/massiva/cascade/retry', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    const data = await retryMassivaCascades(gmudActorName(actor));
    res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    res.status(Number.isFinite(statusCode) ? statusCode : 500).json({ success: false, message: safeErrorMessage(error, 'Falha ao reprocessar as cascatas.') });
  }
});

// Auditoria (leitura): splitters com mais de uma massiva aberta ao mesmo tempo.
app.get('/api/massiva/splitter-guard/audit', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    const data = await massivaHistoryStore.auditSplitterDuplicates();
    res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    res.status(Number.isFinite(statusCode) ? statusCode : 500).json({ success: false, message: safeErrorMessage(error, 'Falha na auditoria de splitters.') });
  }
});

app.post('/api/massiva/splitter-guard/release', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    const token = String(req.body?.token ?? '').trim();
    if (token === '') return res.json({ success: true, data: { released: 0 } });
    const result = await massivaHistoryStore.releaseSplitterLocks({ token });
    return res.json({ success: true, data: { released: result.released } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao liberar os splitters.'),
    });
  }
});

app.post('/api/massiva/history/open', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        message: 'Histórico local de massivas não configurado no MySQL.',
      });
    }

    const payload = {
      operatorEmail: String(req.body?.operatorEmail ?? '').trim(),
      title: String(req.body?.title ?? '').trim(),
      splitterEntries: normalizeMassivaHistorySplitterEntries(req.body?.splitterEntries),
      results: normalizeMassivaHistoryResults(req.body?.results),
      affectedClients: req.body?.affectedClients ?? 0,
      expectedCloseAt: req.body?.expectedCloseAt ?? null,
      eventIdentifiedAt: req.body?.eventIdentifiedAt ?? null,
      openedAt: req.body?.openedAt ?? null,
      autoClosedWithoutClients: req.body?.autoClosedWithoutClients === true,
      closeDescription: String(req.body?.closeDescription ?? '').trim(),
      closedAt: req.body?.closedAt ?? null,
      tipoIncidente: req.body?.tipoIncidente ?? null,
      impacto: req.body?.impacto ?? null,
      area: req.body?.area ?? null,
      tecnologia: req.body?.tecnologia ?? null,
      classificacao: req.body?.classificacao ?? null,
      cnl: req.body?.cnl ?? null,
      eventStartAt: req.body?.eventStartAt ?? null,
      infraProtocol: req.body?.infraProtocol ?? null,
      infraAssignmentId: req.body?.infraAssignmentId ?? null,
      identifiedBy: req.body?.identifiedBy ?? null,
      // Linha completa (gravação final) por padrão; `false` só na gravação antecipada de 1 AP.
      complete: req.body?.complete !== false,
    };

    const result = await massivaHistoryStore.registerOpenBatch(payload);
    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Erro ao registrar histórico local de abertura de massiva:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao registrar histórico local de abertura de massiva.',
      error: error.message,
    });
  }
});

// ---------------------------------------------------------------------------
// Massiva — gravação antecipada chamada pelo GATEWAY (server-to-server), logo após o
// Elleven confirmar a abertura do protocolo — independente do navegador do operador.
// Fecha a janela que a gravação antecipada do front (openMassivaFromContext.ts) não cobre:
// queda/timeout durante o próprio POST de abertura, antes de o navegador processar a
// resposta. Protegido por segredo compartilhado (não é sessão de usuário — quem chama é o
// gateway Java, não um browser logado). Resposta ao item 2 da revisão da PR #45.
// Sempre complete:false e best-effort nos campos: a gravação do front (early + final)
// continua rodando normalmente depois e enriquece/fecha a mesma linha via upsert.
// ---------------------------------------------------------------------------
app.post('/api/internal/massiva/history/open', async (req, res) => {
  try {
    const secret = (process.env.MASSIVA_GATEWAY_INTERNAL_SECRET ?? '').trim();
    const provided = (req.headers['x-internal-secret'] ?? '').trim();
    if (!secret || !provided || provided !== secret) {
      return res.status(401).json({ success: false, message: 'Não autorizado.' });
    }

    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        message: 'Histórico local de massivas não configurado no MySQL.',
      });
    }

    const payload = {
      operatorEmail: String(req.body?.operatorEmail ?? '').trim(),
      title: String(req.body?.title ?? '').trim(),
      splitterEntries: [],
      results: normalizeMassivaHistoryResults(req.body?.results),
      affectedClients: req.body?.affectedClients ?? 0,
      openedAt: req.body?.openedAt ?? null,
      identifiedBy: req.body?.identifiedBy ?? null,
      complete: false,
    };

    const result = await massivaHistoryStore.registerOpenBatch(payload);
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('Erro ao registrar histórico local (gravação do gateway):', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao registrar histórico local da abertura (gateway).',
      error: error.message,
    });
  }
});

app.post('/api/massiva/history/close', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        message: 'Histórico local de massivas não configurado no MySQL.',
      });
    }

    const result = await massivaHistoryStore.registerClose({
      protocol: req.body?.protocol ?? null,
      assignmentId: req.body?.assignmentId ?? null,
      closeDescription: String(req.body?.closeDescription ?? '').trim(),
      closedAt: req.body?.closedAt ?? null,
      closedBy: String(req.body?.closedBy ?? '').trim(),
      tipoIncidente: req.body?.tipoIncidente ?? null,
      impacto: req.body?.impacto ?? null,
      area: req.body?.area ?? null,
      tecnologia: req.body?.tecnologia ?? null,
      classificacao: req.body?.classificacao ?? null,
      cnl: req.body?.cnl ?? null,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Erro ao registrar encerramento local de massiva:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao registrar encerramento local de massiva.',
      error: error.message,
    });
  }
});

app.post('/api/massiva/history/cancel', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        message: 'Histórico local de massivas não configurado no MySQL.',
      });
    }

    const result = await massivaHistoryStore.registerCancel({
      protocol: req.body?.protocol ?? null,
      assignmentId: req.body?.assignmentId ?? null,
      closeDescription: String(req.body?.closeDescription ?? '').trim(),
      closedAt: req.body?.closedAt ?? null,
      closedBy: String(req.body?.closedBy ?? '').trim(),
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Erro ao registrar cancelamento local de massiva:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao registrar cancelamento local de massiva.',
      error: error.message,
    });
  }
});

// Manutenção pós-encerramento: reclassifica um protocolo JÁ ENCERRADO (sem tocar na
// Voalle e sem alterar closed_at/close_description/closed_by). Qualquer atendente pode usar;
// só guarda o último editor (classification_updated_by/at) — sem histórico completo.
app.post('/api/massiva/history/update-classification', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        message: 'Histórico local de massivas não configurado no MySQL.',
      });
    }

    const result = await massivaHistoryStore.updateClassification({
      protocol: req.body?.protocol ?? null,
      assignmentId: req.body?.assignmentId ?? null,
      updatedBy: String(req.body?.updatedBy ?? '').trim(),
      tipoIncidente: req.body?.tipoIncidente ?? null,
      impacto: req.body?.impacto ?? null,
      area: req.body?.area ?? null,
      tecnologia: req.body?.tecnologia ?? null,
      classificacao: req.body?.classificacao ?? null,
      cnl: req.body?.cnl ?? null,
    });

    if (result.reason === 'not-closed') {
      return res.status(409).json({
        success: false,
        message: 'Só é possível editar a classificação de uma massiva já encerrada.',
      });
    }
    if (result.reason === 'not-found') {
      return res.status(404).json({
        success: false,
        message: 'Massiva não encontrada no histórico local.',
      });
    }

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Erro ao atualizar classificação (manutenção) de massiva:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao atualizar classificação de massiva.',
      error: error.message,
    });
  }
});

// Grava (na abertura) a lista de clientes afetados — cópia nossa da mesma lista enviada
// ao gateway, para viabilizar a verificação de sinal mesmo depois que o gateway apagar a dele.
app.post('/api/massiva/history/affected-clients', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        message: 'Histórico local de massivas não configurado no MySQL.',
      });
    }

    const result = await massivaHistoryStore.registerAffectedClients({
      protocol: req.body?.protocol ?? null,
      assignmentId: req.body?.assignmentId ?? null,
      clients: Array.isArray(req.body?.clients) ? req.body.clients : [],
    });

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('Erro ao registrar clientes afetados (local) de massiva:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao registrar clientes afetados.',
      error: error.message,
    });
  }
});

// Verificação sob demanda: "os clientes desta massiva encerrada continuam sem sinal?"
// Só roda quando o atendente clica — nada dispara isso sozinho. Cruza a lista de
// clientes afetados (gravada na abertura) com o monitoramento de ONU (onuPool),
// e persiste o resultado (única fonte do painel de parede — ver getRecentAffectedVerificationsWithProblems).
app.post('/api/massiva/history/verify-affected-clients', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        message: 'Histórico local de massivas não configurado no MySQL.',
      });
    }

    const protocol = req.body?.protocol ?? null;
    const assignmentId = req.body?.assignmentId ?? null;
    const verifiedBy = String(req.body?.verifiedBy ?? '').trim();

    const { pppoeList } = await massivaHistoryStore.getAffectedClientsPppoeList({ protocol, assignmentId });

    if (pppoeList.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Nenhum cliente afetado registrado localmente para esta massiva. Só funciona para massivas abertas depois desta funcionalidade entrar no ar.',
      });
    }

    let stillOffline = 0;
    let stillDegraded = 0;

    if (onuPool) {
      const sql = `
        SELECT bucket, COUNT(*)::int AS count
        FROM (
          SELECT DISTINCT ON (gc.pppoe_username)
            ${ONU_BUCKET_CASE} AS bucket
          FROM gpon_clients gc
          LEFT JOIN onu_statuses os ON os.gpon_client_id = gc.id
          WHERE gc.pppoe_username = ANY($1::text[])
          ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
        ) sub
        GROUP BY bucket
      `;
      const onuResult = await onuPool.query(sql, [pppoeList]);
      for (const row of onuResult.rows) {
        if (row.bucket === 'offline') stillOffline = Number(row.count) || 0;
        if (row.bucket === 'degraded') stillDegraded = Number(row.count) || 0;
      }
    }

    const total = pppoeList.length;
    await massivaHistoryStore.saveAffectedVerificationResult({
      protocol,
      assignmentId,
      total,
      stillOffline,
      stillDegraded,
      verifiedBy,
    });

    res.json({
      success: true,
      data: { total, stillOffline, stillDegraded, checkedAt: new Date().toISOString() },
    });
  } catch (error) {
    console.error('Erro ao verificar sinal dos clientes afetados de massiva:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao verificar sinal dos clientes afetados.',
      error: error.message,
    });
  }
});

// Lista por cliente do sinal dos afetados de uma massiva encerrada (sob demanda).
// Cruza a lista de afetados (MySQL, por pppoe) com o monitoramento de ONU (onuPool)
// e com o ERP (pool) para trazer nome + telefone. "Subiu" = bucket 'online'; os
// demais (offline/degraded/unknown) contam como "não subiram". Só leitura — não
// dispara nada. É a base do modal de validação + (futuro) disparo de HSM.
app.post('/api/massiva/history/affected-clients-signal', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');

    if (!massivaHistoryStore.configured) {
      return res.status(503).json({ success: false, message: 'Histórico local de massivas não configurado no MySQL.' });
    }

    const protocol = req.body?.protocol ?? null;
    const assignmentId = req.body?.assignmentId ?? null;

    const { pppoeList } = await massivaHistoryStore.getAffectedClientsPppoeList({ protocol, assignmentId });
    if (pppoeList.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Nenhum cliente afetado registrado localmente para esta massiva. Só funciona para massivas abertas depois desta funcionalidade entrar no ar.',
      });
    }

    // Sinal atual por pppoe (banco de ONU).
    const onuByPppoe = new Map();
    if (onuPool) {
      const sql = `
        SELECT pppoe_username AS pppoe, bucket, rx_power
        FROM (
          SELECT DISTINCT ON (gc.pppoe_username)
            gc.pppoe_username,
            ${ONU_BUCKET_CASE} AS bucket,
            os.rx_power
          FROM gpon_clients gc
          LEFT JOIN onu_statuses os ON os.gpon_client_id = gc.id
          WHERE gc.pppoe_username = ANY($1::text[])
          ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
        ) sub
      `;
      const onuResult = await onuPool.query(sql, [pppoeList]);
      for (const row of onuResult.rows) {
        onuByPppoe.set(row.pppoe, {
          bucket: row.bucket ?? 'unknown',
          rxPower: row.rx_power == null ? null : Number(row.rx_power),
        });
      }
    }

    // Nome + telefone por pppoe (ERP espelhado).
    const erpByPppoe = new Map();
    try {
      const erpSql = `
        SELECT auth_contract.user AS pppoe,
               client.name AS name,
               client.cell_phone_1 AS phone,
               contract.contract_number AS contract
        FROM authentication_contracts auth_contract
        JOIN contracts contract ON contract.id = auth_contract.contract_id
        JOIN people client ON client.id = contract.client_id
        WHERE auth_contract.user = ANY($1::text[])
      `;
      const erpResult = await pool.query(erpSql, [pppoeList]);
      for (const row of erpResult.rows) {
        const key = (row.pppoe ?? '').trim();
        if (key && !erpByPppoe.has(key)) {
          erpByPppoe.set(key, {
            name: (row.name ?? '').trim(),
            phone: (row.phone ?? '').trim(),
            contract: row.contract == null ? null : String(row.contract).trim(),
          });
        }
      }
    } catch (erpErr) {
      logger.warn('[massiva-affected-signal] Falha ao buscar nome/telefone no ERP:', { error: erpErr.message });
    }

    const clients = pppoeList.map((pppoe) => {
      const onu = onuByPppoe.get(pppoe) ?? { bucket: 'unknown', rxPower: null };
      const erp = erpByPppoe.get(pppoe) ?? { name: null, phone: null, contract: null };
      return {
        pppoe,
        name: erp.name || null,
        phone: erp.phone || null,
        contract: erp.contract,
        bucket: onu.bucket, // 'online' | 'degraded' | 'offline' | 'unknown'
        rxPower: onu.rxPower,
        recovered: onu.bucket === 'online',
      };
    });

    const notRecovered = clients.filter((c) => !c.recovered);

    res.json({
      success: true,
      data: {
        total: clients.length,
        recovered: clients.length - notRecovered.length,
        notRecoveredCount: notRecovered.length,
        notRecovered,
        checkedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('Erro ao listar sinal dos clientes afetados de massiva:', error);
    const statusCode = Number(error?.statusCode ?? 500);
    res.status(Number.isFinite(statusCode) ? statusCode : 500).json({ success: false, message: 'Erro interno ao listar sinal dos clientes afetados.', error: error.message });
  }
});

// Progresso de recuperação de sinal por massiva (BATCH, leve): recebe a lista de
// protocolos abertos e devolve { total, recovered } de cada — sem buscar nome/telefone
// no ERP. Uma única consulta ao banco de ONU para todos os pppoe. Para o painel ao vivo.
app.post('/api/massiva/history/affected-signal-progress', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    if (!massivaHistoryStore.configured) {
      return res.status(503).json({ success: false, message: 'Histórico local de massivas não configurado no MySQL.' });
    }

    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) return res.json({ success: true, data: {} });

    const totals = new Map(); // protocol -> total de pppoe afetados
    const pppoeToProtocols = new Map(); // pppoe -> Set(protocol)
    for (const it of items.slice(0, 80)) {
      const protocol = it?.protocol ?? null;
      const assignmentId = it?.assignmentId ?? null;
      if (protocol == null) continue;
      const proto = Number(protocol);
      if (!Number.isFinite(proto) || proto <= 0) continue;
      const { pppoeList } = await massivaHistoryStore.getAffectedClientsPppoeList({ protocol, assignmentId });
      totals.set(proto, pppoeList.length);
      for (const p of pppoeList) {
        const key = String(p);
        if (!pppoeToProtocols.has(key)) pppoeToProtocols.set(key, new Set());
        pppoeToProtocols.get(key).add(proto);
      }
    }

    // Uma consulta só ao banco de ONU: quais pppoe estão 'online' (recuperados).
    const onlinePppoe = new Set();
    const allPppoes = [...pppoeToProtocols.keys()];
    if (onuPool && allPppoes.length > 0) {
      const sql = `
        SELECT pppoe, bucket FROM (
          SELECT DISTINCT ON (gc.pppoe_username)
            gc.pppoe_username AS pppoe,
            ${ONU_BUCKET_CASE} AS bucket
          FROM gpon_clients gc
          LEFT JOIN onu_statuses os ON os.gpon_client_id = gc.id
          WHERE gc.pppoe_username = ANY($1::text[])
          ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
        ) sub
      `;
      const result = await onuPool.query(sql, [allPppoes]);
      for (const row of result.rows) {
        if ((row.bucket ?? '') === 'online') onlinePppoe.add(row.pppoe);
      }
    }

    const recovered = new Map();
    for (const [pppoe, protocols] of pppoeToProtocols) {
      if (!onlinePppoe.has(pppoe)) continue;
      for (const proto of protocols) recovered.set(proto, (recovered.get(proto) ?? 0) + 1);
    }

    const data = {};
    for (const [proto, total] of totals) {
      data[proto] = { total, recovered: recovered.get(proto) ?? 0 };
    }
    res.json({ success: true, data, checkedAt: new Date().toISOString() });
  } catch (error) {
    console.error('Erro no progresso de sinal por massiva:', error);
    const statusCode = Number(error?.statusCode ?? 500);
    res.status(Number.isFinite(statusCode) ? statusCode : 500).json({ success: false, message: 'Erro interno ao calcular progresso de sinal.', error: error.message });
  }
});

// Disparo manual de HSM (WhatsApp via Matrix/N8N) para os clientes de uma massiva
// encerrada que NÃO subiram. Recebe a lista já filtrada pelo operador no modal e
// repassa ao webhook do N8N. Fire-and-wait: responde só depois do webhook aceitar.
// Exige permissão de massiva: dispara mensagem real a clientes (ação sensível).
app.post('/api/massivas/hsm', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');

    const protocol = req.body?.protocol ?? null;
    const rawClients = Array.isArray(req.body?.clients) ? req.body.clients : [];

    // Normaliza e mantém apenas quem tem telefone (o HSM não vai sem número).
    const clientes = rawClients
      .map((c) => ({
        nome: typeof c?.name === 'string' ? c.name.trim() : '',
        telefone: typeof c?.phone === 'string' ? c.phone.trim() : '',
        contrato: c?.contract == null ? '' : String(c.contract).trim(),
        pppoe: typeof c?.pppoe === 'string' ? c.pppoe.trim() : '',
      }))
      .filter((c) => c.telefone !== '');

    if (clientes.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Nenhum cliente com telefone válido para disparar o HSM.',
      });
    }

    const result = await notifyMassivaHsmWebhook({ protocolo: protocol, clientes });
    if (!result.sent) {
      return res.status(503).json({
        success: false,
        message: 'Automação de HSM não configurada no servidor (N8N_MASSIVA_HSM_WEBHOOK_URL).',
        reason: result.reason,
      });
    }

    res.json({ success: true, dispatched: clientes.length });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    logger.error('[massiva-hsm] Erro ao disparar HSM:', { error: error.message });
    res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: 'Erro ao disparar HSM para os clientes da massiva.',
      error: error.message,
    });
  }
});

// Painel de parede: massivas encerradas já verificadas (sob demanda) e que ainda têm
// clientes sem sinal. Só lê resultado já persistido — não dispara verificação nova.
app.get('/api/massiva/history/affected-verifications', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.json({ success: true, data: [] });
    }
    const limitRaw = Number.parseInt(String(req.query.limit ?? '20'), 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 20;
    const data = await massivaHistoryStore.getRecentAffectedVerificationsWithProblems({ limit });
    res.json({ success: true, data });
  } catch (error) {
    console.error('Erro ao consultar verificações de clientes afetados:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar verificações de clientes afetados.',
      error: error.message,
    });
  }
});

// Auth AutoISP no backend — credenciais ficam no servidor; o front pede só o token.
app.get('/api/autoisp/config', (req, res) => {
  res.json({ success: true, data: { enabled: isAutoIspAuthConfigured() } });
});

app.get('/api/autoisp/token', async (req, res) => {
  try {
    await requireAuthenticatedSplittersUser(req);

    if (!isAutoIspAuthConfigured()) {
      return res.status(503).json({ success: false, message: 'AutoISP não configurado no backend.' });
    }
    const { token, expiresInSec } = await getAutoIspToken();
    res.json({ success: true, data: { token, expiresIn: expiresInSec } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 502);
    console.error('Erro ao autenticar no AutoISP:', error.message);
    res.status(Number.isFinite(statusCode) ? statusCode : 502).json({ success: false, message: 'Falha ao autenticar no AutoISP.', error: error.message });
  }
});

app.post('/api/massiva/history/update-expected-close', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        message: 'Histórico local de massivas não configurado no MySQL.',
      });
    }

    const result = await massivaHistoryStore.updateExpectedClose({
      protocol: req.body?.protocol ?? null,
      assignmentId: req.body?.assignmentId ?? null,
      expectedCloseAt: req.body?.expectedCloseAt ?? null,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Erro ao atualizar previsão de encerramento local de massiva:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao atualizar previsão de encerramento local de massiva.',
      error: error.message,
    });
  }
});

/**
 * Encerra ou cancela uma massiva de ponta a ponta no backend: Elleven (via gateway) -> limpeza dos afetados ->
 * histórico local. Tudo numa só requisição que segue rodando mesmo se o navegador desconectar, então a aba
 * fechar no meio não deixa mais o Elleven encerrado e o histórico local "aberta".
 * Sem GATEWAY_* no backend responde 503 { code: 'gateway_not_configured' } e o frontend cai no fluxo antigo.
 */
app.post('/api/massiva/finalize', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');

    const mode = String(req.body?.mode ?? '').trim();
    if (mode !== MASSIVA_FINALIZE_MODES.ENCERRAR && mode !== MASSIVA_FINALIZE_MODES.CANCELAR) {
      return res.status(400).json({ success: false, message: 'Modo inválido (use encerrar ou cancelar).' });
    }
    const protocol = Number(req.body?.protocol);
    const assignmentId = Number(req.body?.assignmentId);
    const description = String(req.body?.description ?? '').trim();
    if (!Number.isInteger(protocol) || protocol <= 0 || !Number.isInteger(assignmentId) || assignmentId <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo ou assignmentId inválidos.' });
    }
    if (description.length < 3 || description.length > 4000) {
      return res.status(400).json({ success: false, message: 'Informe a descrição (3 a 4000 caracteres).' });
    }

    // 1) Elleven. Se falhar, nada local é alterado.
    const elleven = await finalizeMassivaInElleven({ assignmentId, description, mode });
    if (!elleven.ok) {
      if (elleven.notConfigured) {
        return res.status(503).json({ success: false, code: 'gateway_not_configured', message: elleven.reason });
      }
      logger.error('[massiva-finalize] Elleven não finalizou o protocolo.', { protocol, mode, reason: elleven.reason });
      return res.status(502).json({ success: false, message: elleven.reason });
    }

    // 2) Limpeza dos afetados no gateway (auxiliar; falha não desfaz o encerramento).
    await cleanupMassivaAffected({ protocol });

    // 2a) Histórico local. Elleven já finalizou: falha aqui vira aviso, não erro. Vem ANTES da cascata: dois
    // cancelamentos simultâneos na mesma infra não podem se ver como abertos (a infra ficaria aberta para sempre).
    const closedBy = gmudActorName(actor);
    let localHistoryWarning;
    try {
      if (!massivaHistoryStore.configured) {
        localHistoryWarning = 'Histórico local de massivas não configurado no MySQL.';
      } else {
        const base = { protocol, assignmentId, closeDescription: description, closedAt: nowBrazilIsoLike(), closedBy };
        const saved =
          mode === MASSIVA_FINALIZE_MODES.CANCELAR
            ? await massivaHistoryStore.registerCancel(base)
            : await massivaHistoryStore.registerClose({
                ...base,
                tipoIncidente: req.body?.tipoIncidente ?? null,
                impacto: req.body?.impacto ?? null,
                area: req.body?.area ?? null,
                tecnologia: req.body?.tecnologia ?? null,
                classificacao: req.body?.classificacao ?? null,
                cnl: req.body?.cnl ?? null,
              });
        if (!saved || Number(saved.updated ?? 0) === 0) {
          localHistoryWarning = 'Finalizada no Elleven, mas não há registro local desse protocolo para atualizar.';
        }
      }
    } catch (localError) {
      logger.error('[massiva-finalize] Falha ao gravar o histórico local.', { protocol, mode, error: localError?.message });
      localHistoryWarning = `Finalizada no Elleven, mas o registro local falhou: ${localError?.message ?? 'erro desconhecido'}.`;
    }

    // 2b) Cancelar a massiva cancela também o protocolo de infra aberto junto com ela (se houver). A massiva já foi
    // cancelada: falha aqui vira aviso, não erro.
    // Encerrar a massiva NÃO encerra a infra (o setor responsável encerra). E a infra é 1 por evento: se ainda atende
    // outra massiva aberta, também não é cancelada. As duas regras ficam em cancelLinkedInfraProtocol.
    const infraCancel =
      massivaHistoryStore.configured
        ? await cancelLinkedInfraProtocol(
            { protocol, description, mode },
            {
              getLink: (p) => massivaHistoryStore.getInfraLinkByProtocol(p),
              getOpenMassivas: (id) => massivaHistoryStore.getOpenMassivasByInfraAssignment(id),
              finalize: finalizeMassivaInElleven,
              recordPending: (e) => massivaHistoryStore.recordCascadePending(e),
              logger,
            },
          )
        : null;

    // 2c) Cancelamento reverso (MBA-1982): se o protocolo cancelado é a INFRA de massivas abertas, cancela-as também.
    // Usa o finalize direto (não este endpoint), então não volta para a infra. Falha vira aviso.
    const linkedMassivaCancel =
      massivaHistoryStore.configured
        ? await cancelLinkedMassivaProtocols(
            {
              infraAssignmentId: assignmentId,
              infraProtocol: protocol,
              description,
              closedBy: gmudActorName(actor),
              closedAt: nowBrazilIsoLike(),
              mode,
            },
            {
              getLinked: (id) => massivaHistoryStore.getOpenMassivasByInfraAssignment(id),
              finalize: finalizeMassivaInElleven,
              cleanup: cleanupMassivaAffected,
              registerCancel: registerMassivaLocalByMode,
              recordPending: (e) => massivaHistoryStore.recordCascadePending(e),
              logger,
            },
          )
        : null;

    // 2d) GMUDs vinculadas: registra na linha do tempo que a massiva foi cancelada/encerrada (a GMUD em si não muda).
    void (async () => {
      try {
        const protocols = [
          protocol,
          ...(linkedMassivaCancel?.cancelled ?? []),
        ];
        for (const l of await getGmudLinksByMassivas(protocols)) {
          await logGmudEvent({
            voalleProtocol: l.gmudProtocol,
            type: 'massiva_finalizada',
            actor: gmudActorName(actor),
            payload: { massivaProtocol: l.massivaProtocol, mode },
          });
        }
      } catch (gmudLogError) {
        logger.warn('[massiva-finalize] Não foi possível registrar o evento nas GMUDs vinculadas.', { error: gmudLogError?.message });
      }
    })();

    return res.json({
      success: true,
      data: { ok: true, ...(localHistoryWarning ? { localHistoryWarning } : {}), ...(infraCancel ? { infraCancel } : {}), ...(linkedMassivaCancel ? { linkedMassivaCancel } : {}) },
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao finalizar a massiva.'),
    });
  }
});

app.post('/api/massiva/history/mark-closed-by-protocols', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        message: 'Histórico local de massivas não configurado no MySQL.',
      });
    }

    const result = await massivaHistoryStore.markClosedByProtocols({
      protocols: req.body?.protocols,
      closeDescription: String(req.body?.closeDescription ?? '').trim(),
      closedAt: req.body?.closedAt ?? null,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Erro ao sincronizar encerramentos locais de massiva:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao sincronizar encerramentos locais de massiva.',
      error: error.message,
    });
  }
});

/**
 * Total do período sem repetir afetados por splitter (uma soma por massiva distinta).
 */
app.post('/api/massiva/history/period-rollup', requireActiveSession, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.json({
        success: true,
        data: {
          distinctMassivaCount: 0,
          affectedClientsDistinctSum: 0,
          openMassivasCount: 0,
          closedMassivasCount: 0,
        },
      });
    }

    const scope =
      String(req.body?.scope ?? '').trim() === 'all_linked' ? 'all_linked' : 'by_codes';

    const splitterCodes = Array.isArray(req.body?.splitterCodes)
      ? req.body.splitterCodes
          .map((value) => String(value ?? '').trim())
          .filter((value) => value !== '')
      : [];

    const parseOptionalIsoDate = (value) => {
      if (value == null || String(value).trim() === '') return null;
      const d = new Date(String(value));
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const openedAtFrom = parseOptionalIsoDate(req.body?.openedAtFrom);
    const openedAtTo = parseOptionalIsoDate(req.body?.openedAtTo);
    const massivaRange =
      openedAtFrom !== null || openedAtTo !== null
        ? { openedAtFrom, openedAtTo }
        : undefined;

    const data = await massivaHistoryStore.getMassivaPeriodRollup(
      splitterCodes,
      massivaRange,
      { scope },
    );

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Erro ao agregar massivas do período:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao agregar massivas do período.',
      error: error.message,
    });
  }
});

/**
 * Massivas do período com splitters vinculados (payload leve) — ex.: curva de envelhecimento.
 */
app.post('/api/massiva/history/period-links', requireActiveSession, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.json({ success: true, data: [] });
    }

    const parseOptionalIsoDate = (value) => {
      if (value == null || String(value).trim() === '') return null;
      const d = new Date(String(value));
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const openedAtFrom = parseOptionalIsoDate(req.body?.openedAtFrom);
    const openedAtTo = parseOptionalIsoDate(req.body?.openedAtTo);
    const massivaRange =
      openedAtFrom !== null || openedAtTo !== null
        ? { openedAtFrom, openedAtTo }
        : undefined;

    const data = await massivaHistoryStore.getMassivaSplitterLinksInPeriod(massivaRange);

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Erro ao listar vínculos de massivas do período:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao listar vínculos de massivas do período.',
      error: error.message,
    });
  }
});

/**
 * Recorrência dia × turno: massivas distintas por data/hora de abertura (não por equipamento).
 */
app.post('/api/massiva/history/day-shift-recurrence', requireActiveSession, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.json({ success: true, data: [] });
    }

    const parseOptionalIsoDate = (value) => {
      if (value == null || String(value).trim() === '') return null;
      const d = new Date(String(value));
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const openedAtFrom = parseOptionalIsoDate(req.body?.openedAtFrom);
    const openedAtTo = parseOptionalIsoDate(req.body?.openedAtTo);
    const massivaRange =
      openedAtFrom !== null || openedAtTo !== null
        ? { openedAtFrom, openedAtTo }
        : undefined;

    const data = await massivaHistoryStore.getMassivaRecurrenceByDayShift(massivaRange);

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Erro ao agregar recorrência dia×turno:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao agregar recorrência dia×turno.',
      error: error.message,
    });
  }
});

app.get('/api/massiva/history/splitter-stats', requireActiveSession, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.json({
        success: true,
        data: [],
      });
    }

    const splitterCodes = String(req.query.splitterCodes ?? '')
      .split(',')
      .map((value) => String(value ?? '').trim())
      .filter((value) => value !== '');

    const statsMap = await massivaHistoryStore.getSplitterStats(splitterCodes);
    const data = splitterCodes.map((code) => ({
      splitterCode: code,
      ...(statsMap.get(code) ?? {
        totalTickets: 0,
        openTickets: 0,
        closedTickets: 0,
        affectedClientsTotal: 0,
        latestOpenedAt: null,
      }),
    }));

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Erro ao consultar histórico local de massivas por splitter:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar histórico local de massivas por splitter.',
      error: error.message,
    });
  }
});

app.get('/api/massiva/history/open-splitter-codes', requireActiveSession, async (_req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.json({
        success: true,
        data: [],
      });
    }

    const data = await massivaHistoryStore.getOpenSplitterCodes();
    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Erro ao consultar códigos de splitters com massiva aberta:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar códigos de splitters com massiva aberta.',
      error: error.message,
    });
  }
});

function parseCsvQueryParam(raw) {
  return String(raw ?? '')
    .split(/[,;]+/)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

function parsePositiveIntCsvQueryParam(raw) {
  const out = new Set();
  for (const item of parseCsvQueryParam(raw)) {
    const n = Number.parseInt(item, 10);
    if (Number.isFinite(n) && n > 0) out.add(n);
  }
  return [...out];
}

async function querySplitterCodesByAccessPointCodes(accessPointCodes) {
  const normalized = [...new Set(parseCsvQueryParam(accessPointCodes))];
  if (normalized.length === 0) return [];

  const result = await pool.query(
    `
      SELECT DISTINCT TRIM(base."CÓDIGO[SPLT.SECUNDARIO]"::text) AS "splitterCode"
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE COALESCE(
        NULLIF(TRIM(base."PONTO DE ACESSO CODE"::text), ''),
        TRIM(base."PONTO DE ACESSO"::text)
      ) = ANY($1::text[])
        AND TRIM(base."CÓDIGO[SPLT.SECUNDARIO]"::text) <> ''
      ORDER BY "splitterCode" ASC
    `,
    [normalized],
  );

  return result.rows
    .map((row) => String(row.splitterCode ?? '').trim())
    .filter((code) => code !== '');
}

/**
 * Códigos de splitter para o filtro “com massiva aberta” (Elleven + vínculos locais + AP).
 * Query: protocols=1,2&apCodes=25903&ticketSplitterCodes=SPL-1
 */
app.get('/api/massiva/history/open-filter-splitter-codes', requireMassivaAccess, async (req, res) => {
  try {
    const protocols = parsePositiveIntCsvQueryParam(req.query.protocols);
    const apCodes = parseCsvQueryParam(req.query.apCodes);
    const ticketSplitterCodes = parseCsvQueryParam(req.query.ticketSplitterCodes);
    const codes = new Set(ticketSplitterCodes);

    if (massivaHistoryStore.configured && protocols.length > 0) {
      const fromHistory = await massivaHistoryStore.getSplitterCodesForProtocols(protocols);
      for (const code of fromHistory) codes.add(code);
    }

    if (apCodes.length > 0) {
      const fromAp = await querySplitterCodesByAccessPointCodes(apCodes);
      for (const code of fromAp) codes.add(code);
    }

    res.json({
      success: true,
      data: [...codes].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    });
  } catch (error) {
    console.error('Erro ao resolver splitters para filtro de massiva aberta:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao resolver splitters para filtro de massiva aberta.',
      error: error.message,
    });
  }
});

// Estado da Conferência com o Elleven (leitura, para a tela de qualidade das massivas).
app.get('/api/massiva/conferencia/status', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    const data = await buildConferenciaStatus({
      service: massivaConferenciaService,
      store: massivaConferenciaStore,
      env: process.env,
    });
    res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: 'Erro ao consultar a conferência com o Elleven.',
      error: error.message,
    });
  }
});

app.get('/api/massiva/history/list', requireActiveSession, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.json({
        success: true,
        data: [],
      });
    }

    const statusRaw = String(req.query.status ?? '').trim().toLowerCase();
    const status = statusRaw === 'aberta' || statusRaw === 'encerrada' ? statusRaw : null;
    const startDateText = String(req.query.startDate ?? '').trim();
    const endDateText = String(req.query.endDate ?? '').trim();
    const limitRaw = Number.parseInt(String(req.query.limit ?? ''), 10);
    const limit = Number.isFinite(limitRaw) ? limitRaw : 3000;

    const startDate = startDateText !== '' ? new Date(startDateText) : null;
    const endDate = endDateText !== '' ? new Date(endDateText) : null;

    const data = await massivaHistoryStore.getHistoryList({
      status,
      startDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate.toISOString() : null,
      endDate: endDate && !Number.isNaN(endDate.getTime()) ? endDate.toISOString() : null,
      limit,
    });

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Erro ao consultar listagem histórica local de massivas:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar listagem histórica local de massivas.',
      error: error.message,
    });
  }
});

app.get('/api/massiva/history/mttd-mttr-kpis', requireMassivaAccess, async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.json({ success: true, data: [] });
    }

    const monthsRaw = Number.parseInt(String(req.query.months ?? '6'), 10);
    const months = Number.isFinite(monthsRaw) && monthsRaw > 0 ? monthsRaw : 6;

    const data = await massivaHistoryStore.getMttdMttrMonthlyKpis({ months });
    res.json({ success: true, data });
  } catch (error) {
    console.error('Erro ao consultar KPIs MTTD/MTTR mensais:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar KPIs MTTD/MTTR mensais.',
      error: error.message,
    });
  }
});

async function captureSplitterSnapshots() {
  if (!massivaHistoryStore.configured) {
    throw new Error('Snapshots de splitters não configurados no MySQL.');
  }

  const splitterRows = await fetchCurrentSplitterSnapshotRows();
  const openSplitterCodes = await massivaHistoryStore.getOpenSplitterCodes();
  const openSet = new Set(openSplitterCodes);
  const splitterCodes = splitterRows
    .map((row) => String(row.splitterCode ?? '').trim())
    .filter((code) => code !== '');
  const statsBySplitter = await massivaHistoryStore.getSplitterStats(splitterCodes);
  const snapshotRows = splitterRows.map((row) => ({
    splitterCode: String(row.splitterCode ?? '').trim(),
    splitterTitle: String(row.splitterTitle ?? '').trim(),
    accessPointCode: String(row.accessPointCode ?? '').trim(),
    active: row.active === true,
    outPorts: Number(row.outPorts ?? 0),
    busyCount: Number(row.busyCount ?? 0),
    usagePercent: Number(row.usagePercent ?? 0),
    city: row.city,
    street: row.street,
    tipoLocal: row.tipoLocal,
    nomeCondominio: row.nomeCondominio,
    massivaOpenCount:
      statsBySplitter.get(String(row.splitterCode ?? '').trim())?.openTickets ??
      (openSet.has(String(row.splitterCode ?? '').trim()) ? 1 : 0),
    massivaTotalCount:
      statsBySplitter.get(String(row.splitterCode ?? '').trim())?.totalTickets ?? 0,
    capturedAt: new Date().toISOString(),
  }));

  const result = await massivaHistoryStore.upsertSplitterSnapshots(snapshotRows);
  return {
    ...result,
    snapshotCount: snapshotRows.length,
  };
}

app.post('/api/splitters/snapshots/capture', async (_req, res) => {
  try {
    const data = await captureSplitterSnapshots();
    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Erro ao capturar snapshots diários de splitters:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao capturar snapshots diários de splitters.',
      error: error.message,
    });
  }
});

/**
 * Painel da rede: um GET por lote — mesmas fontes que `/api/splitters/trends` +
 * `/api/massiva/history/splitter-stats`, mas metade das idas à rede no cliente.
 */
app.get('/api/splitters/intelligence-batch', async (req, res) => {
  try {
    const splitterCodes = String(req.query.codes ?? '')
      .split(',')
      .map((value) => String(value ?? '').trim())
      .filter((value) => value !== '');

    if (!massivaHistoryStore.configured) {
      const emptyTrend = {
        label: 'Estavel',
        currentUsagePercent: 0,
        delta7d: 0,
        delta30d: 0,
        capturedAt: null,
      };
      const emptyMassiva = {
        totalTickets: 0,
        openTickets: 0,
        closedTickets: 0,
        affectedClientsTotal: 0,
        latestOpenedAt: null,
      };
      return res.json({
        success: true,
        trends: splitterCodes.map((splitterCode) => ({ splitterCode, ...emptyTrend })),
        massiva: splitterCodes.map((splitterCode) => ({ splitterCode, ...emptyMassiva })),
      });
    }

    const parseOptionalIsoDate = (value) => {
      if (value == null || String(value).trim() === '') return null;
      const d = new Date(String(value));
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const openedAtFrom = parseOptionalIsoDate(req.query.from);
    const openedAtTo = parseOptionalIsoDate(req.query.to);
    const massivaRange =
      openedAtFrom !== null || openedAtTo !== null
        ? { openedAtFrom, openedAtTo }
        : undefined;

    const [trendsMap, statsMap] = await Promise.all([
      massivaHistoryStore.getSplitterTrends(splitterCodes),
      massivaHistoryStore.getSplitterStats(splitterCodes, massivaRange),
    ]);

    const trends = splitterCodes.map((code) => ({
      splitterCode: code,
      ...(trendsMap.get(code) ?? {
        label: 'Estavel',
        currentUsagePercent: 0,
        delta7d: 0,
        delta30d: 0,
        capturedAt: null,
      }),
    }));

    const massiva = splitterCodes.map((code) => ({
      splitterCode: code,
      ...(statsMap.get(code) ?? {
        totalTickets: 0,
        openTickets: 0,
        closedTickets: 0,
        affectedClientsTotal: 0,
        latestOpenedAt: null,
      }),
    }));

    res.json({
      success: true,
      trends,
      massiva,
    });
  } catch (error) {
    console.error('Erro ao consultar lote de inteligência dos splitters:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar lote de inteligência dos splitters.',
      error: error.message,
    });
  }
});

app.get('/api/splitters/trends', async (req, res) => {
  try {
    if (!massivaHistoryStore.configured) {
      return res.json({
        success: true,
        data: [],
      });
    }

    const splitterCodes = String(req.query.codes ?? '')
      .split(',')
      .map((value) => String(value ?? '').trim())
      .filter((value) => value !== '');

    const trendsMap = await massivaHistoryStore.getSplitterTrends(splitterCodes);
    const data = splitterCodes.map((code) => ({
      splitterCode: code,
      ...(trendsMap.get(code) ?? {
        label: 'Estavel',
        currentUsagePercent: 0,
        delta7d: 0,
        delta30d: 0,
        capturedAt: null,
      }),
    }));

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Erro ao consultar tendências dos splitters:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar tendências dos splitters.',
      error: error.message,
    });
  }
});

function parseIsoDateParam(rawValue, fallback) {
  const txt = String(rawValue ?? '').trim();
  if (txt === '') return fallback;
  const parsed = new Date(txt);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed;
}

/** Catálogos ERP usados na aba Manutenções do Painel da rede (assignments + catalog_services). */
const DEFAULT_MAINTENANCE_ERP_CATALOGS = [
  'Oper. Reparo',
  'Oper. Tecnologia',
  // Legado — mantido para períodos em que o ERP ainda usava estes títulos.
  'Equipe reparo',
  'Equipe tecnologia',
];

app.get('/api/intelligence/maintenance-by-splitter', async (req, res) => {
  try {
    const now = new Date();
    const defaultStart = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
    defaultStart.setHours(0, 0, 0, 0);
    const defaultEnd = new Date(now);
    defaultEnd.setHours(23, 59, 59, 999);

    const start = parseIsoDateParam(req.query.start, defaultStart);
    const end = parseIsoDateParam(req.query.end, defaultEnd);
    if (start > end) {
      return res.status(400).json({
        success: false,
        message: 'Parâmetros inválidos: start precisa ser menor ou igual a end.',
      });
    }

    const catalogsRaw = String(req.query.catalogs ?? '').trim();
    const catalogsFromEnv = String(process.env.MAINTENANCE_ERP_CATALOGS ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter((value) => value !== '');
    const catalogs = catalogsRaw
      ? catalogsRaw.split(',').map((value) => value.trim()).filter((value) => value !== '')
      : catalogsFromEnv.length > 0
        ? catalogsFromEnv
        : DEFAULT_MAINTENANCE_ERP_CATALOGS;
    const splitterCodes = String(req.query.splitterCodes ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter((value) => value !== '');
    const limitRaw = Number.parseInt(String(req.query.limit ?? '5000'), 10);
    const rowsLimit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 20000) : 5000;

    const query = `
      WITH maintenance_raw AS (
        SELECT
          ai.protocol::bigint AS protocol,
          a.id::bigint AS assignment_id,
          a.title::text AS solicitation_title,
          a.created AS created_at,
          ai.client_id::bigint AS client_id,
          p.name::text AS client_name,
          cs.title::text AS catalog_title,
          ss.title::text AS solution_title,
          t.title::text AS incident_status
        FROM assignments a
        INNER JOIN assignment_incidents ai
          ON ai.assignment_id = a.id
        INNER JOIN catalog_services cs
          ON cs.id = ai.catalog_service_id
        LEFT JOIN people p
          ON p.id = ai.client_id
        LEFT JOIN solicitation_solutions ss
          ON ss.id = ai.solicitation_solution_id
        LEFT JOIN incident_status t
          ON t.id = ai.incident_status_id
        WHERE
          a.created >= $1
          AND a.created <= $2
          AND cs.title = ANY($3::text[])
      ),
      splitter_client_map AS (
        SELECT DISTINCT ON (base."ID[CLIENTE]")
          base."ID[CLIENTE]"::bigint AS client_id,
          TRIM(base."CÓDIGO[SPLT.SECUNDARIO]") AS splitter_code,
          COALESCE(
            NULLIF(TRIM(base."SPLT.SECUNDARIO"), ''),
            TRIM(base."CÓDIGO[SPLT.SECUNDARIO]")
          ) AS splitter_title,
          COALESCE(
            NULLIF(TRIM(base."PONTO DE ACESSO CODE"), ''),
            NULLIF(TRIM(base."PONTO DE ACESSO"), ''),
            ''
          ) AS access_point_code
        FROM (${SPLITTERS_BASE_QUERY}) base
        WHERE
          base."ID[CLIENTE]" IS NOT NULL
          AND base."CÓDIGO[SPLT.SECUNDARIO]" IS NOT NULL
          AND TRIM(base."CÓDIGO[SPLT.SECUNDARIO]") <> ''
        ORDER BY
          base."ID[CLIENTE]",
          base."ATIVO[SPLT.SECUNDARIO]" DESC,
          base."ID CONEXAO[CLIENTE]" DESC
      ),
      enriched AS (
        SELECT
          m.protocol,
          m.assignment_id,
          m.created_at,
          m.client_id,
          m.catalog_title,
          m.solution_title,
          m.incident_status,
          map.splitter_code,
          map.splitter_title,
          map.access_point_code
        FROM maintenance_raw m
        LEFT JOIN splitter_client_map map
          ON map.client_id = m.client_id
      )
      SELECT
        COALESCE(splitter_code, 'SEM_MAPEAMENTO') AS "splitterCode",
        COALESCE(splitter_title, 'Sem splitter mapeado') AS "splitterTitle",
        COALESCE(access_point_code, '') AS "accessPointCode",
        COUNT(*)::int AS "totalMaintenances",
        COUNT(DISTINCT protocol)::int AS "uniqueProtocols",
        COUNT(DISTINCT client_id)::int AS "uniqueClients",
        COUNT(*) FILTER (
          WHERE lower(COALESCE(incident_status, '')) LIKE '%abert%'
        )::int AS "openMaintenances",
        COUNT(*) FILTER (
          WHERE lower(COALESCE(solution_title, '')) LIKE '%romp%'
        )::int AS "rompimentoCount",
        COUNT(*) FILTER (
          WHERE lower(COALESCE(solution_title, '')) LIKE '%flat%'
        )::int AS "trocaFlatCount",
        MAX(created_at) AS "latestCreatedAt"
      FROM enriched
      ${splitterCodes.length > 0 ? 'WHERE splitter_code = ANY($4::text[])' : ''}
      GROUP BY
        COALESCE(splitter_code, 'SEM_MAPEAMENTO'),
        COALESCE(splitter_title, 'Sem splitter mapeado'),
        COALESCE(access_point_code, '')
      ORDER BY "totalMaintenances" DESC, "splitterCode" ASC
      LIMIT ${rowsLimit};
    `;

    const values = splitterCodes.length > 0
      ? [start.toISOString(), end.toISOString(), catalogs, splitterCodes]
      : [start.toISOString(), end.toISOString(), catalogs];

    const grouped = await queryWithTransientRetry(query, values, {
      retries: 1,
      delayMs: 180,
    });

    const rows = grouped.rows;
    const totals = rows.reduce(
      (acc, row) => {
        acc.totalMaintenances += Number(row.totalMaintenances ?? 0);
        acc.totalProtocols += Number(row.uniqueProtocols ?? 0);
        acc.totalClients += Number(row.uniqueClients ?? 0);
        acc.openMaintenances += Number(row.openMaintenances ?? 0);
        if (String(row.splitterCode ?? '') === 'SEM_MAPEAMENTO') {
          acc.unmappedMaintenances += Number(row.totalMaintenances ?? 0);
        } else {
          acc.splittersWithMaintenances += 1;
        }
        return acc;
      },
      {
        totalMaintenances: 0,
        totalProtocols: 0,
        totalClients: 0,
        openMaintenances: 0,
        splittersWithMaintenances: 0,
        unmappedMaintenances: 0,
      },
    );

    return res.json({
      success: true,
      data: {
        start: start.toISOString(),
        end: end.toISOString(),
        catalogs,
        rows,
        totals,
      },
    });
  } catch (error) {
    console.error('Erro ao consultar manutenções por splitter:', error);
    return res.status(500).json({
      success: false,
      message: 'Erro interno ao consultar manutenções por splitter.',
      error: error.message,
    });
  }
});

function resolveSplitterCodeParam(req) {
  const queryCode =
    typeof req.query?.code === 'string' ? req.query.code.trim() : '';
  const paramsCode =
    typeof req.params?.code === 'string' ? req.params.code.trim() : '';
  const raw = queryCode || paramsCode;
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw;
  }
}

app.get(['/api/splitters/:code/neighbors', '/api/splitters/neighbors'], async (req, res) => {
  try {
    const code = resolveSplitterCodeParam(req);
    if (!code) {
      return res.status(400).json({ success: false, message: 'Parametro code obrigatorio.' });
    }
    const radiusMetersRaw = Number.parseFloat(String(req.query.radius ?? '200'));
    const radiusMeters =
      Number.isFinite(radiusMetersRaw) && radiusMetersRaw > 0
        ? radiusMetersRaw
        : 200;

    const normalizedLatSql = normalizeNumericSql('as4.lat');
    const normalizedLngSql = normalizeNumericSql('as4.lng');

    const query = `
      WITH current_splitter AS (
        SELECT
          as4.id,
          as4.code,
          ${normalizedLatSql} AS lat,
          ${normalizedLngSql} AS lng
        FROM authentication_splitters AS as2
        LEFT JOIN authentication_splitter_ports asp
          ON asp.authentication_splitter_id = as2.id
        LEFT JOIN authentication_splitters as4
          ON as4.id = asp.children_authentication_splitter_id
        WHERE
          ${splitterIdentifierMatchSql('as4')}
          AND as2.active IS TRUE
          AND as2.deleted IS FALSE
          AND asp.deleted IS FALSE
          AND as2."type" = 2
          AND as4.lat IS NOT NULL
          AND as4.lng IS NOT NULL
          AND TRIM(as4.lat::text) <> ''
          AND TRIM(as4.lng::text) <> ''
        ORDER BY as4.id ASC
        LIMIT 1
      )
      SELECT DISTINCT ON (as4.id)
        as4.code AS "code",
        as4.title AS "title",
        as4.out_ports AS "outPorts",
        (
          SELECT COUNT(*)
          FROM authentication_splitter_ports asp_sub
          WHERE asp_sub.authentication_splitter_id = as4.id
            AND asp_sub.busy IS TRUE
            AND asp_sub.deleted IS FALSE
        ) AS "busyCount",
        ${normalizedLatSql} AS "lat",
        ${normalizedLngSql} AS "lng",
        (
          6371000 * ACOS(
            LEAST(
              1,
              GREATEST(
                -1,
                COS(RADIANS(cs.lat))
                * COS(RADIANS(${normalizedLatSql}))
                * COS(RADIANS(${normalizedLngSql}) - RADIANS(cs.lng))
                + SIN(RADIANS(cs.lat))
                * SIN(RADIANS(${normalizedLatSql}))
              )
            )
          )
        ) AS "distanceMeters"
      FROM current_splitter cs
      JOIN authentication_splitters AS as2
        ON as2.active IS TRUE
        AND as2.deleted IS FALSE
        AND as2."type" = 2
      JOIN authentication_splitter_ports asp
        ON asp.authentication_splitter_id = as2.id
        AND asp.deleted IS FALSE
      JOIN authentication_splitters as4
        ON as4.id = asp.children_authentication_splitter_id
      WHERE
        as4.id <> cs.id
        AND ${normalizedLatSql} IS NOT NULL
        AND ${normalizedLngSql} IS NOT NULL
        AND (
          6371000 * ACOS(
            LEAST(
              1,
              GREATEST(
                -1,
                COS(RADIANS(cs.lat))
                * COS(RADIANS(${normalizedLatSql}))
                * COS(RADIANS(${normalizedLngSql}) - RADIANS(cs.lng))
                + SIN(RADIANS(cs.lat))
                * SIN(RADIANS(${normalizedLatSql}))
              )
            )
          )
        ) <= $2
      ORDER BY as4.id ASC, "distanceMeters" ASC;
    `;

    const result = await pool.query(query, [code, radiusMeters]);

    res.json({
      success: true,
      radiusMeters,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (error) {
    console.error('Erro ao buscar splitters vizinhos:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/** Vizinhos com distância em linha reta + distância por rede viária (OSRM foot); inclui alívio intra-condomínio (titulo). */
app.get('/api/splitters/neighbors-routed', async (req, res) => {
  try {
    const code = resolveSplitterCodeParam(req);
    if (!code) {
      return res.status(400).json({ success: false, message: 'Parametro code obrigatorio.' });
    }

    const straightRaw = Number.parseFloat(String(req.query.straightRadius ?? '200'));
    const straightRadius =
      Number.isFinite(straightRaw) && straightRaw > 0 ? straightRaw : 200;

    const [{ origin, neighbors, originIsCondominium, originStreet }, condominiumReliefAvailable] = await Promise.all([
      querySplitterNeighborsWithOrigin(pool, code, straightRadius),
      hasIntraCondominiumFreePortSibling(pool, code),
    ]);

    /**
     * Reverse geocode da origem e ruas dos vizinhos ficam no browser (`resolveGeocodedAddressForSplitter` /
     * `useNeighborStreetsReverseGeocode`) para esta rota responder só com PG + OSRM e o mapa sair do loading rápido.
     */
    const originStreetRaw = null;

    if (!origin) {
      return res.json({
        success: true,
        straightRadiusMeters: straightRadius,
        routingProfile: 'foot',
        routingUnavailable: false,
        isCondominium: originIsCondominium,
        condominiumReliefAvailable,
        originStreet,
        originStreetRaw,
        origin: null,
        neighbors: [],
      });
    }

    const capped = neighbors.slice(0, 80);
    let routeMeters = [];
    let routingUnavailable = false;
    try {
      routeMeters = await fetchOsrmFootDistanceRowMeters(
        origin,
        capped.map((n) => ({ lat: Number(n.lat), lng: Number(n.lng) })),
      );
    } catch (err) {
      routingUnavailable = true;
      routeMeters = capped.map(() => null);
      logger.warn('OSRM neighbors-routed indisponivel', { error: String(err?.message ?? err) });
    }

    const data = capped.map((n, i) => ({
      code: String(n.code ?? '').trim(),
      title: String(n.title ?? '').trim(),
      street: String(n.street ?? '').trim(),
      outPorts: Number(n.outPorts ?? 0),
      busyCount: Number(n.busyCount ?? 0),
      lat: Number(n.lat),
      lng: Number(n.lng),
      straightMeters: Math.round(Number(n.distanceMeters ?? 0)),
      routeMeters: routeMeters[i] ?? null,
      isCondominium: isCondominiumSplitterTitle(n.title),
    }));

    res.json({
      success: true,
      straightRadiusMeters: straightRadius,
      routingProfile: 'foot',
      routingUnavailable,
      isCondominium: originIsCondominium,
      condominiumReliefAvailable,
      originStreet,
      originStreetRaw,
      origin,
      neighbors: data,
    });
  } catch (error) {
    console.error('Erro ao buscar vizinhos roteados:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

function parseSnapshotReliefGeocodeMax() {
  /** Padrão 14 = paridade com `NEIGHBOR_CLIENT_GEOCODE_MAX` no mapa. Use 0 só para debug rápido (não espelha o mapa). */
  const raw = Number.parseInt(String(process.env.NETWORK_RELIEF_SNAPSHOT_GEOCODE_MAX ?? '14'), 10);
  const parsed = Number.isFinite(raw) ? raw : RELIEF_NEIGHBOR_GEOCODE_MAX;
  return Math.min(Math.max(parsed, 0), RELIEF_NEIGHBOR_GEOCODE_MAX);
}

/** @type {Map<string, Promise<unknown>>} */
const networkReliefSnapshotCaptureInflight = new Map();

function networkReliefSnapshotParamsKey(straightRadiusMeters, maxRouteMeters) {
  return `${straightRadiusMeters}:${maxRouteMeters}`;
}

function isNetworkReliefSnapshotInflight(straightRadiusMeters, maxRouteMeters) {
  return networkReliefSnapshotCaptureInflight.has(
    networkReliefSnapshotParamsKey(straightRadiusMeters, maxRouteMeters),
  );
}

function scheduleNetworkReliefSnapshotCapture(straightRadiusMeters, maxRouteMeters) {
  const key = networkReliefSnapshotParamsKey(straightRadiusMeters, maxRouteMeters);
  if (networkReliefSnapshotCaptureInflight.has(key)) return;

  const promise = captureNetworkReliefSnapshot({ straightRadiusMeters, maxRouteMeters })
    .then((result) => {
      logger.info('[network-relief-snapshot] Captura em background concluída.', {
        entryCount: result.entryCount,
        scannedCount: result.scannedCount,
      });
      return result;
    })
    .catch((error) => {
      logger.error('[network-relief-snapshot] Captura em background falhou.', {
        error: String(error?.message ?? error),
      });
      throw error;
    })
    .finally(() => {
      networkReliefSnapshotCaptureInflight.delete(key);
    });

  networkReliefSnapshotCaptureInflight.set(key, promise);
}

function reliefSnapshotUsesMapMirror() {
  return String(process.env.NETWORK_RELIEF_SNAPSHOT_FAST_CAPTURE ?? '').toLowerCase() !== 'true';
}

function reliefSnapshotEvalConcurrency() {
  /** Com Nominatim público, 1 por vez — geocode já passa por fila global, mas OSRM+geo por CTO em paralelo estourava 429. */
  return reliefSnapshotUsesMapMirror() ? 1 : 6;
}

async function evaluateReliefSnapshotRow(row, straightRadiusMeters, maxRouteMeters) {
  const splitterCode = String(row.code ?? '').trim();
  if (!splitterCode) return null;

  const relief = reliefSnapshotUsesMapMirror()
    ? await evaluateReliefForMapMirror(pool, splitterCode, {
        straightRadiusMeters,
        maxRouteMeters,
      })
    : await evaluateReliefForSplitter(pool, splitterCode, {
        straightRadiusMeters,
        maxRouteMeters,
        reliefGeocodeNeighborMax: 0,
        skipReliefReverseGeocode: true,
      });

  if (!relief.routingOk || relief.hasReliefWithinRoute) return null;

  return {
    splitter: {
      code: splitterCode,
      title: String(row.title ?? '').trim() || splitterCode,
      outPorts: Number(row.outPorts ?? 0),
      busyCount: Number(row.busyCount ?? 0),
    },
    neighborStraightRadiusScanned: straightRadiusMeters,
    maxRouteMeters,
    straightNeighborsSampled: relief.straightNeighborsCount,
    ruleType: isCondominiumSplitterTitle(row.title) ? 'CONDOMINIUM' : 'STREET',
  };
}

async function computeNetworkReliefSnapshotData({ straightRadiusMeters, maxRouteMeters }) {
  const entries = [];
  let scannedCount = 0;
  let offset = 0;
  const batchSize = 40;
  const maxCandidatesToScan = 400;
  let reachedEnd = false;

  while (scannedCount < maxCandidatesToScan) {
    const candidates = await queryFullOccupancySplitterCandidates(pool, batchSize, offset);
    if (candidates.length === 0) {
      reachedEnd = true;
      break;
    }

    const remaining = maxCandidatesToScan - scannedCount;
    const slice = candidates.slice(0, remaining);
    scannedCount += slice.length;

    const evalConcurrency = reliefSnapshotEvalConcurrency();
    for (let i = 0; i < slice.length; i += evalConcurrency) {
      const chunk = slice.slice(i, i + evalConcurrency);
      const chunkEntries = await Promise.all(
        chunk.map((row) =>
          evaluateReliefSnapshotRow(row, straightRadiusMeters, maxRouteMeters),
        ),
      );
      for (const entry of chunkEntries) {
        if (entry) entries.push(entry);
      }
    }

    offset += candidates.length;
    if (candidates.length < batchSize) {
      reachedEnd = true;
      break;
    }
    if (scannedCount >= maxCandidatesToScan) {
      break;
    }
  }

  return {
    straightRadiusMeters,
    maxRouteMeters,
    scannedCount,
    entries,
    totalEntries: entries.length,
    sourceHasMoreCandidates: !reachedEnd && scannedCount < maxCandidatesToScan,
  };
}

async function captureNetworkReliefSnapshot({ straightRadiusMeters, maxRouteMeters }) {
  if (!massivaHistoryStore.configured) {
    return { configured: false, snapshotRunId: null, entryCount: 0, scannedCount: 0, relieved: [] };
  }

  const data = await computeNetworkReliefSnapshotData({ straightRadiusMeters, maxRouteMeters });
  const persisted = await massivaHistoryStore.replaceNetworkReliefSnapshot(data);

  // ── Diff: detectar splitters que ganharam alívio ────────────────────────
  let relieved = [];
  try {
    const diff = await massivaHistoryStore.diffNetworkReliefSnapshots({
      currentRunId: persisted.snapshotRunId,
      straightRadiusMeters,
      maxRouteMeters,
    });
    relieved = diff.relievedSplitters;

    if (relieved.length > 0) {
      logger.info(
        `[network-relief-snapshot] ${relieved.length} splitter(s) ganharam alívio: ${relieved.map((s) => s.code).join(', ')}`,
      );
      // Dispara webhook N8N (fire-and-forget — não bloqueia a captura)
      notifyReliefWebhook(relieved).catch((err) => {
        logger.warn('[network-relief-snapshot] Falha ao notificar webhook de alívio:', { error: err.message });
      });
    }
  } catch (diffError) {
    // Diff é best-effort: se falhar, o snapshot já foi gravado normalmente.
    logger.warn('[network-relief-snapshot] Diff de alívio falhou (snapshot OK):', { error: diffError.message });
  }

  return {
    configured: true,
    snapshotRunId: persisted.snapshotRunId,
    entryCount: persisted.entryCount,
    scannedCount: persisted.scannedCount,
    totalEntries: data.totalEntries,
    relieved,
  };
}

/**
 * Envia os splitters que ganharam alívio para o webhook N8N.
 * Fire-and-forget — não interrompe o fluxo se falhar.
 * Configurar via env N8N_RELIEF_WEBHOOK_URL.
 */
async function notifyReliefWebhook(relievedSplitters) {
  const webhookUrl = (process.env.N8N_RELIEF_WEBHOOK_URL ?? '').trim();
  if (webhookUrl === '') {
    logger.debug('[network-relief-webhook] N8N_RELIEF_WEBHOOK_URL não configurada — notificação ignorada.');
    return;
  }

  const payload = {
    event: 'splitter_relief_available',
    timestamp: new Date().toISOString(),
    count: relievedSplitters.length,
    splitters: relievedSplitters.map((s) => ({
      code: s.code,
      title: s.title,
      outPorts: s.outPorts,
      busyCount: s.busyCount,
    })),
  };

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '(sem corpo)');
    logger.error('[network-relief-webhook] Webhook respondeu com erro:', { status: response.status, body: bodyText });
    throw new Error(`Webhook respondeu ${response.status}: ${bodyText}`);
  }

  logger.info(`[network-relief-webhook] Notificação enviada com sucesso (${relievedSplitters.length} splitters).`);
}

/**
 * Dispara o HSM pós-massiva (WhatsApp via Matrix) para os clientes que não subiram.
 * Chamada sob demanda (botão no modal de validação de sinal).
 * O N8N normaliza telefone/nome, envia o HSM 238, grava log (sucesso/erro) e
 * encerra o atendimento após 24h de inatividade.
 * Configurar via env N8N_MASSIVA_HSM_WEBHOOK_URL.
 */
async function notifyMassivaHsmWebhook({ protocolo, clientes }) {
  const webhookUrl = (process.env.N8N_MASSIVA_HSM_WEBHOOK_URL ?? '').trim();
  if (webhookUrl === '') {
    logger.debug('[massiva-hsm-webhook] N8N_MASSIVA_HSM_WEBHOOK_URL não configurada — disparo ignorado.');
    return { sent: false, reason: 'webhook_not_configured' };
  }

  const payload = {
    event: 'massiva_post_close_hsm',
    timestamp: new Date().toISOString(),
    protocolo: protocolo == null ? '' : String(protocolo),
    clientes,
  };

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '(sem corpo)');
    logger.error('[massiva-hsm-webhook] Webhook respondeu com erro:', { status: response.status, body: bodyText });
    throw new Error(`Webhook respondeu ${response.status}: ${bodyText}`);
  }

  logger.info(`[massiva-hsm-webhook] Disparo enviado (${clientes.length} clientes, protocolo ${protocolo}).`);
  return { sent: true };
}

/**
 * Envia oportunidades de redistribuição de condomínio para o webhook N8N.
 * Chamada sob demanda (botão na tela) — não é automática.
 * Configurar via env N8N_CONDO_REDISTRIBUTION_WEBHOOK_URL.
 */
async function notifyCondoRedistributionWebhook(opportunities) {
  const webhookUrl = (process.env.N8N_CONDO_REDISTRIBUTION_WEBHOOK_URL ?? '').trim();
  if (webhookUrl === '') {
    logger.debug('[condo-redistribution-webhook] N8N_CONDO_REDISTRIBUTION_WEBHOOK_URL não configurada — notificação ignorada.');
    return { sent: false, reason: 'webhook_not_configured' };
  }

  // Agrupar por condomínio para o e-mail
  const byCondominium = new Map();
  for (const opp of opportunities) {
    const key = opp.condoName;
    if (!byCondominium.has(key)) byCondominium.set(key, []);
    byCondominium.get(key).push(opp);
  }

  const payload = {
    event: 'condo_redistribution_available',
    timestamp: new Date().toISOString(),
    totalOpportunities: opportunities.length,
    condominiums: [...byCondominium.entries()].map(([name, opps]) => ({
      name,
      opportunityCount: opps.length,
      clients: opps.map((o) => ({
        clientName: o.client.name,
        pppoeUser: o.client.pppoeUser,
        complement: o.client.complement,
        clientFloor: o.client.floor,
        block: o.client.block,
        currentSplitter: {
          code: o.currentSplitter.code,
          title: o.currentSplitter.title,
          floor: o.currentSplitter.floor,
        },
        suggestedSplitter: {
          code: o.suggestedSplitter.code,
          title: o.suggestedSplitter.title,
          floor: o.suggestedSplitter.floor,
          availablePorts: o.suggestedSplitter.availablePorts,
        },
        floorImprovement: o.floorDifference.improvement,
      })),
    })),
  };

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '(sem corpo)');
    logger.error('[condo-redistribution-webhook] Webhook respondeu com erro:', { status: response.status, body: bodyText });
    throw new Error(`Webhook respondeu ${response.status}: ${bodyText}`);
  }

  logger.info(`[condo-redistribution-webhook] Notificação enviada com sucesso (${opportunities.length} oportunidades em ${byCondominium.size} condomínio(s)).`);
  return { sent: true, count: opportunities.length, condominiums: byCondominium.size };
}

/**
 * Splitters secundários (filhos de primário type=2) 100% ocupados sem porta livre em vizinho
 * dentro de maxRouteMeters (OSRM foot). Pesado: varredura sequencial; limit baixo.
 */
app.get('/api/splitters/network-relief-queue', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');

    const limitRaw = Number.parseInt(String(req.query.limit ?? '20'), 10);
    const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 20, 1), 40);
    const cursorRaw = Number.parseInt(String(req.query.cursor ?? '0'), 10);
    const cursor = Math.max(Number.isFinite(cursorRaw) ? cursorRaw : 0, 0);

    const straightPre = Number.parseFloat(
      String(req.query.straightRadius ?? String(SPLITTER_MAP_STRAIGHT_RADIUS_METERS)),
    );
    const straightRadius =
      Number.isFinite(straightPre) && straightPre > 0
        ? straightPre
        : SPLITTER_MAP_STRAIGHT_RADIUS_METERS;

    const maxRouteRaw = Number.parseFloat(String(req.query.maxRouteMeters ?? '200'));
    const maxRouteMeters =
      Number.isFinite(maxRouteRaw) && maxRouteRaw > 0 ? maxRouteRaw : 200;
    const oltSlot = (() => {
      const raw = req.query.oltSlot;
      if (raw === undefined || raw === null || raw === '') return null;
      const n = Number.parseInt(String(raw), 10);
      return Number.isFinite(n) ? n : null;
    })();
    const oltPort = (() => {
      const raw = req.query.oltPort;
      if (raw === undefined || raw === null || raw === '') return null;
      const n = Number.parseInt(String(raw), 10);
      return Number.isFinite(n) ? n : null;
    })();
    const usePonFilter = oltSlot !== null || oltPort !== null;

    let page = massivaHistoryStore.configured
      ? await massivaHistoryStore.getLatestNetworkReliefSnapshotPage({
          straightRadiusMeters: straightRadius,
          maxRouteMeters,
          limit,
          cursor,
          oltSlot,
          oltPort,
        })
      : null;

    if (!page) {
      const building = isNetworkReliefSnapshotInflight(straightRadius, maxRouteMeters);
      return res.json({
        success: true,
        snapshotMissing: !building,
        snapshotBuilding: building,
        maxRouteMeters,
        straightRadiusMeters: straightRadius,
        scannedCount: 0,
        entries: [],
        hasMore: false,
        nextCursor: null,
        totalEntries: 0,
        generatedAt: null,
        snapshotRunId: null,
        cacheHit: true,
        ponFilterActive: usePonFilter,
        message: building
          ? 'Atualizando tabela de planejamento no servidor (regra do mapa, 200 m). Tente de novo em instantes.'
          : 'Nenhum snapshot pronto na tabela. O cron do servidor grava os casos sem alívio; aguarde ou dispare a captura manual.',
      });
    }

    const nextCursor = usePonFilter
      ? page.ponFilterHasMore
        ? page.ponFilterResumePosition
        : null
      : cursor + limit < page.totalEntries
        ? cursor + limit
        : null;

    const hasMore = usePonFilter ? page.ponFilterHasMore : nextCursor !== null;

    res.json({
      success: true,
      maxRouteMeters,
      straightRadiusMeters: straightRadius,
      scannedCount: page.scannedCount,
      entries: page.entries,
      hasMore,
      nextCursor,
      totalEntries: page.totalEntries,
      generatedAt: page.generatedAt,
      snapshotRunId: page.snapshotRunId,
      cacheHit: true,
      ponFilterActive: usePonFilter,
    });
  } catch (error) {
    console.error('Erro na fila de alívio de rede:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/splitters/network-relief-snapshot/capture', async (req, res) => {
  try {
    const straightPre = Number.parseFloat(
      String(
        req.body?.straightRadius ??
          req.query.straightRadius ??
          String(SPLITTER_MAP_STRAIGHT_RADIUS_METERS),
      ),
    );
    const straightRadius =
      Number.isFinite(straightPre) && straightPre > 0
        ? straightPre
        : SPLITTER_MAP_STRAIGHT_RADIUS_METERS;
    const maxRouteRaw = Number.parseFloat(String(req.body?.maxRouteMeters ?? req.query.maxRouteMeters ?? '200'));
    const maxRouteMeters =
      Number.isFinite(maxRouteRaw) && maxRouteRaw > 0 ? maxRouteRaw : STREET_RELIEF_MAX_ROUTE_METERS;

    if (!massivaHistoryStore.configured) {
      return res.status(503).json({
        success: false,
        error: 'MySQL de histórico não configurado; snapshot indisponível.',
      });
    }

    if (isNetworkReliefSnapshotInflight(straightRadius, maxRouteMeters)) {
      return res.json({
        success: true,
        scheduled: false,
        snapshotBuilding: true,
        straightRadiusMeters: straightRadius,
        maxRouteMeters,
        message: 'Captura já em andamento no servidor.',
      });
    }

    scheduleNetworkReliefSnapshotCapture(straightRadius, maxRouteMeters);

    res.json({
      success: true,
      scheduled: true,
      snapshotBuilding: true,
      straightRadiusMeters: straightRadius,
      maxRouteMeters,
      message: 'Captura agendada em background; a fila passa a ler só da tabela quando terminar.',
    });
  } catch (error) {
    console.error('Erro ao capturar snapshot da fila de alívio de rede:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/admin/isa-config', async (req, res) => {
  try {
    await requireIsaAdminAccess(req);
    const config = await readIsaPromptConfig();
    return res.json({
      success: true,
      data: config,
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Falha ao carregar a configuracao da ISA.',
    });
  }
});

app.get('/api/platform-suggestions', async (req, res) => {
  try {
    const actor = await requireAuthenticatedSplittersUser(req);
    const suggestions = await listPlatformSuggestions({
      viewerUid: actor.profile.uid,
      limit: req.query?.limit,
    });
    return res.json({
      success: true,
      data: suggestions,
      meta: {
        readOnly: isPlatformSuggestionsReadOnly(),
        appId: getPlatformSuggestionsAppId(),
      },
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message:
        error instanceof Error ? error.message : 'Falha ao listar sugestoes da plataforma.',
    });
  }
});

app.post('/api/platform-suggestions', async (req, res) => {
  try {
    if (isPlatformSuggestionsReadOnly()) {
      return res.status(403).json({
        success: false,
        message: 'Sugestoes so podem ser criadas no Hub Apps.',
      });
    }
    const actor = await requireAuthenticatedSplittersUser(req);
    const suggestion = await createPlatformSuggestion({
      title: req.body?.title,
      description: req.body?.description,
      sector: req.body?.sector,
      category: req.body?.category,
      authorUid: actor.profile.uid,
      authorEmail: actor.profile.email || actor.identity.email,
      authorName:
        actor.profile.displayName ||
        actor.identity.name ||
        actor.profile.email ||
        actor.identity.email,
      authorPhotoURL: actor.profile.photoURL,
    });
    return res.status(201).json({
      success: true,
      data: suggestion,
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message:
        error instanceof Error ? error.message : 'Falha ao criar sugestao da plataforma.',
    });
  }
});

app.post('/api/platform-suggestions/:suggestionId/vote', async (req, res) => {
  try {
    if (isPlatformSuggestionsReadOnly()) {
      return res.status(403).json({
        success: false,
        message: 'Votos em sugestoes so podem ser registrados no Hub Apps.',
      });
    }
    const actor = await requireAuthenticatedSplittersUser(req);
    const suggestion = await voteOnPlatformSuggestion({
      suggestionId: req.params?.suggestionId,
      voteType: req.body?.voteType,
      userUid: actor.profile.uid,
      userEmail: actor.profile.email || actor.identity.email,
      userName:
        actor.profile.displayName ||
        actor.identity.name ||
        actor.profile.email ||
        actor.identity.email,
      userPhotoURL: actor.profile.photoURL,
    });
    return res.json({
      success: true,
      data: suggestion,
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message:
        error instanceof Error ? error.message : 'Falha ao votar na sugestao da plataforma.',
    });
  }
});

app.post('/api/platform-suggestions/:suggestionId/comments', async (req, res) => {
  try {
    if (isPlatformSuggestionsReadOnly()) {
      return res.status(403).json({
        success: false,
        message: 'Comentarios em sugestoes so podem ser registrados no Hub Apps.',
      });
    }
    const actor = await requireAuthenticatedSplittersUser(req);
    const suggestion = await addPlatformSuggestionComment({
      suggestionId: req.params?.suggestionId,
      message: req.body?.message,
      authorUid: actor.profile.uid,
      authorEmail: actor.profile.email || actor.identity.email,
      authorName:
        actor.profile.displayName ||
        actor.identity.name ||
        actor.profile.email ||
        actor.identity.email,
      authorPhotoURL: actor.profile.photoURL,
      viewerUid: actor.profile.uid,
    });
    return res.status(201).json({
      success: true,
      data: suggestion,
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message:
        error instanceof Error ? error.message : 'Falha ao comentar na sugestao da plataforma.',
    });
  }
});

app.patch('/api/platform-suggestions/:suggestionId/status', async (req, res) => {
  try {
    if (isPlatformSuggestionsReadOnly()) {
      return res.status(403).json({
        success: false,
        message: 'Status de sugestoes so pode ser alterado no Hub Apps.',
      });
    }
    const actor = await requireSplittersAdminAccess(
      req,
      'Somente administradores podem alterar o status das sugestoes.',
    );
    const suggestion = await updatePlatformSuggestionStatus({
      suggestionId: req.params?.suggestionId,
      status: req.body?.status,
      viewerUid: actor.profile.uid,
    });
    return res.json({
      success: true,
      data: suggestion,
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Falha ao atualizar o status da sugestao da plataforma.',
    });
  }
});

// ── Radar de uso (analytics interno) ──────────────────────────────────────────
// Ingesta: qualquer usuário autenticado registra os próprios acessos (fire-and-forget
// no cliente). O autor vem do token, nunca do corpo. Falha aqui não pode quebrar o app.
app.post('/api/usage-events', async (req, res) => {
  try {
    const actor = await requireAuthenticatedSplittersUser(req);
    const result = await recordUsageEvents({
      events: Array.isArray(req.body?.events) ? req.body.events : [],
      actor: {
        uid: actor.profile.uid,
        email: actor.profile.email || actor.identity.email,
        name:
          actor.profile.displayName ||
          actor.identity.name ||
          actor.profile.email ||
          actor.identity.email,
      },
    });
    return res.status(202).json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao registrar evento de uso.'),
    });
  }
});

// Sanitiza o evento vindo do cliente antes de logar: só campos conhecidos, strings
// truncadas e sem confiar em identidade enviada pelo corpo. Evita log-injection /
// forja de campos (ex.: userEmail) por um cliente autenticado.
const CLIENT_LOG_STRING_MAX = 500;
function sanitizeClientLogEvent(event, extra) {
  const s = (v) => (typeof v === 'string' ? v.slice(0, CLIENT_LOG_STRING_MAX) : undefined);
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  return {
    level: event?.level === 'error' ? 'error' : 'info',
    type: s(event?.type),
    method: s(event?.method),
    path: s(event?.path),
    status: n(event?.status),
    durationMs: n(event?.durationMs),
    error: s(event?.error),
    client: s(event?.client),
    timestamp: s(event?.timestamp),
    ...extra,
  };
}

// Observabilidade do frontend: recebe eventos em lote (erros, métricas de API do
// cliente etc.) e apenas os grava no log estruturado (stdout → Filebeat → Kibana).
// Não persiste em banco. Mesma exigência de autenticação de /api/usage-events.
app.post('/api/client-logs', async (req, res) => {
  try {
    const actor = await requireAuthenticatedSplittersUser(req);
    const rawEvents = Array.isArray(req.body?.events) ? req.body.events : [];
    const events = rawEvents.slice(0, 50);
    // E-mail vem do token (confiável), não do corpo do cliente.
    const userEmail = actor?.profile?.email || actor?.identity?.email || undefined;
    for (const event of events) {
      const payload = sanitizeClientLogEvent(event, { ip: req.ip, userEmail });
      if (payload.level === 'error') {
        logger.error('client_event', payload);
      } else {
        logger.info('client_event', payload);
      }
    }
    return res.status(202).json({ success: true, data: { received: events.length } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao registrar evento do cliente.'),
    });
  }
});

// Leitura do radar: agregações por módulo/usuário/hora/dia. Restrito a administradores
// (mostra nomes de pessoas). Aceita ?days=7|30 ou ?start=&end= (ISO) para o período.
app.get('/api/usage-events/summary', async (req, res) => {
  try {
    await requireSplittersAdminAccess(
      req,
      'Somente administradores podem ver o radar de uso da plataforma.',
    );
    const days = Number.parseInt(String(req.query?.days ?? ''), 10);
    const startParam = typeof req.query?.start === 'string' ? new Date(req.query.start) : null;
    const endParam = typeof req.query?.end === 'string' ? new Date(req.query.end) : null;
    let startDate = startParam && !Number.isNaN(startParam.getTime()) ? startParam : null;
    const endDate = endParam && !Number.isNaN(endParam.getTime()) ? endParam : new Date();
    if (!startDate) {
      const d = Number.isFinite(days) && days > 0 && days <= 366 ? days : 7;
      startDate = new Date(endDate.getTime() - d * 24 * 60 * 60 * 1000);
    }
    const userEmail = typeof req.query?.user === 'string' ? req.query.user : '';
    const summary = await summarizeUsage({ startDate, endDate, userEmail });
    return res.json({ success: true, data: summary });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar o radar de uso.'),
    });
  }
});

// GMUD (Gestão de Mudança de Rede): lista as GMUDs direto do Voalle/ERP (Postgres).
// A GMUD vive nas mesmas tabelas da massiva (assignment_incidents/assignments), com
// incident_type_id = 1084 (catálogo "GMUD"). Somente leitura — enriquecimento com os
// campos do formulário (nosso MySQL) vem em etapa posterior.
const GMUD_INCIDENT_TYPE_ID = 1084;

/** Listas de protocolos (do nosso MySQL, só leitura) que os filtros do painel de GMUDs precisam. */
async function loadGmudPainelLists(filters, todasAsAbas) {
  const need = gmudPainelNeeds(filters, { todasAsAbas });
  const lists = {};
  if (need.filter !== undefined) lists.filter = await listRegisteredGmudProtocols(need.filter);
  if (need.registered) lists.registered = await listRegisteredGmudProtocols(null);
  if (need.tipos) lists.tipos = await listRegisteredGmudProtocolsByTipos(filters.tipos);
  if (need.situacao) lists.situacao = agruparSituacoes(await listGmudSituacaoRows());
  if (need.comitePendente) lists.comitePendente = await listRegisteredGmudProtocols(['pendente']);
  if (need.semana) {
    // Aba "Esta semana": janela de execução cruzando a semana atual (segunda a domingo, hora de Brasília).
    const semana = semanaAtual(brazilNowNaive());
    lists.semana = semana ? (await listGmudsWithWindowBetween(semana.de, semana.ate)).map((r) => r.voalleProtocol) : [];
  }
  return lists;
}

/**
 * Contagem de cada aba rápida do painel de GMUDs com os mesmos filtros da lista (menos a própria aba) e o
 * número de canceladas na aba atual. Só leitura; aceita os mesmos parâmetros de filtro de /api/gmud/list.
 */
app.get('/api/gmud/list-counts', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const search = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
    const filters = parseGmudPainelFilters(req.query);
    const email = String(actor?.profile?.email || actor?.identity?.email || '').trim().toLowerCase();
    const lists = await loadGmudPainelLists(filters, true);
    const { sql, params } = buildGmudPainelCountsSql({ typeId: GMUD_INCIDENT_TYPE_ID, search, filters, email, lists });
    const result = await pool.query(sql, params);
    return res.json({ success: true, data: gmudPainelCountsFromRow(result.rows?.[0]) });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar as contagens das GMUDs.'),
    });
  }
});

/** Nomes dos solicitantes das GMUDs, para as opções do filtro "Solicitante" do painel. Só leitura. */
app.get('/api/gmud/list-solicitantes', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const result = await pool.query(buildGmudSolicitantesSql(), [GMUD_INCIDENT_TYPE_ID]);
    const items = (result.rows ?? []).map((r) => String(r.name ?? '').trim()).filter((n) => n !== '');
    return res.json({ success: true, data: { items } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar os solicitantes das GMUDs.'),
    });
  }
});

app.get('/api/gmud/list', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');

    const rawLimit = Number.parseInt(String(req.query?.limit ?? ''), 10);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 && rawLimit <= 500 ? rawLimit : 100;
    const rawOffset = Number.parseInt(String(req.query?.offset ?? ''), 10);
    const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? rawOffset : 0;
    const search = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
    // Ordenação por coluna (whitelist — o valor nunca entra cru no SQL).
    const SORT_COLUMNS = {
      protocolo: 'ai.protocol',
      solicitante: 'pe.name',
      abertura: 'ai.date_to_start',
      prazo: 'ai.responsible_final_date',
      status: 'ist.title',
    };
    const sortColumn = SORT_COLUMNS[String(req.query?.sort ?? '')] ?? 'ai.protocol';
    const sortDir = String(req.query?.dir ?? '').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const orderBy = `${sortColumn} ${sortDir} NULLS LAST${sortColumn === 'ai.protocol' ? '' : ', ai.protocol DESC'}`;

    // Filtros do painel: o `filter` dos cartões do topo, as abas rápidas e os filtros do construtor
    // (situação, abertura, tipo, origem, solicitante, canceladas ocultas) se combinam. Os do Voalle são SQL;
    // os da plataforma usam listas de protocolos do nosso MySQL, aplicadas como `ai.protocol = ANY(...)`.
    const filters = parseGmudPainelFilters(req.query);
    const email = String(actor?.profile?.email || actor?.identity?.email || '').trim().toLowerCase();
    const lists = await loadGmudPainelLists(filters, false);
    const { clause: searchClause, params } = buildGmudPainelWhere({ typeId: GMUD_INCIDENT_TYPE_ID, search, filters, email, lists });

    const countSql = `
      SELECT COUNT(*)::int AS total
        FROM erp.assignment_incidents ai
        JOIN erp.assignments a ON a.id = ai.assignment_id
        LEFT JOIN erp.incident_status ist ON ist.id = ai.incident_status_id
        LEFT JOIN erp.people pe ON pe.id = ai.person_id
       WHERE ai.incident_type_id = $1${searchClause}`;
    const countResult = await pool.query(countSql, params);
    const total = countResult.rows?.[0]?.total ?? 0;

    const listParams = [...params, limit, offset];
    const listSql = `
      SELECT ai.protocol::bigint AS protocol,
             ai.assignment_id::bigint AS assignment_id,
             a.title,
             a.description,
             ai.date_to_start AS opened_at,
             ai.responsible_final_date AS sla_date,
             a.conclusion_date,
             ai.incident_status_id::int AS status_id,
             ist.title AS status,
             pe.name AS requester,
             pe.email AS requester_email
        FROM erp.assignment_incidents ai
        JOIN erp.assignments a ON a.id = ai.assignment_id
        LEFT JOIN erp.incident_status ist ON ist.id = ai.incident_status_id
        LEFT JOIN erp.people pe ON pe.id = ai.person_id
       WHERE ai.incident_type_id = $1${searchClause}
       ORDER BY ${orderBy}
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`;
    const listResult = await pool.query(listSql, listParams);

    const baseItems = (listResult.rows ?? []).map((r) => ({
      protocol: Number(r.protocol),
      assignmentId: r.assignment_id != null ? Number(r.assignment_id) : null,
      title: r.title ?? '',
      description: r.description ?? '',
      openedAt: r.opened_at ? new Date(r.opened_at).toISOString() : null,
      slaDate: r.sla_date ? new Date(r.sla_date).toISOString() : null,
      conclusionDate: r.conclusion_date ? new Date(r.conclusion_date).toISOString() : null,
      status: r.status ?? '',
      statusId: r.status_id != null ? Number(r.status_id) : null,
      requester: r.requester ?? '',
      requesterEmail: r.requester_email ?? '',
    }));

    // Enriquece com os campos do formulário/aprovação (nosso MySQL). Best-effort:
    // se o MySQL falhar/estiver indisponível, devolve só os dados do Voalle.
    let extras = new Map();
    let linkCounts = new Map();
    try {
      const protocols = baseItems.map((i) => i.protocol);
      [extras, linkCounts] = await Promise.all([
        getGmudExtrasByProtocols(protocols),
        getMassivaLinkCounts(protocols),
      ]);
    } catch (extraError) {
      logger.warn('[gmud] Falha ao enriquecer lista com campos locais (segue só Voalle): %s', extraError?.message);
    }
    const items = baseItems.map((i) => {
      const extra = extras.get(i.protocol) ?? null;
      // assignmentId para o encerramento no Elleven: prioriza o do nosso banco (gravado na abertura);
      // se faltar (GMUD antiga/só no Voalle), usa o do Voalle (assignment_incidents.assignment_id).
      const assignmentId = extra?.assignmentId ?? i.assignmentId ?? null;
      return {
        ...i,
        assignmentId,
        extra: extra ? { ...extra, assignmentId } : null,
        massivaLinksCount: linkCounts.get(i.protocol) ?? 0,
      };
    });

    return res.json({ success: true, data: { items, total, limit, offset } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar as GMUDs.'),
    });
  }
});

/**
 * Busca de clientes corporativos no Elleven para a GMUD (ponto a ponto, fibra apagada): por nome, contrato ou
 * usuário. Somente leitura; devolve só o necessário para escolher (sem telefone nem endereço).
 */
const gmudClientesEllevenSearch = createClientesEllevenSearch({ pool });
// Lista dos POPs/Sites ativos, para o campo de POP/Site abrir já com as opções (sem precisar digitar).
// São poucas dezenas de linhas; cache de 5 min porque quase não mudam.
let gmudPopSitesCache = { at: 0, data: [] };
app.get('/api/gmud/pop-sites', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    if (Date.now() - gmudPopSitesCache.at > 5 * 60_000) {
      const result = await pool.query(
        `SELECT id, TRIM(title) AS title, NULLIF(TRIM(city), '') AS city, NULLIF(TRIM(neighborhood), '') AS neighborhood
           FROM authentication_sites
          WHERE active IS TRUE AND deleted IS FALSE AND title IS NOT NULL AND TRIM(title) <> ''
          ORDER BY TRIM(title) ASC
          LIMIT 500`,
      );
      gmudPopSitesCache = { at: Date.now(), data: result.rows ?? [] };
    }
    return res.json({ success: true, data: gmudPopSitesCache.data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao listar os POPs/Sites.'),
    });
  }
});

app.get('/api/gmud/clientes-elleven', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const q = typeof req.query?.q === 'string' ? req.query.q : '';
    const data = await gmudClientesEllevenSearch.search(q);
    return res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao buscar clientes no Elleven.'),
    });
  }
});

/**
 * Números dos indicadores do topo do painel de GMUDs. Cada um usa a MESMA regra do filtro de mesmo nome
 * da lista, para o número do cartão ser igual ao total que aparece ao clicar nele.
 */
app.get('/api/gmud/list-summary', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const OPEN_SQL = GMUD_OPEN_SQL;
    // Divisão Plataforma/Legado das abertas e vencidas: precisa dos protocolos registrados (MySQL).
    // Best-effort: se a plataforma não responder, seguem só os totais (a divisão vai nula).
    let registered = null;
    try {
      registered = await listRegisteredGmudProtocols(null);
    } catch (e) {
      logger.warn('[gmud] Falha ao listar GMUDs registradas para o resumo (segue sem a divisão por origem): %s', e?.message);
    }
    const withOrigem = registered !== null;
    const result = await pool.query(
      buildGmudSummarySql({ withOrigem }),
      withOrigem ? [GMUD_INCIDENT_TYPE_ID, registered.length > 0 ? registered : [0]] : [GMUD_INCIDENT_TYPE_ID],
    );
    const row = result.rows?.[0] ?? {};
    let comitePendente = 0;
    try {
      const protocols = await listRegisteredGmudProtocols(['pendente']);
      if (protocols.length > 0) {
        const c = await pool.query(
          `SELECT COUNT(*)::int AS total
             FROM erp.assignment_incidents ai
             JOIN erp.assignments a ON a.id = ai.assignment_id
             LEFT JOIN erp.incident_status ist ON ist.id = ai.incident_status_id
            WHERE ai.incident_type_id = $1 AND ai.protocol = ANY($2::bigint[]) AND ${OPEN_SQL}`,
          [GMUD_INCIDENT_TYPE_ID, protocols],
        );
        comitePendente = c.rows?.[0]?.total ?? 0;
      }
    } catch (e) {
      logger.warn('[gmud] Falha ao contar GMUDs aguardando o Comitê (segue com 0): %s', e?.message);
    }
    return res.json({
      success: true,
      data: gmudSummaryFromRow(row, { comitePendente, withOrigem }),
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar o resumo das GMUDs.'),
    });
  }
});

/**
 * Áreas marcadas na GMUD (sistemas internos: areasImpactadas; externos: areasAfetadas).
 * São as áreas cujas pessoas cadastradas recebem o aviso de aprovação.
 */
function gmudAreasFromCategoriaData(categoriaData) {
  const data = categoriaData && typeof categoriaData === 'object' ? categoriaData : {};
  const lists = [data.areasImpactadas, data.areasAfetadas].filter(Array.isArray);
  return [...new Set(lists.flat().map((a) => String(a ?? '').trim()).filter((a) => a !== ''))];
}

/**
 * Pede a aprovação das áreas: o N8N envia um e-mail a cada pessoa cadastrada nas áreas da GMUD,
 * com o link da GMUD na plataforma — a pessoa aprova ou reprova lá dentro, com login.
 * Fire-and-forget — falha não impede o registro.
 * Configurar via env N8N_GMUD_APPROVAL_WEBHOOK_URL (e APP_BASE_URL para montar os links).
 */
async function notifyGmudAreaApprovalWebhook({ gmud, approvals = [], avisos = [], recursosAdministrativos = null }) {
  const webhookUrl = (process.env.N8N_GMUD_APPROVAL_WEBHOOK_URL ?? '').trim();
  if (webhookUrl === '') return;
  const baseUrl = (process.env.APP_BASE_URL ?? '').trim();
  // Com HUB_ONLY o Splitters só abre pelo Hub Apps: o link do e-mail e do aviso vai para o Hub, que abre a GMUD.
  const hubUrl = (process.env.HUB_URL ?? '').trim() || 'https://hub-apps.sebratel.net.br';
  const gmudUrl =
    (hubOnlyActive() ? buildGmudHubUrl(hubUrl, hubAppId(), gmud.voalleProtocol) : null) ??
    buildGmudUrl(baseUrl, gmud.voalleProtocol);
  const approvers = approvals.flatMap((a) =>
    a.pessoas.map((p) => ({
      email: p.email,
      nome: p.nome,
      area: a.areaLabel,
      // Papel da área na matriz (executor/validador/observador); vazio = só marcada como impactada/afetada.
      papel: papelDaArea(recursosAdministrativos, a.areaLabel),
      // Mesmo campo de antes (o fluxo do n8n não muda): agora abre a GMUD, onde fica a aprovação.
      link: gmudUrl,
    })),
  );
  // Toda GMUD NOVA chama o webhook: o Chat avisa sempre; o e-mail com link de aprovação só sai para quem
  // foi marcado (áreas impactadas/afetadas, ou Executor/Validador/Observador na matriz). Sem aprovação
  // por área (Emergencial), approvers vai vazio e as áreas marcadas vão em `avisos` (e-mail sem link).
  const payload = {
    evento: 'gmud_aprovacao_areas',
    protocol: gmud.voalleProtocol,
    titulo: gmud.titulo,
    categoria: gmud.categoria,
    tipo: gmud.tipo,
    popSite: gmud.popSite ?? '',
    abrangenciaRede: formatEscopoRotas(normalizeEscopoRotas(gmud.categoriaData)),
    clientesManuais: composeClientesTexto(gmud.categoriaData),
    solicitanteNome: gmud.solicitanteNome,
    solicitanteEmail: gmud.solicitanteEmail,
    dataInicio: gmud.dataInicio,
    horaInicio: gmud.horaInicio,
    dataFim: gmud.dataFim,
    horaFim: gmud.horaFim,
    areas: approvals.map((a) => a.areaLabel),
    approvers,
    // Só na Emergencial: pessoas das áreas marcadas, avisadas por e-mail SEM link de aprovação.
    avisos,
    criadaEm: new Date().toISOString(),
    platformUrl: gmudUrl,
  };
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      logger.error('[gmud-approval-webhook] Webhook respondeu com erro:', { status: response.status });
    } else {
      logger.info(`[gmud-approval-webhook] Pedido de aprovação enviado (protocolo ${gmud.voalleProtocol}, ${approvers.length} pessoa(s)).`);
    }
  } catch (err) {
    logger.warn('[gmud-approval-webhook] Falha ao notificar webhook:', { error: err?.message ?? err });
  }
}

// Cria/atualiza uma requisição de GMUD no nosso MySQL (campos do formulário que não
// existem no Voalle). Nesta etapa NÃO abre protocolo no Elleven — o "Protocolo Voalle"
// é informado manualmente (como no Google Form de hoje). A abertura automática entra
// numa etapa posterior, com endpoint dedicado no gateway.
app.post('/api/gmud/create', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para registrar GMUDs.');
    const body = req.body ?? {};

    const voalleProtocol = Number.parseInt(String(body.voalleProtocol ?? ''), 10);
    if (!Number.isFinite(voalleProtocol) || voalleProtocol <= 0) {
      return res.status(400).json({ success: false, message: 'Informe o Protocolo Voalle da GMUD.' });
    }
    if (String(body.titulo ?? '').trim() === '') {
      return res.status(400).json({ success: false, message: 'Informe o título da GMUD.' });
    }

    // Pré-aprovada não passa por aprovação nenhuma: só abre quem tem a permissão própria (ou é admin).
    if (isPreAprovada(body.tipo) && !podeAbrirPreAprovada(actor)) {
      return res.status(403).json({ success: false, message: MSG_SEM_PERMISSAO_PRE_APROVADA });
    }

    // F-02: verifica que o protocolo existe no Voalle antes de criar o registro local.
    const [voalleCheck] = await fetchVoalleGmudRows(voalleProtocol);
    if (!voalleCheck) {
      return res.status(404).json({ success: false, message: 'Protocolo não encontrado no Voalle. Verifique o número e tente novamente.' });
    }

    const actorEmail = actor?.profile?.email || actor?.identity?.email || '';
    const canApprove = actor?.permissions?.canApproveGmud === true;

    // F-01: em caso de UPSERT, apenas o criador ou um aprovador pode atualizar (canEditGmudRequest).
    const existing = await getGmudRequest(voalleProtocol);
    // Na edição a regra de quem pode é a do bloco abaixo (autor, Comitê ou quem aprova).
    if (body.edicao !== true && !canEditGmudRequest(existing, actorEmail, canApprove)) {
      return res.status(403).json({
        success: false,
        message: 'Você não tem permissão para editar a GMUD de outro usuário.',
      });
    }
    // Formulário de criação para GMUD já registrada não regrava nada: a mudança passa pela edição e pelas travas dela.
    if (body.edicao !== true) {
      const bloqueioReenvio = motivoSemReenvio(existing);
      if (bloqueioReenvio) return res.status(409).json({ success: false, message: bloqueioReenvio });
    }

    // Edição (antes da decisão do Comitê): só autor, Comitê ou quem aprova; protocolo, tipo e categoria não mudam.
    const edicao = body.edicao === true;
    if (edicao) {
      const bloqueio = motivoSemEdicao(existing);
      if (bloqueio) {
        return res.status(existing ? 409 : 404).json({ success: false, message: bloqueio });
      }
      if (!(await gmudActorEhAutorOuComite(actor, existing))) {
        return res.status(403).json({ success: false, message: 'Somente o autor da GMUD ou o Comitê podem editá-la.' });
      }
      body.tipo = existing.tipo;
      body.categoria = existing.categoria;
      body.assignmentId = existing.assignmentId;
    }
    const createdByEmail = edicao
      ? existing.createdByEmail || actorEmail
      : actorEmail || String(body.solicitanteEmail ?? '');
    // Nova GMUD sempre confere as datas; na edição só quando a data de início foi mexida.
    const checarData = !existing || (edicao && String(body.dataInicio ?? '').slice(0, 10) !== String(existing.dataInicio ?? '').slice(0, 10));

    const exigeArea = body.categoria === 'sistemas_internos' || body.categoria === 'sistemas_externos';
    if ((!existing || edicao) && exigeArea && gmudAreasFromCategoriaData(body.categoriaData).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Selecione ao menos uma área impactada: são as áreas que serão avisadas quando a GMUD for aprovada.',
      });
    }

    const inicioJanela = `${String(body.dataInicio ?? '').slice(0, 10)} ${String(body.horaInicio ?? '00:00').slice(0, 5)}`;
    const fimJanela = `${String(body.dataFim ?? '').slice(0, 10)} ${String(body.horaFim ?? '00:00').slice(0, 5)}`;
    if ((!existing || edicao) && body.dataInicio && body.dataFim && fimJanela <= inicioJanela) {
      return res.status(400).json({ success: false, message: 'O fim da janela deve ser depois do início.' });
    }

    if (checarData && String(body.tipo ?? '').trim() === 'Programada') {
      const dataInicio = String(body.dataInicio ?? '').slice(0, 10);
      const minimo = minDataProgramada();
      if (dataInicio !== '' && dataInicio < minimo) {
        return res.status(400).json({
          success: false,
          message: `GMUD Programada só pode iniciar a partir de ${minimo.split('-').reverse().join('/')} (apresentação na terça + 7 dias).`,
        });
      }
    }

    // Pré-aprovada é rotina: sem apresentação nem antecedência, só não pode começar antes de hoje (Brasília).
    if (checarData && isPreAprovada(body.tipo)) {
      const dataInicio = String(body.dataInicio ?? '').slice(0, 10);
      const hoje = brazilNowNaive().slice(0, 10);
      if (dataInicio !== '' && dataInicio < hoje) {
        return res.status(400).json({
          success: false,
          message: `GMUD Pré-aprovada não pode iniciar antes de hoje (${hoje.split('-').reverse().join('/')}).`,
        });
      }
    }

    // Aprovação por área: toda área envolvida precisa ter quem aprove ANTES de registrar.
    let areasToApprove = [];
    if (!existing || edicao) {
      const labels = deriveApprovalAreas({
        tipo: body.tipo,
        categoria: body.categoria,
        categoriaData: body.categoriaData,
        recursosAdministrativos: body.recursosAdministrativos,
      });
      if (labels.length > 0) {
        areasToApprove = await resolveAreasWithApprovers(labels);
        // Na edição, áreas que já têm pedido de aprovação seguem como estão: só as NOVAS precisam de responsável.
        const jaPedidas = edicao ? new Set((await getAreaApprovals(voalleProtocol)).map((a) => a.areaId)) : new Set();
        const semResponsavel = areasToApprove
          .filter((a) => !jaPedidas.has(a.areaId) && (a.areaId === null || a.people.length === 0))
          .map((a) => a.label);
        if (semResponsavel.length > 0) {
          return res.status(422).json({
            success: false,
            message: `Sem responsável cadastrado para aprovar: ${semResponsavel.join(', ')}. Peça ao administrador para cadastrar em GMUD > Configurações.`,
          });
        }
      }
    }

    if (edicao) {
      // Atômica com a decisão do Comitê (409 se ele decidiu no meio) e já recria as aprovações das áreas.
      const result = await editGmudRequest(
        { ...body, voalleProtocol, createdByEmail },
        { areas: areasToApprove.filter((a) => a.areaId !== null), ttlDays: Number(process.env.GMUD_APPROVAL_TOKEN_TTL_DAYS) || 30 },
      );
      const campos = camposAlterados(existing, body);
      await logGmudEvent({
        voalleProtocol,
        type: 'editada',
        actor: gmudActorName(actor) || actorEmail,
        payload: { campos },
      });
      if (result.aprovacoesCriadas.length > 0) {
        // Só as áreas que entraram na edição são avisadas (as que já estavam chamadas não recebem de novo).
        const gmudRow = await getGmudRequest(voalleProtocol);
        void notifyGmudAreaApprovalWebhook({
          gmud: gmudRow,
          approvals: result.aprovacoesCriadas,
          avisos: [],
          recursosAdministrativos: body.recursosAdministrativos,
        });
      }
      return res.json({
        success: true,
        data: {
          id: result.id,
          voalleProtocol,
          camposAlterados: campos,
          areasAdicionadas: result.aprovacoesCriadas.map((a) => a.areaLabel),
        },
      });
    }
    const result = await createGmudRequest({ ...body, voalleProtocol, createdByEmail });
    await logGmudEvent({
      voalleProtocol,
      type: 'criada',
      actor: gmudActorName(actor) || createdByEmail,
      payload: { tipo: body.tipo ?? null, titulo: body.titulo ?? null },
    });

    // Pré-aprovada: não passa por aprovação. Já nasce liberada (agenda, vínculo de massivas, clientes em alerta).
    // Só na criação: reenviar ou editar uma GMUD existente nunca a aprova por esse caminho.
    if (!existing && isPreAprovada(body.tipo)) {
      await setGmudApproval({ voalleProtocol, statusComite: 'aprovada', aprovadoPor: 'Pré-aprovada' });
      await logGmudEvent({
        voalleProtocol,
        type: 'pre_aprovada',
        actor: gmudActorName(actor) || createdByEmail,
        payload: { serie: body.categoriaData?.serie ?? null },
      });
    }

    // Toda GMUD NOVA avisa (Chat + e-mail), com ou sem aprovação de área.
    let approvals = [];
    if (areasToApprove.length > 0) {
      try {
        approvals = await createAreaApprovals({
          protocol: voalleProtocol,
          areas: areasToApprove,
          ttlDays: Number(process.env.GMUD_APPROVAL_TOKEN_TTL_DAYS) || 30,
        });
      } catch (approvalError) {
        logger.error('[gmud-area-approval] Falha ao criar as aprovações das áreas:', { error: approvalError?.message });
        return res.status(500).json({
          success: false,
          message: 'A GMUD foi registrada, mas não foi possível criar as aprovações das áreas. Ela ficou bloqueada; avise o suporte.',
        });
      }
    }
    if (!existing) {
      // Emergencial não passa por aprovação de área, mas as áreas marcadas (impactadas/afetadas e
      // Executor/Validador/Observador) são avisadas por e-mail. Best-effort: área sem ninguém
      // cadastrado só deixa de receber — nunca bloqueia a Emergencial.
      let avisos = [];
      if (String(body.tipo ?? '').trim() === 'Emergencial' || isPreAprovada(body.tipo)) {
        try {
          const labels = deriveNotificationAreas({
            categoria: body.categoria,
            categoriaData: body.categoriaData,
            recursosAdministrativos: body.recursosAdministrativos,
          });
          const resolved = await resolveAreasWithApprovers(labels);
          avisos = resolved.flatMap((a) =>
            a.people.map((p) => ({ email: p.email, nome: p.name, area: a.label, papel: papelDaArea(body.recursosAdministrativos, a.label) })),
          );
        } catch (avisoError) {
          logger.warn('[gmud-approval-webhook] Falha ao resolver quem avisar na Emergencial:', { error: avisoError?.message });
        }
      }
      const gmudRow = await getGmudRequest(voalleProtocol);
      void notifyGmudAreaApprovalWebhook({ gmud: gmudRow, approvals, avisos, recursosAdministrativos: body.recursosAdministrativos });
    }

    return res.json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao registrar a GMUD.'),
    });
  }
});

// Relato enviado ao protocolo no Elleven pelo botão "Relato": fica também na linha do tempo da GMUD.
app.post('/api/gmud/:protocol/relato', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    const texto = String(req.body?.texto ?? '').trim().slice(0, 4000);
    if (texto === '') return res.status(400).json({ success: false, message: 'Relato vazio.' });
    const gmudRelato = await getGmudRequest(protocol);
    if (!gmudRelato) {
      return res.status(404).json({ success: false, message: 'GMUD não registrada na plataforma.' });
    }
    if (!(await gmudActorEhAutorOuComite(actor, gmudRelato))) {
      return res.status(403).json({ success: false, message: 'Somente o autor da GMUD ou o Comitê podem registrar relato.' });
    }
    await logGmudEvent({ voalleProtocol: protocol, type: 'relato', actor: gmudActorName(actor) || gmudActorEmail(actor), payload: { texto } });
    return res.json({ success: true });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao registrar o relato.'),
    });
  }
});

/** E-mail de quem está agindo (perfil ou identidade da sessão). */
function gmudActorEmail(actor) {
  return actor?.profile?.email || actor?.identity?.email || '';
}

/** Quem pode editar a GMUD e registrar relato nela: admin, quem aprova, o autor/solicitante ou o Comitê. */
async function gmudActorEhAutorOuComite(actor, gmud) {
  const perms = actor?.profile?.permissions ?? actor?.permissions ?? {};
  if (perms.isAdmin === true || perms.canApproveGmud === true) return true;
  const email = gmudActorEmail(actor);
  if (ehAutorDaGmud(gmud, email)) return true;
  const { members } = await getGmudCommittee();
  return podeDecidirComoComite({ members, email, ...gmudCommitteeOpts(actor) });
}

/** Admin da plataforma decide como Comitê mesmo sem estar na lista. */
function gmudCommitteeOpts(actor) {
  return { isAdmin: (actor?.profile?.permissions ?? actor?.permissions ?? {}).isAdmin === true };
}

// Fila de aprovação: GMUDs pendentes de decisão do Comitê (escopo completo). Só p/ membros do Comitê.
app.get('/api/gmud/pending', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    await assertGmudCommitteeMember(gmudActorEmail(actor), gmudCommitteeOpts(actor));
    const items = await listPendingGmuds();
    return res.json({ success: true, data: { items, total: items.length } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar as GMUDs pendentes.'),
    });
  }
});

// Contador de GMUDs pendentes (badge do menu). Só conta para membros do Comitê (demais recebem 0).
app.get('/api/gmud/pending-count', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    const isMember = await isGmudCommitteeMember(gmudActorEmail(actor), gmudCommitteeOpts(actor));
    const count = isMember ? await getPendingGmudCount() : 0;
    return res.json({ success: true, data: { count } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao contar GMUDs pendentes.'),
    });
  }
});

// Comitê da GMUD: id do item fixo (para gerir membros em Configurações), se quem pergunta decide
// como Comitê (membro ou admin) e quantos membros existem. Os e-mails dos membros só saem em
// /api/gmud/team-approvers (canConfigureGmud).
app.get('/api/gmud/committee', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    const { itemId, members } = await getGmudCommittee();
    return res.json({
      success: true,
      data: {
        itemId,
        membersCount: members.length,
        isMember: podeDecidirComoComite({ members, email: gmudActorEmail(actor), ...gmudCommitteeOpts(actor) }),
      },
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar o Comitê.'),
    });
  }
});

// Listas configuráveis do módulo GMUD (setores, equipes, sistemas…). Aberto a todos com canViewGmud.
app.get('/api/gmud/config-lists', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    const lists = await getGmudConfigLists();
    return res.json({ success: true, data: lists });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao carregar listas de configuração.',
    });
  }
});

// Adiciona item a uma lista configurável (requer canConfigureGmud ou isAdmin).
app.post('/api/gmud/config-lists', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canConfigureGmud', 'Voce nao tem permissao para configurar o modulo GMUD.');
    const body = req.body ?? {};
    const { listKey, label } = body;
    const createdBy = actor?.profile?.email || actor?.identity?.email || '';
    const item = await addGmudConfigItem(listKey, label, createdBy);
    return res.json({ success: true, data: item });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao adicionar item.',
    });
  }
});

// Remove (soft-delete) um item de uma lista configurável (requer canConfigureGmud ou isAdmin).
app.delete('/api/gmud/config-lists/:id', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canConfigureGmud', 'Voce nao tem permissao para configurar o modulo GMUD.');
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    const result = await deactivateGmudConfigItem(id);
    return res.json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao remover item.',
    });
  }
});

// ─── Aprovadores de equipe (matriz de e-mails) ───────────────────────────────

// GET /api/gmud/team-approvers — retorna todos os aprovadores agrupados por equipeId.
app.get('/api/gmud/team-approvers', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canConfigureGmud', 'Voce nao tem permissao para configurar o modulo GMUD.');
    const data = await getAllTeamApprovers();
    return res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao carregar aprovadores.',
    });
  }
});

// POST /api/gmud/team-approvers — adiciona uma pessoa a ser avisada numa área.
app.post('/api/gmud/team-approvers', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canConfigureGmud', 'Voce nao tem permissao para configurar o modulo GMUD.');
    const { areaId, userEmail, userDisplayName } = req.body ?? {};
    const createdBy = actor?.profile?.email || actor?.identity?.email || '';
    const listKey = await getConfigListKey({ areaId });
    assertPodeGerirLista(listKey, gmudCommitteeOpts(actor));
    const result = await addTeamApprover({ areaId, userEmail, userDisplayName, createdBy });
    if (listKey === COMMITTEE_LIST_KEY) {
      logger.info('[gmud-comite] Pessoa incluída no Comitê', { por: createdBy, email: result.userEmail });
    }
    return res.status(201).json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao adicionar aprovador.',
    });
  }
});

// DELETE /api/gmud/team-approvers/:id — remove um aprovador.
app.delete('/api/gmud/team-approvers/:id', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canConfigureGmud', 'Voce nao tem permissao para configurar o modulo GMUD.');
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    const listKey = await getConfigListKey({ approverRowId: id });
    assertPodeGerirLista(listKey, gmudCommitteeOpts(actor));
    const result = await removeTeamApprover(id);
    if (listKey === COMMITTEE_LIST_KEY) {
      logger.info('[gmud-comite] Pessoa retirada do Comitê', { por: gmudActorEmail(actor), linha: id });
    }
    return res.json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao remover aprovador.',
    });
  }
});

// ─── Fluxogramas GMUD ────────────────────────────────────────────────────────

app.get('/api/gmud/:protocol/flowchart', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    const flowchart = await getGmudFlowchart(protocol);
    return res.json({ success: true, data: flowchart });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao carregar o fluxograma.',
    });
  }
});

app.post('/api/gmud/:protocol/flowchart/generate', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao.');
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    if (!isGeminiConfigured()) {
      return res.status(503).json({ success: false, message: 'Assistente IA não configurado no servidor (GEMINI_API_KEY ausente).' });
    }
    const description = String(req.body?.description ?? '').trim();
    const gmudContext = String(req.body?.gmudContext ?? '').trim() || null;
    if (!description || description.length < 20) {
      return res.status(400).json({ success: false, message: 'Descrição deve ter pelo menos 20 caracteres.' });
    }

    const actor = gmudActorName(req.user);
    const { mermaidSource, model, warnings } = await generateGmudFlowchart(description, gmudContext);

    // Salva automaticamente como rascunho de IA
    const flowchart = await saveGmudFlowchart({
      voalleProtocol: protocol,
      mermaidSource,
      origin: 'ai',
      reviewStatus: 'draft',
      aiModel: model,
      aiWarnings: warnings,
      createdBy: actor,
    });

    // Registra na trilha (best-effort)
    logGmudEvent({ voalleProtocol: protocol, type: 'fluxograma_criado', actor, payload: { origin: 'ai', model } }).catch(() => {});

    return res.json({ success: true, data: { flowchart, warnings } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao gerar o fluxograma.',
    });
  }
});

app.put('/api/gmud/:protocol/flowchart', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao.');
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    const mermaidSource = String(req.body?.mermaidSource ?? '').trim();
    if (!mermaidSource) {
      return res.status(400).json({ success: false, message: 'Fonte Mermaid é obrigatória.' });
    }
    const VALID_ORIGINS = new Set(['ai', 'manual', 'imported']);
    const origin = VALID_ORIGINS.has(req.body?.origin) ? req.body.origin : 'manual';
    const actor = gmudActorName(req.user);

    const flowchart = await saveGmudFlowchart({
      voalleProtocol: protocol,
      mermaidSource,
      origin,
      reviewStatus: req.body?.reviewStatus === 'reviewed' ? 'reviewed' : 'draft',
      createdBy: actor,
    });

    logGmudEvent({ voalleProtocol: protocol, type: 'fluxograma_atualizado', actor, payload: { origin, version: flowchart.version } }).catch(() => {});

    return res.json({ success: true, data: flowchart });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao salvar o fluxograma.',
    });
  }
});

app.delete('/api/gmud/:protocol/flowchart', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canApproveGmud', 'Somente membros do Comitê podem remover fluxogramas.');
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    const result = await deleteGmudFlowchart(protocol);
    const actor = gmudActorName(req.user);
    logGmudEvent({ voalleProtocol: protocol, type: 'fluxograma_removido', actor, payload: {} }).catch(() => {});
    return res.json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao remover o fluxograma.',
    });
  }
});

app.post('/api/gmud/:protocol/flowchart/assist', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao.');
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    if (!isGeminiConfigured()) {
      return res.status(503).json({ success: false, message: 'Assistente IA não configurado no servidor (GEMINI_API_KEY ausente).' });
    }
    const VALID_TYPES = new Set(['checklist', 'risks', 'summary']);
    const type = String(req.body?.type ?? '');
    if (!VALID_TYPES.has(type)) {
      return res.status(400).json({ success: false, message: 'Tipo de assistência inválido. Use: checklist, risks ou summary.' });
    }
    const description = String(req.body?.description ?? '').trim();
    const gmudContext = String(req.body?.gmudContext ?? '').trim() || null;
    if (!description || description.length < 10) {
      return res.status(400).json({ success: false, message: 'Descrição insuficiente.' });
    }

    const { result, model } = await assistGmudFlowchart(type, description, gmudContext);
    return res.json({ success: true, data: { result, model, type, generatedByAI: true } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha na assistência de IA.',
    });
  }
});

// ─── Anexos GMUD ─────────────────────────────────────────────────────────────

app.get('/api/gmud/:protocol/attachments', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Sem permissão para visualizar GMUDs.');
    const protocol = Number.parseInt(req.params.protocol, 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    const attachments = await listGmudAttachments(protocol);
    return res.json({ success: true, data: attachments });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao listar anexos.',
    });
  }
});

app.post('/api/gmud/:protocol/attachments', gmudUpload.single('file'), async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Sem permissão para visualizar GMUDs.');
    const protocol = Number.parseInt(req.params.protocol, 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Nenhum arquivo enviado ou tipo não permitido (PDF, PNG, JPG, WEBP).' });
    }
    if (!GMUD_ALLOWED_MIMETYPES.has(req.file.mimetype)) {
      fs.rmSync(req.file.path, { force: true });
      return res.status(400).json({ success: false, message: 'Tipo de arquivo não permitido.' });
    }
    const uploadedBy = actor?.profile?.displayName || actor?.profile?.email || actor?.identity?.email || null;
    const description = String(req.body?.description ?? '').trim() || null;
    const attachment = await addGmudAttachment({
      voalleProtocol: protocol,
      filenameOriginal: req.file.originalname,
      filenameStored: req.file.filename,
      mimetype: req.file.mimetype,
      sizeBytes: req.file.size,
      description,
      uploadedBy,
    });
    // best-effort: falha no evento não desfaz o upload
    logGmudEvent({ voalleProtocol: protocol, eventType: 'anexo_adicionado', actor: uploadedBy, payload: { attachmentId: attachment.id, filename: req.file.originalname } })
      .catch((e) => console.warn('[gmud] evento anexo_adicionado falhou:', e?.message));
    return res.status(201).json({ success: true, data: attachment });
  } catch (error) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao salvar anexo.',
    });
  }
});

app.get('/api/gmud/attachments/:id/file', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Sem permissão para visualizar GMUDs.');
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ success: false, message: 'ID de anexo inválido.' });
    }
    const attachment = await getGmudAttachment(id);
    const filePath = path.join(GMUD_UPLOADS_ROOT, String(attachment.voalleProtocol), attachment.filenameStored);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Arquivo não encontrado no servidor.' });
    }
    res.setHeader('Content-Type', attachment.mimetype);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(attachment.filenameOriginal)}"`);
    res.setHeader('Content-Length', attachment.sizeBytes);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao servir arquivo.',
    });
  }
});

app.delete('/api/gmud/attachments/:id', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Sem permissão para visualizar GMUDs.');
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ success: false, message: 'ID de anexo inválido.' });
    }
    const deleted = await softDeleteGmudAttachment(id);
    // Remove o arquivo do filesystem após confirmar o soft-delete
    const filePath = path.join(GMUD_UPLOADS_ROOT, String(deleted.voalleProtocol), deleted.filenameStored);
    fs.rmSync(filePath, { force: true });
    const actorName = actor?.profile?.displayName || actor?.profile?.email || actor?.identity?.email || null;
    logGmudEvent({ voalleProtocol: deleted.voalleProtocol, eventType: 'anexo_removido', actor: actorName, payload: { attachmentId: deleted.id } })
      .catch((e) => console.warn('[gmud] evento anexo_removido falhou:', e?.message));
    return res.json({ success: true, data: { id: deleted.id } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao remover anexo.',
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

// Decisão do Comitê + status de execução de uma GMUD (só no nosso banco; não reflete no Elleven).
app.post('/api/gmud/approval', async (req, res) => {
  try {
    const body = req.body ?? {};
    // Decidir (aprovar/negar/reabrir) é do Comitê: basta estar na lista de membros (Configurações
    // da GMUD) e ver o módulo, ou ser admin. Status de execução, CAB, RNC e encerramento no
    // Elleven seguem com canApproveGmud.
    let actor;
    if (changesCommitteeDecision(body.statusComite)) {
      actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
      await assertGmudCommitteeMember(gmudActorEmail(actor), gmudCommitteeOpts(actor));
    } else if (ehSomenteCancelamento(body)) {
      // Cancelar: quem decide (canApproveGmud, admin ou membro do Comitê) OU o autor da própria GMUD.
      actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
      const perms = actor?.profile?.permissions ?? {};
      let podeCancelar = perms.isAdmin === true || perms.canApproveGmud === true;
      if (!podeCancelar) {
        const { members } = await getGmudCommittee();
        podeCancelar = podeDecidirComoComite({ members, email: gmudActorEmail(actor), ...gmudCommitteeOpts(actor) });
      }
      if (!podeCancelar) {
        const alvo = Number.parseInt(String(body.voalleProtocol ?? ''), 10);
        const gmud = Number.isFinite(alvo) && alvo > 0 ? await getGmudRequest(alvo) : null;
        if (!ehAutorDaGmud(gmud, gmudActorEmail(actor))) {
          return res.status(403).json({
            success: false,
            message: 'Somente o autor da GMUD ou o Comitê podem cancelá-la.',
          });
        }
        // O autor só cancela com o protocolo aberto e a execução não iniciada; depois disso, é do Comitê.
        const bloqueioAutor = motivoAutorNaoPodeCancelar(gmud);
        if (bloqueioAutor) return res.status(409).json({ success: false, message: bloqueioAutor });
      }
    } else {
      actor = await requireSplittersPermission(req, 'canApproveGmud', 'Voce nao tem permissao para aprovar GMUDs.');
    }
    const voalleProtocol = Number.parseInt(String(body.voalleProtocol ?? ''), 10);
    if (!Number.isFinite(voalleProtocol) || voalleProtocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    const aprovadoPor =
      actor?.profile?.displayName || actor?.profile?.email || actor?.identity?.email || '';
    const result = await setGmudApproval({
      voalleProtocol,
      statusComite: body.statusComite,
      statusExec: body.statusExec,
      dataCab: body.dataCab,
      rnc: body.rnc,
      aprovadoPor,
      ellevenEncerrado:
        body.ellevenEncerrado && typeof body.ellevenEncerrado === 'object'
          ? { status: String(body.ellevenEncerrado.status ?? '') }
          : null,
    });
    for (const type of result.changes ?? []) {
      await logGmudEvent({
        voalleProtocol,
        type,
        actor: aprovadoPor,
        payload: type === 'encerrada_elleven'
          ? { motivo: String(body.ellevenEncerrado?.status ?? '') }
          : { dataCab: body.dataCab ?? null, rnc: body.rnc ?? null },
      });
    }
    // Comitê (ou admin) aprovou: as áreas que ainda não responderam são aprovadas junto e a GMUD
    // fica liberada. Vale também ao salvar de novo uma GMUD já aprovada que tinha área pendente.
    if (body.statusComite === 'aprovada') {
      const auto = await approvePendingAreasWithCommittee({
        protocol: voalleProtocol,
        byName: aprovadoPor,
        byEmail: gmudActorEmail(actor),
      });
      for (const area of auto.areas) {
        await logGmudEvent({
          voalleProtocol,
          type: 'area_aprovada_comite',
          actor: aprovadoPor,
          payload: { area, automatica: true },
        });
      }
      result.areasAprovadas = auto.areas;
    }
    return res.json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao registrar a aprovação.'),
    });
  }
});

// ─── Aprovação por área ──────────────────────────────────────────────────────
// Cada área marcada na GMUD aprova antes do Comitê; basta uma pessoa da área. Se uma área nega,
// a GMUD fica negada e o protocolo é cancelado no Elleven.

/** Antes de abrir o protocolo no Elleven: confere se toda área da GMUD tem quem aprove. */
app.post('/api/gmud/approval-areas/check', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para registrar GMUDs.');
    const body = req.body ?? {};
    const labels = deriveApprovalAreas({
      tipo: body.tipo,
      categoria: body.categoria,
      categoriaData: body.categoriaData,
      recursosAdministrativos: body.recursosAdministrativos,
    });
    const areas = await resolveAreasWithApprovers(labels);
    const semResponsavel = areas.filter((a) => a.areaId === null || a.people.length === 0).map((a) => a.label);
    return res.json({
      success: true,
      data: { areas: areas.map((a) => ({ label: a.label, pessoas: a.people.length })), semResponsavel },
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao conferir as áreas da GMUD.'),
    });
  }
});

// A decisão da área é feita DENTRO da GMUD, com login (o link público por código saiu em 12/2026).

// Pedidos de área esperando a decisão de quem está logado (sino da plataforma).
app.get('/api/gmud/area-approvals/mine', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    const items = await listPendingAreaApprovalsFor(gmudActorEmail(actor));
    return res.json({ success: true, data: { items } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar suas aprovações pendentes.'),
    });
  }
});

/** Negou: a GMUD fica negada e o protocolo é cancelado no Elleven (sem sessão, via gateway). */
async function denyGmudAfterAreaDenial(result) {
  const quem = `Área ${result.areaLabel} — ${result.decidedByName}`;
  await setGmudApproval({ voalleProtocol: result.protocol, statusComite: 'negada', aprovadoPor: quem });
  const cancel = await cancelGmudInElleven({
    assignmentId: result.assignmentId,
    description: buildAreaDenialDescription({ areaLabel: result.areaLabel, byName: result.decidedByName }),
  });
  if (cancel.ok) {
    const closed = await setGmudApproval({ voalleProtocol: result.protocol, ellevenEncerrado: { status: 'negada' } });
    for (const type of closed.changes ?? []) {
      await logGmudEvent({ voalleProtocol: result.protocol, type, actor: quem, payload: { motivo: 'negada' } });
    }
    return true;
  }
  await logGmudEvent({
    voalleProtocol: result.protocol,
    type: 'cancelamento_elleven_falhou',
    actor: quem,
    payload: { motivo: cancel.reason ?? null },
  });
  logger.warn('[gmud-area-approval] GMUD negada, mas o cancelamento no Elleven não foi concluído.', {
    protocol: result.protocol,
    reason: cancel.reason,
  });
  return false;
}

// A aprovação das áreas NÃO aprova a GMUD: com todas as áreas aprovadas ela segue pendente da
// aprovação final do Comitê (fila do Comitê). Só a reprovação de uma área age sozinha (nega e cancela).

// Quem responde pela área aprova ou reprova dentro da GMUD.
app.post('/api/gmud/:protocol/area-approvals/:areaId/decide', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    const { decision, motivo } = req.body ?? {};
    const result = await decideAreaApprovalAsUser({
      protocol: Number.parseInt(String(req.params.protocol ?? ''), 10),
      areaId: Number.parseInt(String(req.params.areaId ?? ''), 10),
      email: gmudActorEmail(actor),
      name: gmudActorName(actor),
      decision,
      motivo,
    });
    await logGmudEvent({
      voalleProtocol: result.protocol,
      type: result.decision === 'aprovada' ? 'area_aprovada' : 'area_negada',
      actor: result.decidedByName,
      payload: { area: result.areaLabel, motivo: result.motivo, email: result.decidedByEmail },
    });
    let canceladoNoElleven = null;
    if (result.decision === 'negada') {
      canceladoNoElleven = await denyGmudAfterAreaDenial(result);
    }
    return res.json({
      success: true,
      data: { decision: result.decision, area: result.areaLabel, areasStatus: result.areasStatus, canceladoNoElleven },
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao registrar a decisão da área.'),
    });
  }
});

// O Comitê (ou admin) aprova em nome de uma área que não respondeu, para a GMUD não ficar parada.
app.post('/api/gmud/:protocol/area-approvals/:areaId/override', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    await assertGmudCommitteeMember(gmudActorEmail(actor), gmudCommitteeOpts(actor));
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    const areaId = Number.parseInt(String(req.params.areaId ?? ''), 10);
    const byName = gmudActorName(actor);
    const byEmail = actor?.profile?.email || actor?.identity?.email || '';
    const result = await overrideAreaApproval({ protocol, areaId, byName, byEmail });
    await logGmudEvent({
      voalleProtocol: protocol,
      type: 'area_aprovada_comite',
      actor: byName || byEmail,
      payload: { area: result.areaLabel },
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao aprovar em nome da área.'),
    });
  }
});

/** Nome legível de quem executou a ação (trilha da GMUD). */
function gmudActorName(actor) {
  return actor?.profile?.displayName || actor?.profile?.email || actor?.identity?.email || '';
}

// Timeout para queries no Voalle (ERP Postgres) — evita que o endpoint /indicators
// fique pendurado indefinidamente quando o banco está travado ou sobrecarregado.
const VOALLE_QUERY_TIMEOUT_MS = Number(process.env.VOALLE_QUERY_TIMEOUT_MS || 8000);

/** Todas as GMUDs do Voalle (histórico completo) — base dos indicadores. */
async function fetchVoalleGmudRows(protocol = null) {
  const params = [GMUD_INCIDENT_TYPE_ID];
  let extra = '';
  if (protocol) {
    params.push(protocol);
    extra = ' AND ai.protocol = $2';
  }
  const result = await pool.query(
    { text:
      `SELECT ai.protocol::bigint AS protocol,
              ai.assignment_id::bigint AS assignment_id,
              a.title,
              a.description,
              ai.date_to_start AS opened_at,
              ai.responsible_final_date AS sla_date,
              a.conclusion_date,
              ai.incident_status_id AS status_id,
              ist.title AS status,
              pe.name AS requester,
              pe.email AS requester_email
         FROM erp.assignment_incidents ai
         JOIN erp.assignments a ON a.id = ai.assignment_id
         LEFT JOIN erp.incident_status ist ON ist.id = ai.incident_status_id
         LEFT JOIN erp.people pe ON pe.id = ai.person_id
        WHERE ai.incident_type_id = $1${extra}`,
      values: params,
      query_timeout: VOALLE_QUERY_TIMEOUT_MS,
    },
  );
  return (result.rows ?? []).map((r) => ({
    protocol: Number(r.protocol),
    assignmentId: r.assignment_id != null ? Number(r.assignment_id) : null,
    title: r.title ?? '',
    description: r.description ?? '',
    openedAt: r.opened_at ? new Date(r.opened_at).toISOString() : null,
    slaDate: r.sla_date ? new Date(r.sla_date).toISOString() : null,
    conclusionDate: r.conclusion_date ? new Date(r.conclusion_date).toISOString() : null,
    statusId: r.status_id != null ? Number(r.status_id) : null,
    status: r.status ?? '',
    requester: r.requester ?? '',
    requesterEmail: r.requester_email ?? '',
  }));
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

// Indicadores de GMUD: histórico do Voalle (foto de agora + fluxo do período) e dados da plataforma.
app.get('/api/gmud/indicators', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const today = new Date();
    const defaultFrom = new Date(today.getFullYear(), today.getMonth() - 11, 1);
    const fmt = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const from = ISO_DAY.test(String(req.query?.from ?? '')) ? String(req.query.from) : fmt(defaultFrom);
    const to = ISO_DAY.test(String(req.query?.to ?? '')) ? String(req.query.to) : fmt(today);
    if (from > to) return res.status(400).json({ success: false, message: 'Período inválido.' });

    const VALID_CATEGORIAS = new Set(['rede_externa', 'sistemas_internos', 'sistemas_externos']);
    const categoriaFilter = VALID_CATEGORIAS.has(String(req.query?.categoria ?? '')) ? String(req.query.categoria) : null;

    // F-03: busca Voalle e dados da plataforma em paralelo; cada lado tolera falha do outro.
    let voalle = null;
    let voalleError = null;
    let platform = null;
    let platformError = null;

    await Promise.allSettled([
      fetchVoalleGmudRows().then((rows) => { voalle = aggregateVoalle(rows, { from, to }); })
        .catch((err) => { voalleError = err instanceof Error ? err.message : 'Dados do Voalle indisponíveis.'; }),
      Promise.all([
        listGmudRequestsCreatedBetween(from, to),
        listGmudEventsBetween(from, to),
      ]).then(async ([requestsAll, events]) => {
        const requests = categoriaFilter
          ? requestsAll.filter((r) => (r.categoria ?? 'rede_externa') === categoriaFilter)
          : requestsAll;
        const protocols = requests.map((r) => r.voalleProtocol);
        const protocolSet = new Set(protocols);
        const filteredEvents = categoriaFilter ? events.filter((e) => protocolSet.has(e.voalleProtocol)) : events;
        const links = await getLinksWithAffected(protocols);
        platform = aggregatePlatform(requests, filteredEvents, links);
      }).catch((err) => { platformError = err instanceof Error ? err.message : 'Dados da plataforma indisponíveis.'; }),
    ]);

    return res.json({ success: true, data: { from, to, categoria: categoriaFilter, generatedAt: today.toISOString(), voalle, voalleError, platform, platformError } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao calcular os indicadores de GMUD.'),
    });
  }
});

// Exportação CSV dos dados de plataforma no período (com filtro opcional de categoria).
app.get('/api/gmud/indicators/export.csv', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const today = new Date();
    const fmt = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const defaultFrom = new Date(today.getFullYear(), today.getMonth() - 11, 1);
    const from = ISO_DAY.test(String(req.query?.from ?? '')) ? String(req.query.from) : fmt(defaultFrom);
    const to = ISO_DAY.test(String(req.query?.to ?? '')) ? String(req.query.to) : fmt(today);
    if (from > to) return res.status(400).json({ success: false, message: 'Período inválido.' });

    const VALID_CATEGORIAS = new Set(['rede_externa', 'sistemas_internos', 'sistemas_externos']);
    const categoriaFilter = VALID_CATEGORIAS.has(String(req.query?.categoria ?? '')) ? String(req.query.categoria) : null;

    let requests = await listGmudRequestsCreatedBetween(from, to);
    if (categoriaFilter) {
      requests = requests.filter((r) => (r.categoria ?? 'rede_externa') === categoriaFilter);
    }

    const COLS = [
      'Protocolo', 'Tipo', 'Assunto', 'Categoria', 'Título', 'POP/Site',
      'Ambiente afetado', 'Comunica cliente', 'Impacto parada',
      'Status comitê', 'Status execução', 'Data início', 'Hora início', 'Data fim', 'Hora fim',
      'Data CAB', 'RNC', 'Encerrado status', 'Encerrado em', 'Criado em',
    ];

    const csvEsc = (v) => {
      const s = v == null ? '' : String(v).replace(/"/g, '""');
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s}"` : s;
    };

    const rows = [COLS.join(',')];
    for (const r of requests) {
      rows.push([
        r.voalleProtocol, r.tipo, r.assunto, r.categoria ?? 'rede_externa',
        r.titulo, r.popSite,
        Array.isArray(r.ambienteAfetado) ? r.ambienteAfetado.join(';') : '',
        r.comunicaCliente, r.impactoParada,
        r.statusComite, r.statusExec,
        r.dataInicio, r.horaInicio, r.dataFim, r.horaFim,
        r.dataCab, r.rnc, r.ellevenEncerradoStatus, r.ellevenEncerradoEm, r.createdAt,
      ].map(csvEsc).join(','));
    }

    const filename = `gmud_indicadores_${from}_${to}${categoriaFilter ? `_${categoriaFilter}` : ''}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send('﻿' + rows.join('\r\n'));
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao exportar indicadores de GMUD.',
    });
  }
});

// Detalhe de uma GMUD: dados do Voalle + escopo da plataforma + trilha + massivas vinculadas.
app.get('/api/gmud/:protocol/detail', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    const [voalle] = await fetchVoalleGmudRows(protocol);
    if (!voalle) return res.status(404).json({ success: false, message: 'GMUD não encontrada no Voalle.' });
    const [request, events, links, areaApprovals] = await Promise.all([
      getGmudRequest(protocol),
      getGmudEvents(protocol),
      getLinksWithAffected([protocol]),
      // Com o e-mail de quem vê: liga o Aprovar/Reprovar nas áreas pelas quais a pessoa responde.
      getAreaApprovals(protocol, gmudActorEmail(actor)),
    ]);
    return res.json({ success: true, data: { voalle, request, events, links, areaApprovals } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar a GMUD.'),
    });
  }
});

/** Status atual do protocolo no Elleven (id + título), por protocolo — para o relato não mudar o status. */
async function fetchGmudEllevenStatus(protocols) {
  const ids = protocols.filter((p) => Number.isFinite(p) && p > 0);
  const map = new Map();
  if (ids.length === 0) return map;
  const result = await pool.query(
    `SELECT ai.protocol::bigint AS protocol,
            ai.assignment_id::bigint AS assignment_id,
            ai.incident_status_id AS status_id,
            ist.title AS status
       FROM erp.assignment_incidents ai
       LEFT JOIN erp.incident_status ist ON ist.id = ai.incident_status_id
      WHERE ai.incident_type_id = $1 AND ai.protocol = ANY($2::bigint[])`,
    [GMUD_INCIDENT_TYPE_ID, ids],
  );
  for (const r of result.rows ?? []) {
    map.set(Number(r.protocol), {
      assignmentId: r.assignment_id != null ? Number(r.assignment_id) : null,
      statusId: r.status_id != null ? Number(r.status_id) : null,
      status: r.status ?? '',
    });
  }
  return map;
}

// Agenda de GMUDs: aprovadas com janela no intervalo [from, to] (YYYY-MM-DD).
app.get('/api/gmud/agenda', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const items = await listScheduledGmuds({ from: req.query?.from, to: req.query?.to });
    const statusByProtocol = await fetchGmudEllevenStatus(items.map((i) => i.voalleProtocol));
    const enriched = items.map((i) => {
      const elleven = statusByProtocol.get(i.voalleProtocol) ?? null;
      return {
        ...i,
        assignmentId: i.assignmentId ?? elleven?.assignmentId ?? null,
        ellevenStatusId: elleven?.statusId ?? null,
        ellevenStatus: elleven?.status ?? '',
      };
    });
    return res.json({ success: true, data: { items: enriched } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar a agenda de GMUDs.'),
    });
  }
});

/**
 * Reunião semanal de GMUDs (só leitura): o que foi feito numa semana (`feitoDe`..`feitoAte`) e o que vem na
 * outra (`vemDe`..`vemAte`), datas AAAA-MM-DD. Só GMUDs registradas na plataforma — a janela fica no nosso
 * banco; as legadas (só no Voalle) não têm janela. Regras em lib/gmudReuniaoSemanal.js.
 */
app.get('/api/gmud/reuniao-semanal', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const range = parseReuniaoSemanalQuery(req.query);
    const [feitoRows, vemRows, events] = await Promise.all([
      listGmudsWithWindowBetween(range.feitoDe, range.feitoAte),
      listGmudsWithWindowBetween(range.vemDe, range.vemAte),
      listGmudReagendadaEvents(),
    ]);
    // Reagendadas para fora da semana do "feito": estavam marcadas para ela e a janela atual não cruza mais.
    const moved = reagendadasParaFora(events, new Set(feitoRows.map((r) => r.voalleProtocol)), range.feitoDe, range.feitoAte);
    const movedRows = moved.size > 0 ? await listGmudRequestsByProtocols([...moved.keys()]) : [];
    const protocols = [...new Set([...feitoRows, ...vemRows, ...movedRows].map((r) => r.voalleProtocol))];
    const [ellevenByProtocol, extrasByProtocol] = await Promise.all([
      fetchGmudEllevenStatus(protocols),
      getGmudExtrasByProtocols(protocols),
    ]);
    const data = buildReuniaoSemanal({
      feitoRows,
      vemRows,
      moved,
      movedRows,
      ellevenByProtocol,
      extrasByProtocol,
      reagendadas: new Set(events.map((e) => e.voalleProtocol)),
      agoraNaive: brazilNowNaive(),
    });
    return res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar a reunião semanal de GMUDs.'),
    });
  }
});

// Reagendamento da janela (só no nosso banco). O relato no protocolo do Elleven é enviado pelo
// frontend em seguida, com o status atual do protocolo (devolvido aqui) para não alterá-lo.
app.post('/api/gmud/reschedule', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canApproveGmud', 'Voce nao tem permissao para reagendar GMUDs.');
    const body = req.body ?? {};

    // F-02: valida janela de datas via validateGmudDateWindow (testável em gmudValidation.test.js).
    const dateWindowError = validateGmudDateWindow(body.dataInicio, body.dataFim, body.horaInicio, body.horaFim);
    if (dateWindowError) {
      return res.status(400).json({ success: false, message: dateWindowError });
    }

    const result = await rescheduleGmud({
      voalleProtocol: body.voalleProtocol,
      dataInicio: body.dataInicio,
      horaInicio: body.horaInicio,
      dataFim: body.dataFim,
      horaFim: body.horaFim,
    });
    const elleven = (await fetchGmudEllevenStatus([result.voalleProtocol])).get(result.voalleProtocol) ?? null;
    const reagendadoPor = gmudActorName(actor);
    await logGmudEvent({
      voalleProtocol: result.voalleProtocol,
      type: 'reagendada',
      actor: reagendadoPor,
      payload: { previous: result.previous, next: result.next },
    });
    return res.json({
      success: true,
      data: {
        ...result,
        assignmentId: result.assignmentId ?? elleven?.assignmentId ?? null,
        ellevenStatusId: elleven?.statusId ?? null,
        reagendadoPor,
      },
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao reagendar a GMUD.'),
    });
  }
});

// Vínculo GMUD ↔ massiva (lista / criar / remover). Só no nosso banco.
app.get('/api/gmud/:protocol/links', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    if (!Number.isFinite(protocol) || protocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    const links = await getMassivaLinks(protocol);
    return res.json({ success: true, data: { links } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao carregar os vínculos.'),
    });
  }
});

app.post('/api/gmud/link', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para vincular massivas.');
    const body = req.body ?? {};
    const gmudProtocol = Number.parseInt(String(body.gmudProtocol ?? ''), 10);
    const massivaProtocol = Number.parseInt(String(body.massivaProtocol ?? ''), 10);
    if (!Number.isFinite(gmudProtocol) || gmudProtocol <= 0 || !Number.isFinite(massivaProtocol) || massivaProtocol <= 0) {
      return res.status(400).json({ success: false, message: 'Informe o protocolo da GMUD e da massiva.' });
    }
    // Guard de "disponibilização": só vincula massiva a GMUD aprovada pelo Comitê E pelas áreas.
    // Pendente/negada (ou sem registro local) é bloqueada — backstop do bloqueio do front.
    const approvalState = await getGmudApprovalState(gmudProtocol);
    if (!isGmudAprovadaFinal(approvalState?.statusComite, approvalState?.statusAreas)) {
      const motivo =
        approvalState?.statusComite === 'negada' || approvalState?.statusAreas === 'negada'
          ? 'A GMUD foi negada.'
          : approvalState?.statusComite === 'aprovada'
            ? 'A GMUD ainda aguarda a aprovação das áreas.'
            : 'A GMUD ainda não foi aprovada pelo Comitê.';
      return res.status(409).json({
        success: false,
        message: `${motivo} O vínculo de massivas libera somente após a aprovação.`,
      });
    }
    const createdByEmail = actor?.profile?.email || actor?.identity?.email || '';
    const result = await addMassivaLink({ gmudProtocol, massivaProtocol, createdByEmail });
    await logGmudEvent({ voalleProtocol: gmudProtocol, type: 'massiva_vinculada', actor: gmudActorName(actor), payload: { massivaProtocol } });
    return res.json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao vincular a massiva.'),
    });
  }
});

app.delete('/api/gmud/link', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para desvincular massivas.');
    const body = req.body ?? {};
    const gmudProtocol = Number.parseInt(String(body.gmudProtocol ?? ''), 10);
    const massivaProtocol = Number.parseInt(String(body.massivaProtocol ?? ''), 10);
    if (!Number.isFinite(gmudProtocol) || gmudProtocol <= 0 || !Number.isFinite(massivaProtocol) || massivaProtocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolos inválidos.' });
    }
    const result = await removeMassivaLink({ gmudProtocol, massivaProtocol });
    await logGmudEvent({ voalleProtocol: gmudProtocol, type: 'massiva_desvinculada', actor: gmudActorName(actor), payload: { massivaProtocol } });
    return res.json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao desvincular a massiva.'),
    });
  }
});

// ---------------------------------------------------------------------------
// GMUD — Clientes corporativos para HSM D-7
// Uso exclusivo do N8N (cron diário). Protegido por N8N_INTERNAL_SECRET.
// Retorna GMUDs aprovadas cuja data_inicio = hoje + daysAhead (padrão 7) com
// seus clientes corporativos no site (pop_site) para disparo de HSM.
// ---------------------------------------------------------------------------
// ─── Clientes da GMUD em assignment_clients (gatilho do aviso ao cliente) ───────────────────────────
// Desligado por padrão (GMUD_CLIENTES_SYNC_ENABLED=true liga; começa em simulação, GMUD_CLIENTES_SYNC_DRY_RUN=false grava).
let eventSuppressedStore = null;
function getEventSuppressedStore() {
  if (!eventSuppressedStore) {
    eventSuppressedStore = createEventSuppressedStore({
      host: process.env.MASSIVA_MYSQL_HOST,
      port: process.env.MASSIVA_MYSQL_PORT,
      user: process.env.MASSIVA_MYSQL_USER,
      password: process.env.MASSIVA_MYSQL_PASSWORD,
      database: process.env.MASSIVA_MYSQL_DATABASE,
    });
  }
  return eventSuppressedStore;
}

// ─── Lista de clientes ao COR (corporativos + ponto a ponto/fibra apagada), por e-mail via N8N ─────────────────
// Desligada por padrão (GMUD_COR_LISTA_ENABLED=true liga; começa em simulação, GMUD_COR_LISTA_DRY_RUN=false envia).
let gmudCorListaService = null;
function getGmudCorLista() {
  if (gmudCorListaService) return gmudCorListaService;
  const { clientsSource } = getGmudClientSync();
  gmudCorListaService = createGmudCorListaService({
    gmudSource: { listCandidates: (nowNaive) => listGmudsForCorLista(nowNaive) },
    eventsSource: { latestByTypes: (protocols, types) => getLatestGmudEventsByTypes(protocols, types), log: (event) => logGmudEvent(event) },
    clientsSource,
    recipientsSource: { list: () => listGmudCorRecipients() },
    sender: createCorListaSender(),
    env: process.env,
    logger,
  });
  return gmudCorListaService;
}

let gmudClientSyncParts = null;
function getGmudClientSync() {
  if (gmudClientSyncParts) return gmudClientSyncParts;
  const store = createGmudClientSyncStore({
    host: process.env.MASSIVA_MYSQL_HOST,
    port: process.env.MASSIVA_MYSQL_PORT,
    user: process.env.MASSIVA_MYSQL_USER,
    password: process.env.MASSIVA_MYSQL_PASSWORD,
    database: process.env.MASSIVA_MYSQL_DATABASE,
  });
  const gateway = createGmudGatewayClient({ env: process.env });
  const clientsSource = createGmudClientsSource({
    pool,
    baseQuery: SPLITTERS_BASE_QUERY,
    normalizeEscopoRotas,
    rowMatchesEscopoRotas,
    normalizeClientesSemSplitter,
  });
  const service = createGmudClientSyncService({
    store,
    gateway,
    suppressed: getEventSuppressedStore(),
    env: process.env,
    logger,
    gmudSource: {
      listCandidates: (nowNaive) => listGmudsForClientSync(nowNaive),
      getByProtocol: (protocol) => getGmudRequest(protocol),
    },
    clientsSource,
  });
  gmudClientSyncParts = { store, gateway, service, clientsSource };
  return gmudClientSyncParts;
}

// ─── Reinclusão: cliente que ficou de fora de um evento volta quando o outro evento fecha ────────────────
// Desligada por padrão (EVENT_REINCLUSION_ENABLED=true liga; começa em simulação, EVENT_REINCLUSION_DRY_RUN=false grava).
let eventReinclusionParts = null;
function getEventReinclusion() {
  if (eventReinclusionParts) return eventReinclusionParts;
  const suppressed = getEventSuppressedStore();
  const { store: gmudSyncStore, gateway } = getGmudClientSync();
  const service = createEventReinclusionService({
    store: suppressed,
    conflictsStore: massivaClientConflictsStore,
    gateway,
    env: process.env,
    logger,
    eventInfo: {
      async get(group) {
        if (group.eventType === 'gmud') {
          const states = await gmudSyncStore.listStates();
          const st = states.get(group.eventProtocol);
          const gmud = await getGmudRequest(group.eventProtocol);
          return {
            open: st?.status === GMUD_SYNC_STATUS.INCLUIDA,
            assignmentId: gmud?.assignmentId ?? null,
            finishDateNaive: st?.windowEnd ?? null,
          };
        }
        const [info, finish] = await Promise.all([
          suppressed.getMassivaEventInfo([group.eventProtocol]),
          suppressed.getAssignmentFinishDates([group.eventProtocol]),
        ]);
        const i = info.get(group.eventProtocol);
        return {
          open: i?.open === true,
          assignmentId: i?.assignmentId ?? group.rows.find((r) => r.assignmentId)?.assignmentId ?? null,
          finishDateNaive: finish.get(group.eventProtocol) ?? null,
        };
      },
    },
    followUp: {
      // Massiva: o cliente reincluído também entra na cópia local da lista de afetados (verificação de sinal).
      massiva: (x) => massivaHistoryStore.registerAffectedClients(x),
      gmud: (x) => gmudSyncStore.markReincluded(x),
    },
  });
  eventReinclusionParts = { suppressed, gateway, service };
  return eventReinclusionParts;
}

// Registra os clientes que ficaram de fora de uma MASSIVA por já estarem em outro evento (histórico + fila de reinclusão).
app.post('/api/massiva/clientes-excluidos', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewMassiva', 'Voce nao tem permissao para operar massivas.');
    const body = req.body ?? {};
    const eventProtocol = Number.parseInt(String(body.protocol ?? ''), 10);
    if (!Number.isFinite(eventProtocol) || eventProtocol <= 0) {
      return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    }
    const clients = (Array.isArray(body.clients) ? body.clients : []).slice(0, 20000);
    const suppressed = getEventSuppressedStore();
    if (!(await suppressed.isReady())) return res.json({ success: true, data: { inserted: 0, skipped: 'tabela_ausente' } });
    const result = await suppressed.add({
      eventType: 'massiva',
      eventProtocol,
      assignmentId: Number.parseInt(String(body.assignmentId ?? ''), 10) || null,
      reason: String(body.reason ?? '').slice(0, 2000) || null,
      finishDateNaive: /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(String(body.finishDate ?? '')) ? String(body.finishDate).replace('T', ' ').slice(0, 19) : null,
      nowNaive: brazilNowNaive(),
      clients: clients.map((c) => ({
        contractId: Number(c?.contractId),
        pppoe: c?.pppoe,
        corporate: c?.corporate === true,
        blockedByProtocol: Number(c?.blockedByProtocol) > 0 ? Number(c.blockedByProtocol) : null,
        blockedByType: c?.blockedByType === 'gmud' || c?.blockedByType === 'massiva' ? c.blockedByType : null,
      })),
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao registrar os clientes excluídos.'),
    });
  }
});

// Quem ficou de fora deste evento ("já estava em outro evento") e se já foi reincluído.
app.get('/api/eventos/:tipo/:protocolo/clientes-excluidos', async (req, res) => {
  try {
    const tipo = String(req.params.tipo ?? '');
    if (tipo !== 'massiva' && tipo !== 'gmud') return res.status(400).json({ success: false, message: 'Tipo de evento inválido.' });
    await requireSplittersPermission(req, tipo === 'gmud' ? 'canViewGmud' : 'canViewMassiva', 'Voce nao tem permissao para ver estes clientes.');
    const protocolo = Number.parseInt(String(req.params.protocolo ?? ''), 10);
    if (!Number.isFinite(protocolo) || protocolo <= 0) return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    const suppressed = getEventSuppressedStore();
    const items = (await suppressed.isReady()) ? await suppressed.listForEvent(tipo, protocolo) : [];
    return res.json({ success: true, data: { items } });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao consultar os clientes excluídos do evento.'),
    });
  }
});

app.get('/api/eventos/reinclusao/status', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    return res.json({ success: true, data: await getEventReinclusion().service.getStatus() });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao consultar o estado da reinclusão.'),
    });
  }
});

// Clientes hoje sinalizados por alguma GMUD (para as telas mostrarem "GMUD" em vez de massiva).
app.get('/api/gmud-clientes/ativos', async (_req, res) => {
  try {
    const { store } = getGmudClientSync();
    const items = (await store.isReady()) ? await store.listActiveClients() : [];
    return res.json({ success: true, data: { items } });
  } catch (error) {
    return res.status(500).json({ success: false, message: safeErrorMessage(error, 'Falha ao consultar os clientes de GMUD.') });
  }
});

// Consultas de clientes impactados do formulário: limite por usuário e cache curto da lista (até 10 mil clientes).
const gmudClientesEstimativaLimitador = createLimitador({ max: 120, janelaMs: 60_000 });
const gmudClientesListaLimitador = createLimitador({ max: 30, janelaMs: 60_000 });
const gmudClientesListaCache = createCacheCurto({ ttlMs: 60_000, maxEntradas: 20 });
const MSG_LIMITE_CONSULTA_CLIENTES = 'Muitas consultas de clientes em pouco tempo. Aguarde um minuto e tente de novo.';

// Estimativa de clientes impactados ENQUANTO o formulário é preenchido (a GMUD ainda não existe): recebe o
// escopo (POP/Site, afunilamento e clientes escolhidos à mão) e conta quem seria afetado. Só leitura.
app.post('/api/gmud/clientes-impactados/estimativa', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    if (!gmudClientesEstimativaLimitador.tentar(gmudActorEmail(actor) || req.ip)) {
      return res.status(429).json({ success: false, message: MSG_LIMITE_CONSULTA_CLIENTES });
    }
    const valido = validarEscopoClientes(req.body);
    if (!valido.ok) return res.status(400).json({ success: false, message: valido.message });
    const { popSite, escopoRotas, escopoSiteInteiro, clientesSemSplitter } = valido.escopo;
    if (popSite === '') return res.json({ success: true, data: { applicable: true, pronto: false } });
    const { clientsSource } = getGmudClientSync();
    const found = await clientsSource.listClients({
      popSite,
      // O formulário sempre informa: sem marcar "site inteiro", escolher só o POP/Site não impacta ninguém.
      categoriaData: { escopoRotas, escopoSiteInteiro, clientesSemSplitter },
    });
    if (!found.ok) return res.json({ success: true, data: { applicable: true, pronto: false, erro: found.reason } });
    return res.json({
      success: true,
      data: {
        applicable: true,
        pronto: true,
        total: found.clients.length,
        corporativos: found.clients.filter((c) => c.corporate).length,
        // Acima disto o envio ao usuários-afetados não inclui a GMUD (GMUD_CLIENTES_SYNC_MAX_CLIENTES).
        limite: readGmudClientSyncConfig(process.env).maxClientsPerGmud,
      },
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao estimar os clientes impactados.'),
    });
  }
});

// Lista dos clientes impactados (popup do formulário): mesmo escopo da estimativa, mas devolve quem são.
app.post('/api/gmud/clientes-impactados/lista', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para ver as GMUDs.');
    if (!gmudClientesListaLimitador.tentar(gmudActorEmail(actor) || req.ip)) {
      return res.status(429).json({ success: false, message: MSG_LIMITE_CONSULTA_CLIENTES });
    }
    const valido = validarEscopoClientes(req.body);
    if (!valido.ok) return res.status(400).json({ success: false, message: valido.message });
    const { popSite, escopoRotas, escopoSiteInteiro, clientesSemSplitter } = valido.escopo;
    if (popSite === '') return res.json({ success: true, data: { pronto: false, total: 0, truncado: false, clientes: [] } });
    // Mesmo escopo repetido (reabrir o popup, paginar, outra aba) sai do cache curto, sem nova ida ao gateway.
    const chave = chaveEscopoClientes(valido.escopo);
    const emCache = gmudClientesListaCache.get(chave);
    if (emCache) return res.json({ success: true, data: emCache });
    const { clientsSource } = getGmudClientSync();
    const found = await clientsSource.listClients({
      popSite,
      categoriaData: { escopoRotas, escopoSiteInteiro, clientesSemSplitter },
    });
    if (!found.ok) return res.json({ success: true, data: { pronto: false, total: 0, truncado: false, clientes: [], erro: found.reason } });
    const data = { pronto: true, ...serializeClientesLista(found.clients) };
    gmudClientesListaCache.set(chave, data);
    return res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao listar os clientes impactados.'),
    });
  }
});

// Impacto de uma GMUD em clientes: do histórico (se já foi incluída) ou estimado pelo escopo (cache de 5 min).
const gmudImpactEstimateCache = new Map();
app.get('/api/gmud/:protocol/clientes-impactados', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    const protocol = Number.parseInt(String(req.params.protocol ?? ''), 10);
    if (!Number.isFinite(protocol) || protocol <= 0) return res.status(400).json({ success: false, message: 'Protocolo inválido.' });
    const { store, clientsSource } = getGmudClientSync();
    const gmud = await getGmudRequest(protocol);
    if (!gmud) return res.status(404).json({ success: false, message: 'GMUD não registrada na plataforma.' });
    if (!isGmudNetwork(gmud)) return res.json({ success: true, data: { applicable: false } });

    const summary = (await store.isReady()) ? await store.getClientSummary(protocol) : null;
    if (summary) return res.json({ success: true, data: { applicable: true, source: 'historico', ...summary } });

    const cached = gmudImpactEstimateCache.get(protocol);
    if (cached && Date.now() - cached.at < 5 * 60_000) return res.json({ success: true, data: cached.data });
    const found = await clientsSource.listClients(gmud);
    if (!found.ok) return res.json({ success: true, data: { applicable: true, source: 'estimativa', erro: found.reason } });
    const data = {
      applicable: true,
      source: 'estimativa',
      status: 'nao_incluida',
      total: found.clients.length,
      corporativos: found.clients.filter((c) => c.corporate).length,
      deForaPorOutroEvento: 0,
      windowEnd: null,
    };
    gmudImpactEstimateCache.set(protocol, { at: Date.now(), data });
    return res.json({ success: true, data });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao calcular os clientes impactados da GMUD.'),
    });
  }
});

// Estado do job: configuração, última execução, erros e quantos clientes de GMUD estão ativos.
app.get('/api/gmud/cor-lista/status', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    return res.json({ success: true, data: await getGmudCorLista().getStatus() });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao consultar o envio da lista ao COR.'),
    });
  }
});

// Cria (sob demanda) o item fixo "COR" da lista de destinatários; as pessoas entram por /api/gmud/team-approvers.
app.post('/api/gmud/cor/item', async (req, res) => {
  try {
    const actor = await requireSplittersPermission(req, 'canConfigureGmud', 'Voce nao tem permissao para configurar o modulo GMUD.');
    const createdBy = actor?.profile?.email || actor?.identity?.email || '';
    const result = await ensureGmudCorItem(createdBy);
    return res.status(result.created ? 201 : 200).json({ success: true, data: result });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao criar a lista do COR.'),
    });
  }
});

app.get('/api/gmud/clientes-sync/status', async (req, res) => {
  try {
    await requireSplittersPermission(req, 'canViewGmud', 'Voce nao tem permissao para acessar o modulo GMUD.');
    const status = await getGmudClientSync().service.getStatus();
    return res.json({ success: true, data: status });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message: safeErrorMessage(error, 'Falha ao consultar o estado dos clientes da GMUD.'),
    });
  }
});

app.get('/api/gmud/corporate-hsm-preview', async (req, res) => {
  try {
    const secret = (process.env.N8N_INTERNAL_SECRET ?? '').trim();
    const provided = (req.headers['x-internal-secret'] ?? '').trim();
    if (!secret || !provided || provided !== secret) {
      return res.status(401).json({ success: false, message: 'Não autorizado.' });
    }

    const daysAhead = Math.max(1, Math.min(30, Number.parseInt(String(req.query.daysAhead ?? '7'), 10) || 7));

    // Só GMUD de rede ainda aberta (cancelada no Elleven ou de Sistemas com POP/Site gravado não avisa ninguém).
    const gmudRows = (await listGmudUpcomingForHsm(daysAhead)).filter(recebeHsmCorporativo);

    if (!gmudRows.length) {
      return res.json({ success: true, gmudCount: 0, data: [] });
    }

    const CORPORATE_INSIGNIAS = ['contrato corporativo', 'contrato corporativo pme'];
    const placeholders = CORPORATE_INSIGNIAS.map(() => '$1').join(', ');

    const corporateQuery = `
      SELECT DISTINCT
        client.name          AS nome,
        client.cell_phone_1  AS telefone,
        contract.id::text    AS contrato,
        auth_contract.user   AS pppoe
      FROM authentication_sites site
      INNER JOIN authentication_access_points ap
          ON ap.authentication_site_id = site.id
      INNER JOIN authentication_splitters ps
          ON ps.authentication_access_point_id = ap.id
      INNER JOIN authentication_splitter_ports psp
          ON psp.authentication_splitter_id = ps.id
         AND psp.deleted = FALSE
      INNER JOIN authentication_splitters ss
          ON ss.id = psp.children_authentication_splitter_id
      INNER JOIN authentication_splitter_ports ssp
          ON ssp.authentication_splitter_id = ss.id
         AND ssp.deleted = FALSE
         AND ssp.busy = TRUE
      INNER JOIN authentication_contracts auth_contract
          ON auth_contract.id = ssp.authentication_contract_id
      INNER JOIN contracts contract
          ON contract.id = auth_contract.contract_id
      INNER JOIN people client
          ON client.id = contract.client_id
      INNER JOIN insignias insig
          ON insig.id = client.insignia_id
      WHERE UPPER(TRIM(site.title)) = UPPER(TRIM($1))
        AND LOWER(TRIM(COALESCE(insig.title, ''))) = ANY($2::text[])
        AND client.cell_phone_1 IS NOT NULL
        AND TRIM(client.cell_phone_1) != ''
    `;

    // GMUD afunilada (ponto de acesso/slot/PON/splitter): mesma base de conexões da massiva, filtrada
    // em memória com a regra de slot/PON dela. O AP vai no SQL; o restante, nas linhas do AP.
    const scopedQuery = `
      SELECT
        base."NOME CLIENTE"                  AS nome,
        base."CELULAR"                       AS telefone,
        base."CONTRATO ID[CLIENTE]"::text    AS contrato,
        base."USUÁRIO[CLIENTE]"              AS pppoe,
        base."PONTO DE ACESSO CODE",
        base."PONTO DE ACESSO",
        base."CÓDIGO[SPLT.SECUNDARIO]",
        base."SPLT.SECUNDARIO",
        base."SLOT[SPLT.SECUNDARIO]",
        base."PORTA EXTRAÍDA[SPLT.SECUNDARIO]",
        base."PORTA[SPLT.PRIMARIO]"
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE UPPER(TRIM(base."SITE")) = UPPER(TRIM($1))
        AND COALESCE(NULLIF(base."PONTO DE ACESSO CODE", ''), base."PONTO DE ACESSO") = ANY($2::text[])
        AND base."ID CONEXAO[CLIENTE]" IS NOT NULL
        AND base."CORPORATIVO" IS TRUE
        AND base."OCUPADO:[SPLT.SECUNDARIO]" IS TRUE
        AND base."CELULAR" IS NOT NULL
        AND TRIM(base."CELULAR") <> ''
    `;

    const results = await Promise.all(
      gmudRows.map(async (gmud) => {
        let clientes = [];
        try {
          const rotas = gmud.escopoRotas ?? [];
          // Mesma regra da lista que a tela mostra: só o POP/Site, sem "site inteiro" marcado, não impacta ninguém.
          const origem = origemClientesHsm(gmud);
          const { rows } = origem === 'nenhum'
            ? { rows: [] }
            : origem === 'rotas'
              ? await pool.query(scopedQuery, [gmud.popSite, [...new Set(rotas.map((r) => r.apCode))]])
              : await pool.query(corporateQuery, [gmud.popSite, CORPORATE_INSIGNIAS]);
          const seen = new Set();
          for (const r of origem === 'rotas' ? rows.filter((row) => rowMatchesEscopoRotas(row, rotas)) : rows) {
            const cliente = {
              nome: (r.nome ?? '').trim(),
              telefone: (r.telefone ?? '').trim(),
              contrato: (r.contrato ?? '').trim(),
              pppoe: (r.pppoe ?? '').trim(),
            };
            const key = `${cliente.nome}|${cliente.telefone}|${cliente.contrato}|${cliente.pppoe}`;
            if (seen.has(key)) continue;
            seen.add(key);
            clientes.push(cliente);
          }
        } catch (err) {
          logger.error('[gmud-corporate-hsm] Falha ao buscar clientes do site:', { site: gmud.popSite, error: err.message });
        }
        return {
          gmud: { ...gmud, escopoTexto: formatEscopoRotas(gmud.escopoRotas) },
          clienteCount: clientes.length,
          clientes,
        };
      }),
    );

    const withClients = results.filter((r) => r.clientes.length > 0);
    return res.json({ success: true, gmudCount: withClients.length, data: withClients });
  } catch (error) {
    logger.error('[gmud-corporate-hsm] Erro no endpoint:', { error: error?.message });
    return res.status(500).json({ success: false, message: safeErrorMessage(error, 'Erro ao buscar GMUDs para HSM.') });
  }
});

app.put('/api/admin/isa-config', async (req, res) => {
  try {
    const actor = await requireIsaAdminAccess(req);
    const resetToDefault = req.body?.resetToDefault === true;

    let config;
    if (resetToDefault) {
      config = await resetIsaPromptConfig();
    } else {
      const rawSections = req.body?.sections;
      if (!rawSections || typeof rawSections !== 'object' || Array.isArray(rawSections)) {
        return res.status(400).json({
          success: false,
          message: 'Campo sections obrigatorio para salvar a configuracao da ISA.',
        });
      }

      config = await saveIsaPromptConfig({
        sections: rawSections,
        updatedByUid: actor.profile.uid,
        updatedByEmail: actor.profile.email || actor.identity.email,
      });
    }

    return res.json({
      success: true,
      data: config,
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Falha ao salvar a configuracao da ISA.',
    });
  }
});

app.post('/api/isa/planning-assistant/chat', async (req, res) => {
  try {
    const message = normalizeAssistantText(req.body?.message);
    const splitterCode = normalizeAssistantText(req.body?.splitterCode);
    const conversationHistory = Array.isArray(req.body?.conversationHistory)
      ? req.body.conversationHistory
          .slice(-20)
          .map((turn) => ({
            userPrompt: normalizeAssistantText(turn?.userPrompt),
            assistantSummary: {
              conclusao: normalizeAssistantText(turn?.assistantSummary?.conclusao),
              decisao_operacional: normalizeAssistantText(turn?.assistantSummary?.decisao_operacional),
              acao_prioritaria: normalizeAssistantText(turn?.assistantSummary?.acao_prioritaria),
              recomendacao: normalizeAssistantText(turn?.assistantSummary?.recomendacao),
            },
          }))
          .filter((turn) => turn.userPrompt !== '')
      : [];
    const straightRadiusMeters = coercePositiveInt(
      req.body?.straightRadiusMeters,
      500,
    );
    const maxRouteMeters = coercePositiveInt(
      req.body?.maxRouteMeters,
      200,
    );

    if (message === '') {
      return res.status(400).json({
        success: false,
        message: 'Campo message obrigatorio.',
      });
    }

    if (!isPlanningAssistantConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Assistente ISA nao configurado no servidor.',
      });
    }

    const [context, promptConfig] = await Promise.all([
      buildPlanningAssistantContext({
        splitterCode,
        straightRadiusMeters,
        maxRouteMeters,
      }),
      readIsaPromptConfig(),
    ]);

    const result = await askPlanningAssistant({
      question: message,
      context,
      promptSections: Object.fromEntries(
        (promptConfig?.sections ?? []).map((section) => [section.key, section.value]),
      ),
      promptMeta: {
        source: promptConfig?.source,
        version: promptConfig?.version,
      },
      conversationHistory,
    });

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.json({
      success: true,
      structuredAnswer: result.structured,
      model: result.model,
      contextPreview: {
        splitterCode: context?.splitter?.code ?? splitterCode,
        splitterTitle: context?.splitter?.title ?? null,
        found: context?.splitter?.found ?? splitterCode === '',
      },
    });
  } catch (error) {
    logger.error('planning_assistant_chat_error', { error });
    const statusCode = Number(error?.statusCode ?? 500);
    return res.status(Number.isFinite(statusCode) ? statusCode : 500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Falha ao consultar o assistente ISA.',
    });
  }
});

app.get(['/api/splitters-by-code/:code', '/api/splitters-by-code'], async (req, res) => {
  try {
    const code = resolveSplitterCodeParam(req);
    if (!code) {
      return res.status(400).json({ success: false, message: 'Parametro code obrigatorio.' });
    }

    const query = `
      SELECT DISTINCT ON (base."ID[SPLT.SECUNDARIO]")
          base.*
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE (
        TRIM(base."CÓDIGO[SPLT.SECUNDARIO]"::text) = TRIM($1::text)
        OR TRIM(base."SPLT.SECUNDARIO"::text) = TRIM($1::text)
      )
      ORDER BY base."ID[SPLT.SECUNDARIO]" ASC
      LIMIT 1;
    `;

    const result = await queryWithTransientRetry(query, [code], {
      retries: 1,
      delayMs: 180,
    });

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Splitter não encontrado.' });
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error('Erro ao buscar splitter por código:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});


app.get(['/api/splitters/:code/connections', '/api/splitters/connections'], async (req, res) => {
  try {
    const code = resolveSplitterCodeParam(req);
    if (!code) {
      return res.status(400).json({ success: false, message: 'Parametro code obrigatorio.' });
    }
    
    const query = `
      SELECT base.*
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE (
        TRIM(base."CÓDIGO[SPLT.SECUNDARIO]"::text) = TRIM($1::text)
        OR TRIM(base."SPLT.SECUNDARIO"::text) = TRIM($1::text)
      )
      ORDER BY base."PORTA SPLITTER[SPLT.SECUNDARIO]" ASC;
    `;
    
    const result = await pool.query(query, [code]);
    
    res.json({
      success: true,
      data: result.rows
    });
  } catch (error) {
    console.error('Erro ao buscar conexões detalhadas:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ── Análise de redistribuição em condomínios ──────────────────────────────────
// Para cada condomínio+bloco, identifica clientes que estão conectados em um
// splitter de andar diferente do seu apartamento, quando existe um splitter mais
// próximo (em andar) com portas disponíveis.
// ───────────────────────────────────────────────────────────────────────────────
app.get('/api/splitters/condo-redistribution', async (req, res) => {
  try {
    // Uma ÚNICA query que traz todos os clientes de condomínio com dados do splitter.
    // A lógica de agrupamento e comparação é feita em JS (mais rápido que N queries).
    const allCondoQuery = `
      SELECT
        base."CÓDIGO[SPLT.SECUNDARIO]"        AS splitter_code,
        base."SPLT.SECUNDARIO"                AS splitter_title,
        base."CAPACIDADE[SPLT.SECUNDARIO]"    AS out_ports,
        base."BUSY_COUNT"                     AS busy_count,
        base."NOME CONDOMÍNIO"                AS condo_name,
        base."TIPO LOCAL"                     AS tipo_local,
        base."NOME CLIENTE"                   AS client_name,
        base."USUÁRIO[CLIENTE]"               AS pppoe_user,
        base."ENDERECO COMPLE."               AS complement,
        base."RUA"                            AS client_street,
        base."NUMERO"                         AS client_number,
        base."CELULAR"                        AS client_phone,
        base."ID CONEXAO[CLIENTE]"            AS connection_id,
        base."SITE"                           AS site,
        base."CIDADE[SITE]"                   AS city
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE base."TIPO LOCAL" = 'CONDOMÍNIO'
        AND base."CAPACIDADE[SPLT.SECUNDARIO]" IS NOT NULL
      ORDER BY base."NOME CONDOMÍNIO", base."CÓDIGO[SPLT.SECUNDARIO]"
    `;
    const result = await pool.query(allCondoQuery);
    const rows = result.rows;

    if (rows.length === 0) {
      return res.json({ success: true, opportunities: [], pendingFloorInfo: [], stats: { condos: 0, splitters: 0, clientsAnalyzed: 0, opportunitiesFound: 0, pendingCount: 0 } });
    }

    // 1. Construir mapa de splitters únicos (deduplica linhas de clientes)
    /** @type {Map<string, { code: string, title: string, outPorts: number, busyCount: number, availablePorts: number, condoName: string, block: string|null, floor: number|null }>} */
    const splitterMap = new Map();
    for (const row of rows) {
      const code = (row.splitter_code ?? '').trim();
      if (code && !splitterMap.has(code)) {
        const outPorts = Number(row.out_ports ?? 0);
        const busyCount = Number(row.busy_count ?? 0);
        splitterMap.set(code, {
          code,
          title: (row.splitter_title ?? '').trim(),
          outPorts,
          busyCount,
          availablePorts: Math.max(0, outPorts - busyCount),
          condoName: normalizeCondoNameForGrouping(row.condo_name),
          block: extractBlockFromTitle(row.splitter_title),
          floor: extractFloorFromTitle(row.splitter_title),
          city: (row.city ?? '').trim(),
          site: (row.site ?? '').trim(),
        });
      }
    }

    // 2. Agrupar splitters por condomínio normalizado + bloco.
    //    RES. (residências individuais) são excluídos: não têm andar por natureza
    //    e não fazem parte da análise de redistribuição vertical.
    //    normalizeCondoNameForGrouping remove o sufixo de andar (ex: "- 8°")
    //    para que splitters do mesmo edifício/bloco mas de andares diferentes
    //    caiam no mesmo grupo.
    /** @type {Map<string, Array<{ code: string, title: string, outPorts: number, busyCount: number, availablePorts: number, condoName: string, block: string|null, floor: number }>>} */
    const groups = new Map();
    for (const s of splitterMap.values()) {
      // RES. (residência) e ALÇ° (alçapão/forro) ignorados em toda a análise
      if (isResidenceTitle(s.title) || isAlcapaoTitle(s.title)) continue;
      const key = `${s.condoName}|||${s.block ?? '__SEM_BLOCO__'}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    }

    // 3. Filtrar grupos com >= 2 splitters
    const relevantGroups = new Map();
    for (const [key, splitters] of groups) {
      if (splitters.length >= 2) relevantGroups.set(key, splitters);
    }

    // Códigos de splitters que pertencem a um grupo relevante
    const relevantCodes = new Set();
    for (const splitters of relevantGroups.values()) {
      for (const s of splitters) relevantCodes.add(s.code);
    }

    // 4. Analisar cada cliente
    const opportunities = [];
    /** @type {Array<{ client: object, currentSplitter: object, condoName: string, pendingReason: 'splitter_sem_andar' | 'cliente_sem_complemento' }>} */
    const pendingFloorInfo = [];
    const pendingClientsSeen = new Set(); // evita duplicar o mesmo cliente
    let totalClientsAnalyzed = 0;

    for (const row of rows) {
      const clientName = (row.client_name ?? '').trim();
      if (!clientName) continue; // linha sem cliente (porta vazia)

      const splitterCode = (row.splitter_code ?? '').trim();
      if (!relevantCodes.has(splitterCode)) continue; // splitter não está em grupo relevante

      totalClientsAnalyzed++;

      const currentSplitter = splitterMap.get(splitterCode);
      if (!currentSplitter) continue;

      const pppoeUser = (row.pppoe_user ?? '').trim();
      const complement = (row.complement ?? '').trim();
      const clientFloor = extractFloorFromComplement(complement);

      // RES. = residência individual (sem andar por natureza) e ALÇ° = alçapão/forro
      // (andar conhecido, colocado deliberadamente). Ambos ignorados por completo:
      // não geram pendência nem oportunidade.
      if (isResidenceTitle(currentSplitter.title) || isAlcapaoTitle(currentSplitter.title)) continue;

      // Cliente sem andar identificável no complemento
      if (clientFloor === null) {
        if (!pendingClientsSeen.has(pppoeUser)) {
          pendingClientsSeen.add(pppoeUser);
          pendingFloorInfo.push({
            client: { name: clientName, pppoeUser, complement, phone: (row.client_phone ?? '').trim(), connectionId: row.connection_id },
            currentSplitter: { code: currentSplitter.code, title: currentSplitter.title },
            condoName: currentSplitter.condoName,
            city: currentSplitter.city,
            site: currentSplitter.site,
            pendingReason: 'cliente_sem_complemento',
          });
        }
        continue;
      }

      // Splitter sem andar cadastrado no título (só COND./ED. chegam aqui)
      if (currentSplitter.floor === null) {
        if (!pendingClientsSeen.has(pppoeUser)) {
          pendingClientsSeen.add(pppoeUser);
          pendingFloorInfo.push({
            client: { name: clientName, pppoeUser, complement, phone: (row.client_phone ?? '').trim(), connectionId: row.connection_id },
            currentSplitter: { code: currentSplitter.code, title: currentSplitter.title },
            condoName: currentSplitter.condoName,
            city: currentSplitter.city,
            site: currentSplitter.site,
            pendingReason: 'splitter_sem_andar',
          });
        }
        continue;
      }

      const clientBlock = extractBlockFromComplement(complement);

      // Bloco do cliente vs bloco do splitter
      if (clientBlock && currentSplitter.block && clientBlock !== currentSplitter.block) continue;

      const currentDistance = Math.abs(clientFloor - currentSplitter.floor);

      // Encontrar grupo deste splitter
      const groupKey = `${currentSplitter.condoName}|||${currentSplitter.block ?? '__SEM_BLOCO__'}`;
      const groupSplitters = relevantGroups.get(groupKey);
      if (!groupSplitters) continue;

      // Encontrar melhor candidato (mais próximo do andar do cliente, com portas livres)
      let bestCandidate = null;
      let bestDistance = currentDistance;

      for (const candidate of groupSplitters) {
        if (candidate.code === splitterCode) continue;
        if (candidate.availablePorts <= 0) continue;
        if (candidate.floor === null) continue; // candidato sem andar cadastrado — ignorar
        if (clientBlock && candidate.block && clientBlock !== candidate.block) continue;

        const candidateDistance = Math.abs(clientFloor - candidate.floor);
        if (candidateDistance < bestDistance) {
          bestDistance = candidateDistance;
          bestCandidate = candidate;
        }
      }

      if (bestCandidate) {
        opportunities.push({
          client: {
            name: clientName,
            pppoeUser,
            complement,
            floor: clientFloor,
            block: clientBlock,
            street: (row.client_street ?? '').trim(),
            number: (row.client_number ?? '').trim(),
            phone: (row.client_phone ?? '').trim(),
            connectionId: row.connection_id,
          },
          currentSplitter: {
            code: currentSplitter.code,
            title: currentSplitter.title,
            floor: currentSplitter.floor,
            block: currentSplitter.block,
          },
          suggestedSplitter: {
            code: bestCandidate.code,
            title: bestCandidate.title,
            floor: bestCandidate.floor,
            block: bestCandidate.block,
            availablePorts: bestCandidate.availablePorts,
          },
          floorDifference: {
            current: currentDistance,
            suggested: bestDistance,
            improvement: currentDistance - bestDistance,
          },
          condoName: currentSplitter.condoName,
          city: currentSplitter.city,
          site: currentSplitter.site,
        });
      }
    }

    // 5. Ordenar por maior melhoria descendente
    opportunities.sort((a, b) => b.floorDifference.improvement - a.floorDifference.improvement);

    // 6. Ordenar pendências: primeiro os de splitter sem andar, depois os sem complemento
    pendingFloorInfo.sort((a, b) => {
      if (a.pendingReason === b.pendingReason) return a.condoName.localeCompare(b.condoName);
      return a.pendingReason === 'splitter_sem_andar' ? -1 : 1;
    });

    const uniqueCondos = new Set(opportunities.map((o) => o.condoName));

    res.json({
      success: true,
      opportunities,
      pendingFloorInfo,
      stats: {
        condos: uniqueCondos.size,
        splitters: splitterMap.size,
        clientsAnalyzed: totalClientsAnalyzed,
        opportunitiesFound: opportunities.length,
        pendingCount: pendingFloorInfo.length,
      },
    });
  } catch (error) {
    logger.error('[condo-redistribution] Erro na análise:', { error: error.message, stack: error.stack });
    res.status(500).json({ success: false, error: error.message });
  }
});

// Disparo manual de notificação de redistribuição para o CAOC
app.post('/api/splitters/condo-redistribution/notify', async (req, res) => {
  try {
    const { opportunities } = req.body ?? {};
    if (!Array.isArray(opportunities) || opportunities.length === 0) {
      return res.status(400).json({ success: false, message: 'Nenhuma oportunidade enviada.' });
    }

    const result = await notifyCondoRedistributionWebhook(opportunities);
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[condo-redistribution-notify] Erro ao notificar:', { error: error.message });
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/clientes/:id', async (req, res) => {
  try {
    const authId = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(authId) || authId <= 0) {
      return res.status(400).json({ success: false, message: 'ID de cliente inválido.' });
    }

    const query = `
      SELECT base.*
      FROM (${SPLITTERS_BASE_QUERY}) base
      WHERE base."ID CONEXAO[CLIENTE]" = $1
      ORDER BY base."PORTA SPLITTER[SPLT.SECUNDARIO]" ASC
      LIMIT 1;
    `;

    const result = await pool.query(query, [authId]);
    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Cliente não encontrado.' });
    }

    return res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Erro ao buscar cliente por ID:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Patrimônios (equipamentos: roteador, ONU etc.) do cliente — banco principal.
// O parâmetro é o `client_id` (= people.id = cliente.clientId no app), NÃO o
// authenticationId da rota /clientes/:id. Cancelados ficam de fora.
const CLIENTE_PATRIMONIES_QUERY = `
SELECT
    p.client_id          AS "clientId",
    p.contract_id        AS "contractId",
    c.contract_number    AS "contractNumber",
    ct.title             AS "contractTypeTitle",
    c.v_status           AS "contractStatus",
    p.title              AS "patrimonyTitle",
    p.serial_number      AS "serialNumber",
    p.tag_number         AS "tagNumber",
    p.mac                AS "mac"
FROM patrimonies p
INNER JOIN people pe          ON pe.id = p.client_id
INNER JOIN contracts c        ON c.id  = p.contract_id
INNER JOIN contract_types ct  ON ct.id = c.contract_type_id
WHERE c.v_status <> 'Cancelado'
  AND p.client_id = $1
ORDER BY p.mac ASC
`;

app.get('/api/clientes/:clientId/patrimonios', async (req, res) => {
  try {
    const clientId = Number.parseInt(String(req.params.clientId), 10);
    if (!Number.isFinite(clientId) || clientId <= 0) {
      return res.status(400).json({ success: false, message: 'client_id inválido.' });
    }

    const result = await pool.query(CLIENTE_PATRIMONIES_QUERY, [clientId]);
    return res.json({
      success: true,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (error) {
    console.error('Erro ao buscar patrimônios do cliente:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// Visão de frota de equipamentos (agregações sobre patrimonies — banco principal)
// ---------------------------------------------------------------------------

// População base: mesma da consulta por cliente (patrimonies ativos, contrato
// não cancelado). Agregamos no SQL para não trazer ~centenas de milhares de
// linhas; o tipo (roteador/ONU) e o Pareto são derivados no frontend.
const EQUIP_BASE_FROM = `
FROM patrimonies p
INNER JOIN people pe          ON pe.id = p.client_id
INNER JOIN contracts c        ON c.id  = p.contract_id
INNER JOIN contract_types ct  ON ct.id = c.contract_type_id
WHERE c.v_status <> 'Cancelado'
`;

const EQUIP_TOTALS_SQL = `
SELECT
  COUNT(*)                                                          AS total_patrimonies,
  COUNT(DISTINCT p.client_id)                                       AS distinct_clients,
  COUNT(DISTINCT NULLIF(TRIM(p.title), ''))                         AS distinct_models,
  COUNT(*) FILTER (WHERE NULLIF(TRIM(p.serial_number), '') IS NULL) AS without_serial,
  COUNT(*) FILTER (WHERE NULLIF(TRIM(p.mac), '') IS NULL)           AS without_mac
${EQUIP_BASE_FROM}
`;

const EQUIP_BY_MODEL_SQL = `
SELECT COALESCE(NULLIF(TRIM(p.title), ''), '(sem descrição)') AS model, COUNT(*) AS count
${EQUIP_BASE_FROM}
GROUP BY 1
ORDER BY count DESC, model ASC
`;

const EQUIP_BY_CONTRACT_STATUS_SQL = `
SELECT COALESCE(NULLIF(TRIM(c.v_status), ''), '(sem status)') AS status, COUNT(*) AS count
${EQUIP_BASE_FROM}
GROUP BY 1
ORDER BY count DESC
`;

// MACs repetidos: cada valor que aparece em mais de um patrimônio. Retornamos a
// contagem de grupos e o total de unidades envolvidas para o KPI de cadastro.
const EQUIP_DUP_MAC_SQL = `
SELECT COUNT(*) AS dup_groups, COALESCE(SUM(c2), 0) AS dup_units
FROM (
  SELECT TRIM(p.mac) AS mac, COUNT(*) AS c2
  ${EQUIP_BASE_FROM}
    AND NULLIF(TRIM(p.mac), '') IS NOT NULL
  GROUP BY 1
  HAVING COUNT(*) > 1
) d
`;

app.get('/api/equipamentos/overview', async (_req, res) => {
  try {
    const [totals, byModel, byStatus, dupMac] = await Promise.all([
      pool.query(EQUIP_TOTALS_SQL),
      pool.query(EQUIP_BY_MODEL_SQL),
      pool.query(EQUIP_BY_CONTRACT_STATUS_SQL),
      pool.query(EQUIP_DUP_MAC_SQL),
    ]);

    const t = totals.rows[0] ?? {};
    const dm = dupMac.rows[0] ?? {};

    return res.json({
      success: true,
      data: {
        totals: {
          totalPatrimonies: Number(t.total_patrimonies ?? 0),
          distinctClients: Number(t.distinct_clients ?? 0),
          distinctModels: Number(t.distinct_models ?? 0),
          withoutSerial: Number(t.without_serial ?? 0),
          withoutMac: Number(t.without_mac ?? 0),
          duplicateMacGroups: Number(dm.dup_groups ?? 0),
          duplicateMacUnits: Number(dm.dup_units ?? 0),
        },
        byModel: byModel.rows.map((r) => ({ model: r.model, count: Number(r.count) })),
        byContractStatus: byStatus.rows.map((r) => ({ status: r.status, count: Number(r.count) })),
      },
    });
  } catch (error) {
    console.error('Erro ao agregar overview de equipamentos:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// Diagnóstico de ONU (banco de monitoramento — onuPool)
// ---------------------------------------------------------------------------

// O banco de monitoramento grava os timestamps SEM timezone, num relógio que
// está 3h adiantado em relação ao UTC (validado: a queda mais recente fica a
// poucos segundos quando interpretada assim). 'Etc/GMT-3' = UTC+3 no padrão
// POSIX. Usado para converter os naive em instante correto e calcular "há X".
// Se o coletor mudar de fuso, ajustar SÓ aqui.
const ONU_DB_TZ = 'Etc/GMT-3';

// Uma linha por pppoe_username (o cliente mais recente, caso haja mais de uma
// conexão para o mesmo login). As tabelas onu_statuses/onu_infos têm índice
// UNIQUE em gpon_client_id, e gpon_clients.pppoe_username é indexado — filtrar
// por username primeiro mantém a consulta leve mesmo com ~210k clientes.
const ONU_DIAGNOSTICS_QUERY = `
SELECT DISTINCT ON (gc.pppoe_username)
    gc.pppoe_username,
    gc.id                   AS gpon_client_id,
    gm.id                   AS gpon_mac_id,
    gm.mac,
    o.hostname              AS olt_hostname,
    oi.onu_model,
    oi.distance,
    oi.temperature,
    gm.created_at           AS gpon_mac_created_at,
    gm.updated_at           AS gpon_mac_updated_at,
    gm.serial_number        AS gpon_mac_serial_number,
    lgm.id                  AS related_gpon_mac_id,
    lgm.ponlink             AS related_ponlink,
    lgm.serial_number       AS related_serial_number,
    os.id                   AS onu_status_id,
    os.rx_good,
    os.rx_power,
    os.olt_olt_rx_power,
    os.zabbix_olt_rx_power,
    os.zabbix_onu_rx_power,
    os.olt_onu_status,
    os.status               AS onu_oper_status,
    os.calculated_status,
    os.tx_power,
    os.last_off,
    os.updated_at           AS onu_status_updated_at,
    -- Frescor do STATUS up/down (atualizado por trap/alarme, ~tempo real),
    -- distinto do updated_at das métricas (rxPower, atualizado em ondas lentas).
    EXTRACT(EPOCH FROM (now() - (
      GREATEST(os.status_update_timestamp, os.olt_onu_status_timestamp, os.calculated_status_timestamp)
      AT TIME ZONE '${ONU_DB_TZ}')))::bigint AS status_seen_age_seconds,
    EXTRACT(EPOCH FROM (now() - (os.last_off AT TIME ZONE '${ONU_DB_TZ}')))::bigint AS last_off_age_seconds,
    gc.power_threshold,
    gc.ponlink              AS client_ponlink,
    gc.onu                  AS onu_index,
    gc.splitter             AS gpon_splitter
FROM gpon_clients gc
LEFT JOIN gpon_macs gm
    ON gm.gpon_client_id = gc.id
LEFT JOIN gpon_macs lgm
    ON lgm.mac = gm.mac AND lgm.id <> gm.id
LEFT JOIN olts o
    ON o.id = gm.olt_id
LEFT JOIN onu_infos oi
    ON oi.gpon_client_id = gc.id
LEFT JOIN onu_statuses os
    ON os.gpon_client_id = gc.id
WHERE gc.pppoe_username = ANY($1::text[])
ORDER BY
    gc.pppoe_username,
    os.updated_at DESC NULLS LAST,
    gm.updated_at DESC NULLS LAST,
    gm.id DESC
`;

// Normaliza "null"/"" textuais (vindos do agente de coleta) para null real.
function cleanOnuText(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (s === '' || s.toLowerCase() === 'null') return null;
  return s;
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapOnuDiagnosticRow(row) {
  return {
    pppoeUsername: row.pppoe_username ?? null,
    gponClientId: row.gpon_client_id ?? null,
    gponMacId: row.gpon_mac_id ?? null,
    mac: cleanOnuText(row.mac),
    serialNumber: cleanOnuText(row.gpon_mac_serial_number),
    oltHostname: cleanOnuText(row.olt_hostname),
    onuModel: cleanOnuText(row.onu_model),
    distance: toNumberOrNull(row.distance),
    temperature: toNumberOrNull(row.temperature),
    relatedGponMacId: row.related_gpon_mac_id ?? null,
    relatedPonlink: cleanOnuText(row.related_ponlink),
    relatedSerialNumber: cleanOnuText(row.related_serial_number),
    onuStatusId: row.onu_status_id ?? null,
    rxGood: cleanOnuText(row.rx_good),
    rxPower: toNumberOrNull(row.rx_power),
    oltOltRxPower: toNumberOrNull(row.olt_olt_rx_power),
    zabbixOltRxPower: toNumberOrNull(row.zabbix_olt_rx_power),
    zabbixOnuRxPower: toNumberOrNull(row.zabbix_onu_rx_power),
    oltOnuStatus: cleanOnuText(row.olt_onu_status),
    onuOperStatus: cleanOnuText(row.onu_oper_status),
    calculatedStatus: cleanOnuText(row.calculated_status),
    txPower: toNumberOrNull(row.tx_power),
    lastOff: row.last_off ?? null,
    statusUpdatedAt: row.onu_status_updated_at ?? null,
    // Idade (s) do status up/down e da última queda — near-real-time (trap).
    statusSeenAgeSeconds: toNumberOrNull(row.status_seen_age_seconds),
    lastOffAgeSeconds: toNumberOrNull(row.last_off_age_seconds),
    powerThreshold: toNumberOrNull(row.power_threshold),
    ponlink: cleanOnuText(row.client_ponlink),
    onuIndex: row.onu_index ?? null,
    gponSplitter: cleanOnuText(row.gpon_splitter),
    // Fase 2: sinal projetado da porta alocada (outra plataforma). Mantido aqui
    // para o contrato não mudar quando a integração chegar.
    projectedRxPower: null,
  };
}

async function fetchOnuDiagnosticsByUsernames(usernames) {
  const list = Array.from(
    new Set(
      (usernames || [])
        .map((u) => String(u ?? '').trim())
        .filter((u) => u.length > 0),
    ),
  );
  if (list.length === 0) return [];
  const result = await onuPool.query(ONU_DIAGNOSTICS_QUERY, [list]);
  return result.rows.map(mapOnuDiagnosticRow);
}

// Diagnóstico de uma ONU pelo usuário PPPoE (= "user" do cliente no sistema principal).
app.get('/api/onu-diagnostics/by-username/:username', async (req, res) => {
  if (!onuPool) {
    return res
      .status(503)
      .json({ success: false, message: 'Banco de monitoramento de ONU não configurado.' });
  }
  try {
    const username = String(req.params.username ?? '').trim();
    if (!username) {
      return res.status(400).json({ success: false, message: 'Parâmetro username obrigatório.' });
    }
    const rows = await fetchOnuDiagnosticsByUsernames([username]);
    return res.json({ success: true, data: rows[0] ?? null });
  } catch (error) {
    console.error('Erro ao buscar diagnóstico de ONU:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Diagnóstico em lote (cards da lista de clientes). Body: { usernames: string[] }.
// Retorna um mapa { [username]: diagnostic } para casar fácil no frontend.
app.post('/api/onu-diagnostics/batch', async (req, res) => {
  if (!onuPool) {
    return res
      .status(503)
      .json({ success: false, message: 'Banco de monitoramento de ONU não configurado.' });
  }
  try {
    if (!Array.isArray(req.body?.usernames)) {
      return res
        .status(400)
        .json({ success: false, error: 'Body deve incluir "usernames" (array de strings).' });
    }
    const rows = await fetchOnuDiagnosticsByUsernames(req.body.usernames);
    const byUsername = {};
    for (const row of rows) {
      if (row.pppoeUsername) byUsername[row.pppoeUsername] = row;
    }
    return res.json({ success: true, count: rows.length, data: byUsername });
  } catch (error) {
    const isConnTimeout =
      error.message?.includes('Connection terminated') ||
      error.message?.includes('connection timeout') ||
      error.code === 'ECONNREFUSED' ||
      error.code === 'ETIMEDOUT';
    if (isConnTimeout) {
      console.warn('[onu-batch] Banco de monitoramento inacessível — retornando dados vazios:', error.message);
      return res.status(503).json({ success: false, unavailable: true, data: {}, count: 0, error: 'Banco de monitoramento ONU inacessível.' });
    }
    console.error('Erro ao buscar diagnóstico de ONU em lote:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Resumo agregado da saúde de sinal da rede (Painel da Rede). Caro de calcular
// (agrega ~209k status), então cacheia em memória por 60s — o polling do
// frontend bate no cache, não no banco.
const ONU_SUMMARY_TTL_MS = 60_000;
const ONU_SUMMARY_WORST_LIMIT = 25;
const ONU_SUMMARY_HEAT_LIMIT = 8000;
const ONU_SUMMARY_MARKER_LIMIT = 2000;
const ONU_SUMMARY_OLT_LIMIT = 30;
const ONU_SUMMARY_HOT_LIMIT = 25;
// Limiares de temperatura da ONU (°C). Faixa de operação típica de ONUs GPON
// chega a ~65 °C; acima disso há risco térmico crescente de falha de hardware.
const ONU_TEMP_WARM_C = 60;
const ONU_TEMP_HOT_C = 70;
// Faixa de leitura válida — descarta 0/negativos (sensor ausente) e absurdos.
const ONU_TEMP_MIN_VALID = 1;
const ONU_TEMP_MAX_VALID = 120;
let onuSummaryCache = { at: 0, payload: null };
// Single-flight: enquanto um cálculo do resumo está em andamento, novas
// requisições aguardam o MESMO resultado em vez de disparar outro (evita
// "cache stampede" — N usuários rebuildando em paralelo na virada do cache).
let onuSummaryInflight = null;
function buildOnuSummaryOnce() {
  if (onuSummaryInflight) return onuSummaryInflight;
  onuSummaryInflight = buildOnuNetworkSummary()
    .then((payload) => {
      onuSummaryCache = { at: Date.now(), payload };
      return payload;
    })
    .finally(() => {
      // Limpa a trava em sucesso E em falha — erro transitório não fica preso.
      onuSummaryInflight = null;
    });
  return onuSummaryInflight;
}

// Classificação de estado de uma ONU, na MESMA ordem/regra do
// deriveOnuSignalStatus do front. PRIORIDADE: calculated_status (reconciliado
// pela monitoração, fresco) sobre os campos brutos (olt_onu_status pode ficar
// horas velho). Fallback para os brutos só quando o reconciliado falta.
const ONU_BUCKET_CASE = `
  CASE
    WHEN os.rx_power = 0 THEN 'offline'
    WHEN lower(os.calculated_status) IN ('down','offline','power_fail','loss_signal','inactive') THEN 'offline'
    WHEN lower(os.calculated_status) IN ('ok','up') THEN
      CASE WHEN os.rx_power IS NOT NULL AND os.rx_power <= -25 THEN 'degraded' ELSE 'online' END
    WHEN lower(os.calculated_status) IN ('warning','critical') THEN 'degraded'
    -- Fallback: sem calculated_status confiável, usa os campos brutos.
    WHEN os.olt_onu_status IN ('down','power_fail','loss_signal')
         OR os.rx_good IN ('inactive','power_fail','down','loss_signal') THEN 'offline'
    WHEN os.olt_onu_status = 'up'
         AND (os.rx_good IN ('warning','critical','unavailable')
              OR (os.rx_power IS NOT NULL AND os.rx_power <= -25)) THEN 'degraded'
    WHEN os.olt_onu_status = 'up' THEN 'online'
    ELSE 'unknown'
  END`;

// "Operante" = ONU no ar segundo o estado reconciliado (ok/up/warning/critical),
// com fallback ao bruto (olt_onu_status='up') quando o reconciliado falta. Usado
// para filtrar as distribuições de sinal (só de quem está operante).
const ONU_OPERANTE = `(
  lower(os.calculated_status) IN ('ok','up','warning','critical')
  OR (os.calculated_status IS NULL AND os.olt_onu_status = 'up')
)`;

// `onu_infos.temperature` pode estar como numeric OU varchar. Cast seguro por
// regex: vira número só quando o texto é numérico (senão NULL), evitando que
// AVG/comparação quebre a query inteira se a coluna for texto com lixo.
const ONU_TEMP_NUMERIC = `CASE WHEN oi.temperature::text ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN oi.temperature::text::numeric END`;

async function buildOnuNetworkSummary() {
  // Base canônica: gpon_macs com gpon_client_id (= ONU ativo com MAC atribuído),
  // deduplicada por pppoe_username (status mais recente por cliente). Mesma
  // população da query de diagnóstico individual.
  //
  // A quebra por OLT já carrega TODAS as contagens (online/degraded/offline/
  // unknown/critical) — os totais da rede são derivados somando as OLTs, então
  // não precisamos de uma query de totais separada.
  const oltBreakdownSql = `
    SELECT
      COALESCE(NULLIF(TRIM(olt_hostname), ''), 'Sem OLT') AS olt,
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE bucket = 'online')::int AS online,
      COUNT(*) FILTER (WHERE bucket = 'degraded')::int AS degraded,
      COUNT(*) FILTER (WHERE bucket = 'offline')::int AS offline,
      COUNT(*) FILTER (WHERE bucket = 'unknown')::int AS unknown,
      COUNT(*) FILTER (WHERE is_critical)::int AS critical
    FROM (
      SELECT DISTINCT ON (gc.pppoe_username)
        o.hostname AS olt_hostname,
        ${ONU_BUCKET_CASE} AS bucket,
        (os.rx_power IS NOT NULL AND os.rx_power <= -28) AS is_critical
      FROM gpon_macs gm
      JOIN gpon_clients gc ON gc.id = gm.gpon_client_id
      JOIN onu_statuses os ON os.gpon_client_id = gc.id
      LEFT JOIN olts o ON o.id = gm.olt_id
      WHERE gm.gpon_client_id IS NOT NULL
      ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
    ) t
    GROUP BY olt`;

  // Estatísticas de distribuição do sinal de recepção das ONUs online.
  const signalStatsSql = `
    SELECT
      COUNT(*)::int AS n,
      ROUND(AVG(rx_power)::numeric, 2) AS avg,
      ROUND(percentile_cont(0.10) WITHIN GROUP (ORDER BY rx_power)::numeric, 2) AS p10,
      ROUND(percentile_cont(0.50) WITHIN GROUP (ORDER BY rx_power)::numeric, 2) AS p50,
      ROUND(percentile_cont(0.90) WITHIN GROUP (ORDER BY rx_power)::numeric, 2) AS p90
    FROM (
      SELECT DISTINCT ON (gc.pppoe_username) os.rx_power
      FROM gpon_macs gm
      JOIN gpon_clients gc ON gc.id = gm.gpon_client_id
      JOIN onu_statuses os ON os.gpon_client_id = gc.id
      WHERE gm.gpon_client_id IS NOT NULL
        AND os.rx_power IS NOT NULL AND os.rx_power < 0 AND ${ONU_OPERANTE}
      ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
    ) t`;

  const histogramSql = `
    SELECT width_bucket(rx_power, -40, 0, 8) AS b, COUNT(*)::int AS n FROM (
      SELECT DISTINCT ON (gc.pppoe_username) os.rx_power
      FROM gpon_macs gm
      JOIN gpon_clients gc ON gc.id = gm.gpon_client_id
      JOIN onu_statuses os ON os.gpon_client_id = gc.id
      WHERE gm.gpon_client_id IS NOT NULL
        AND os.rx_power IS NOT NULL AND os.rx_power < 0 AND ${ONU_OPERANTE}
      ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
    ) t GROUP BY b ORDER BY b`;

  const worstSql = `
    SELECT DISTINCT ON (gc.pppoe_username)
      gc.pppoe_username, os.rx_power, os.olt_onu_status, os.rx_good, o.hostname AS olt
    FROM gpon_macs gm
    JOIN gpon_clients gc ON gc.id = gm.gpon_client_id
    JOIN onu_statuses os ON os.gpon_client_id = gc.id
    LEFT JOIN olts o ON o.id = gm.olt_id
    WHERE gm.gpon_client_id IS NOT NULL
      AND ${ONU_OPERANTE} AND os.rx_power IS NOT NULL AND os.rx_power <= -25
    ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST`;

  // Pontos com problema + identidade (cliente/OLT/sinal), para o mapa: heat de
  // densidade dos atenuados e marcadores clicáveis dos offline/críticos.
  const heatSql = `
    SELECT DISTINCT ON (gc.pppoe_username)
      gc.pppoe_username, gc.latitude, gc.longitude,
      os.calculated_status, os.olt_onu_status, os.rx_power, o.hostname AS olt
    FROM gpon_macs gm
    JOIN gpon_clients gc ON gc.id = gm.gpon_client_id
    JOIN onu_statuses os ON os.gpon_client_id = gc.id
    LEFT JOIN olts o ON o.id = gm.olt_id
    WHERE gm.gpon_client_id IS NOT NULL
      AND gc.latitude IS NOT NULL AND gc.latitude <> ''
      AND gc.longitude IS NOT NULL AND gc.longitude <> ''
      AND (
        os.rx_power = 0
        OR lower(os.calculated_status) IN ('down','offline','power_fail','loss_signal','inactive')
        OR (os.rx_power IS NOT NULL AND os.rx_power <= -25)
      )
    ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
    LIMIT ${ONU_SUMMARY_HEAT_LIMIT}`;

  // Temperatura das ONUs online (onu_infos), para detectar superaquecimento.
  const tempStatsSql = `
    SELECT
      COUNT(*)::int AS n,
      COUNT(*) FILTER (WHERE temp >= ${ONU_TEMP_WARM_C})::int AS warm,
      COUNT(*) FILTER (WHERE temp >= ${ONU_TEMP_HOT_C})::int AS hot,
      ROUND(AVG(temp)::numeric, 1) AS avg,
      ROUND(MAX(temp)::numeric, 1) AS max
    FROM (
      SELECT DISTINCT ON (gc.pppoe_username) (${ONU_TEMP_NUMERIC}) AS temp
      FROM gpon_macs gm
      JOIN gpon_clients gc ON gc.id = gm.gpon_client_id
      JOIN onu_statuses os ON os.gpon_client_id = gc.id
      LEFT JOIN onu_infos oi ON oi.gpon_client_id = gc.id
      WHERE gm.gpon_client_id IS NOT NULL
        AND os.olt_onu_status = 'up'
        AND oi.temperature IS NOT NULL
      ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
    ) t
    WHERE temp IS NOT NULL AND temp >= ${ONU_TEMP_MIN_VALID} AND temp < ${ONU_TEMP_MAX_VALID}`;

  const hottestSql = `
    SELECT pppoe_username, temp AS temperature, rx_power, olt FROM (
      SELECT DISTINCT ON (gc.pppoe_username)
        gc.pppoe_username, (${ONU_TEMP_NUMERIC}) AS temp, os.rx_power, o.hostname AS olt
      FROM gpon_macs gm
      JOIN gpon_clients gc ON gc.id = gm.gpon_client_id
      JOIN onu_statuses os ON os.gpon_client_id = gc.id
      LEFT JOIN onu_infos oi ON oi.gpon_client_id = gc.id
      LEFT JOIN olts o ON o.id = gm.olt_id
      WHERE gm.gpon_client_id IS NOT NULL
        AND os.olt_onu_status = 'up'
        AND oi.temperature IS NOT NULL
      ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
    ) t
    WHERE temp >= ${ONU_TEMP_WARM_C} AND temp < ${ONU_TEMP_MAX_VALID}`;

  // Resiliência: a quebra por OLT é o núcleo (totais derivam dela) — se falhar,
  // o resumo falha de verdade. As demais são enriquecimentos: se uma falhar
  // (timeout, tipo inesperado), degrada para vazio em vez de derrubar o painel.
  const runSafe = async (sql, label) => {
    try {
      return await onuPool.query(sql);
    } catch (e) {
      console.error(`Resumo de ONU: query "${label}" falhou (seguindo sem ela):`, e.message);
      return { rows: [] };
    }
  };
  const oltR = await onuPool.query(oltBreakdownSql);
  const [statsR, histR, worstR, heatR, tempR, hottestR] = await Promise.all([
    runSafe(signalStatsSql, 'signalStats'),
    runSafe(histogramSql, 'histogram'),
    runSafe(worstSql, 'worst'),
    runSafe(heatSql, 'heat'),
    runSafe(tempStatsSql, 'tempStats'),
    runSafe(hottestSql, 'hottest'),
  ]);

  // Totais da rede = soma de todas as OLTs.
  const buckets = { online: 0, degraded: 0, offline: 0, unknown: 0 };
  let criticalSignal = 0;
  const oltRows = oltR.rows.map((r) => {
    const online = Number(r.online) || 0;
    const degraded = Number(r.degraded) || 0;
    const offline = Number(r.offline) || 0;
    const unknown = Number(r.unknown) || 0;
    const critical = Number(r.critical) || 0;
    buckets.online += online;
    buckets.degraded += degraded;
    buckets.offline += offline;
    buckets.unknown += unknown;
    criticalSignal += critical;
    const monitored = online + degraded + offline;
    return {
      olt: r.olt,
      total: Number(r.total) || 0,
      online,
      degraded,
      offline,
      unknown,
      critical,
      monitored,
      // Taxa de problema = (offline + atenuado) / monitoradas da OLT.
      problemRate: monitored > 0 ? (offline + degraded) / monitored : 0,
      offlineRate: monitored > 0 ? offline / monitored : 0,
    };
  });
  const total = buckets.online + buckets.degraded + buckets.offline + buckets.unknown;
  const oltCount = oltRows.length;

  // OLTs mais afetadas: prioriza volume absoluto de problemas (offline + atenuado),
  // que é o que mais impacta a operação; desempata pela taxa.
  const oltBreakdown = oltRows
    .filter((o) => o.monitored > 0)
    .sort((a, b) => {
      const pa = a.offline + a.degraded;
      const pb = b.offline + b.degraded;
      if (pb !== pa) return pb - pa;
      return b.problemRate - a.problemRate;
    })
    .slice(0, ONU_SUMMARY_OLT_LIMIT);

  const statsRow = statsR.rows[0] ?? {};
  const signalStats = {
    sampled: Number(statsRow.n) || 0,
    avg: toNumberOrNull(statsRow.avg),
    p10: toNumberOrNull(statsRow.p10),
    p50: toNumberOrNull(statsRow.p50),
    p90: toNumberOrNull(statsRow.p90),
  };

  const histLabels = [
    '-40 a -35', '-35 a -30', '-30 a -25', '-25 a -20',
    '-20 a -15', '-15 a -10', '-10 a -5', '-5 a 0',
  ];
  const histCounts = new Array(8).fill(0);
  for (const row of histR.rows) {
    const i = Number(row.b);
    if (i >= 1 && i <= 8) histCounts[i - 1] = row.n;
  }
  const histogram = histLabels.map((label, i) => ({
    label,
    count: histCounts[i],
    // Faixas (dBm) → banda de qualidade para colorir as barras.
    // Crítico abaixo de -30, atenção entre -30 e -25, saudável acima de -25.
    band: i <= 1 ? 'critical' : i === 2 ? 'warning' : 'ok',
  }));

  const worst = worstR.rows
    .map((r) => ({
      username: r.pppoe_username ?? null,
      oltHostname: cleanOnuText(r.olt),
      rxPower: toNumberOrNull(r.rx_power),
      oltOnuStatus: cleanOnuText(r.olt_onu_status),
      rxGood: cleanOnuText(r.rx_good),
    }))
    .filter((r) => r.rxPower !== null)
    .sort((a, b) => a.rxPower - b.rxPower)
    .slice(0, ONU_SUMMARY_WORST_LIMIT);

  // Heat = densidade dos ATENUADOS (massa). Marcadores clicáveis = OFFLINE e
  // CRÍTICOS. Offline usa o calculated_status RECONCILIADO (fresco) — não o
  // olt_onu_status bruto, que pode estar horas velho e gerar falso-offline.
  const OFFLINE_CALC = ['down', 'offline', 'power_fail', 'loss_signal', 'inactive'];
  const heatPoints = [];
  const problemMarkers = [];
  for (const r of heatR.rows) {
    const lat = Number(r.latitude);
    const lng = Number(r.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const rx = toNumberOrNull(r.rx_power);
    const calc = String(r.calculated_status ?? '').trim().toLowerCase();
    const isOffline = rx === 0 || OFFLINE_CALC.includes(calc);
    const kind = isOffline ? 'offline' : rx !== null && rx <= -28 ? 'critical' : 'degraded';

    if (kind === 'degraded') {
      // Peso proporcional à atenuação abaixo de -25 dBm.
      const weight = rx !== null ? Math.min(1, Math.max(0.3, (Math.abs(rx) - 25) / 15)) : 0.3;
      heatPoints.push([lat, lng, Number(weight.toFixed(2))]);
    } else if (problemMarkers.length < ONU_SUMMARY_MARKER_LIMIT) {
      problemMarkers.push({
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        kind,
        username: r.pppoe_username ?? null,
        oltHostname: cleanOnuText(r.olt),
        rxPower: rx,
      });
    }
  }

  const tempRow = tempR.rows[0] ?? {};
  const temperature = {
    sampled: Number(tempRow.n) || 0,
    warm: Number(tempRow.warm) || 0, // >= ONU_TEMP_WARM_C
    hot: Number(tempRow.hot) || 0, // >= ONU_TEMP_HOT_C
    avg: toNumberOrNull(tempRow.avg),
    max: toNumberOrNull(tempRow.max),
    warmThreshold: ONU_TEMP_WARM_C,
    hotThreshold: ONU_TEMP_HOT_C,
    hottest: hottestR.rows
      .map((r) => ({
        username: r.pppoe_username ?? null,
        oltHostname: cleanOnuText(r.olt),
        temperature: toNumberOrNull(r.temperature),
        rxPower: toNumberOrNull(r.rx_power),
      }))
      .filter((r) => r.temperature !== null)
      .sort((a, b) => b.temperature - a.temperature)
      .slice(0, ONU_SUMMARY_HOT_LIMIT),
  };

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      total,
      online: buckets.online,
      degraded: buckets.degraded,
      offline: buckets.offline,
      noData: buckets.unknown,
      criticalSignal,
    },
    signalStats,
    temperature,
    oltCount,
    oltBreakdown,
    histogram,
    worst,
    heatPoints,
    problemMarkers,
  };
}

app.get('/api/onu-diagnostics/summary', async (req, res) => {
  if (!onuPool) {
    return res
      .status(503)
      .json({ success: false, message: 'Banco de monitoramento de ONU não configurado.' });
  }
  try {
    const now = Date.now();
    const force = String(req.query.force ?? '') === 'true';
    if (!force && onuSummaryCache.payload && now - onuSummaryCache.at < ONU_SUMMARY_TTL_MS) {
      return res.json({ success: true, cached: true, data: onuSummaryCache.payload });
    }
    const payload = await buildOnuSummaryOnce();
    return res.json({ success: true, cached: false, data: payload });
  } catch (error) {
    console.error('Erro ao montar resumo de ONU da rede:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Saúde de sinal agregada POR MODELO de ONU (banco de monitoramento). Responde
// "quais modelos concentram clientes com sinal ruim?" — usa onu_infos.onu_model
// (modelo real visto pela OLT) e a MESMA classificação de status do summary.
const ONU_BY_MODEL_TTL_MS = 60_000;
let onuByModelCache = { at: 0, payload: null };
let onuByModelInflight = null;

const ONU_BY_MODEL_SQL = `
  SELECT
    COALESCE(NULLIF(TRIM(onu_model), ''), '(modelo não informado)') AS model,
    COUNT(*)::int                                  AS total,
    COUNT(*) FILTER (WHERE bucket = 'online')::int   AS online,
    COUNT(*) FILTER (WHERE bucket = 'degraded')::int AS degraded,
    COUNT(*) FILTER (WHERE bucket = 'offline')::int  AS offline,
    COUNT(*) FILTER (WHERE bucket = 'unknown')::int  AS unknown,
    COUNT(*) FILTER (WHERE is_critical)::int         AS critical,
    ROUND(AVG(rx_power) FILTER (
      WHERE operante AND rx_power IS NOT NULL AND rx_power < 0
    )::numeric, 2)                                   AS avg_rx
  FROM (
    SELECT DISTINCT ON (gc.pppoe_username)
      oi.onu_model,
      ${ONU_BUCKET_CASE} AS bucket,
      (os.rx_power IS NOT NULL AND os.rx_power <= -28) AS is_critical,
      os.rx_power,
      ${ONU_OPERANTE} AS operante
    FROM gpon_macs gm
    JOIN gpon_clients gc ON gc.id = gm.gpon_client_id
    JOIN onu_statuses os ON os.gpon_client_id = gc.id
    LEFT JOIN onu_infos oi ON oi.gpon_client_id = gc.id
    WHERE gm.gpon_client_id IS NOT NULL
    ORDER BY gc.pppoe_username, os.updated_at DESC NULLS LAST
  ) t
  GROUP BY model
  ORDER BY total DESC`;

async function buildOnuByModel() {
  const result = await onuPool.query(ONU_BY_MODEL_SQL);
  return {
    generatedAt: new Date().toISOString(),
    models: result.rows.map((r) => ({
      model: r.model,
      total: Number(r.total ?? 0),
      online: Number(r.online ?? 0),
      degraded: Number(r.degraded ?? 0),
      offline: Number(r.offline ?? 0),
      unknown: Number(r.unknown ?? 0),
      critical: Number(r.critical ?? 0),
      avgRx: r.avg_rx === null || r.avg_rx === undefined ? null : Number(r.avg_rx),
    })),
  };
}

function buildOnuByModelOnce() {
  if (onuByModelInflight) return onuByModelInflight;
  onuByModelInflight = buildOnuByModel()
    .then((payload) => {
      onuByModelCache = { at: Date.now(), payload };
      return payload;
    })
    .finally(() => {
      onuByModelInflight = null;
    });
  return onuByModelInflight;
}

app.get('/api/onu-diagnostics/by-model', async (req, res) => {
  if (!onuPool) {
    return res
      .status(503)
      .json({ success: false, message: 'Banco de monitoramento de ONU não configurado.' });
  }
  try {
    const now = Date.now();
    const force = String(req.query.force ?? '') === 'true';
    if (!force && onuByModelCache.payload && now - onuByModelCache.at < ONU_BY_MODEL_TTL_MS) {
      return res.json({ success: true, cached: true, data: onuByModelCache.payload });
    }
    const payload = await buildOnuByModelOnce();
    return res.json({ success: true, cached: false, data: payload });
  } catch (error) {
    console.error('Erro ao agregar sinal por modelo de ONU:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Feed near-real-time de mudanças de status (quedas/recuperações), lendo o log
// onu_status_changes. Ordena por id DESC (PK, monotônico ≈ tempo) p/ usar índice
// — varredura barata mesmo com ~3,3M linhas; filtra/classifica em JS.
const ONU_OFFLINE_STATES = new Set(['down', 'power_fail', 'loss_signal']);
const ONU_CHANGES_SCAN = 400; // linhas mais recentes lidas do log
const ONU_CHANGES_RETURN = 60; // eventos relevantes devolvidos
const ONU_CHANGES_TTL_MS = 15_000;
let onuChangesCache = { at: 0, payload: null };
// Single-flight (mesmo padrão do resumo) — evita rebuilds paralelos do feed.
let onuChangesInflight = null;
function buildOnuRecentChangesOnce() {
  if (onuChangesInflight) return onuChangesInflight;
  onuChangesInflight = buildOnuRecentChanges()
    .then((payload) => {
      onuChangesCache = { at: Date.now(), payload };
      return payload;
    })
    .finally(() => {
      onuChangesInflight = null;
    });
  return onuChangesInflight;
}

const ONU_RECENT_CHANGES_QUERY = `
  SELECT
    osc.id,
    osc.previous_status,
    osc.new_status,
    osc.new_status_trigger,
    osc.previous_rx_power,
    osc.new_rx_power,
    osc.new_status_timestamp AS at,
    EXTRACT(EPOCH FROM (now() - osc.new_status_timestamp))::bigint AS age_seconds,
    gc.pppoe_username,
    olt.hostname AS olt
  FROM onu_status_changes osc
  JOIN gpon_clients gc ON gc.id = osc.gpon_client_id
  LEFT JOIN LATERAL (
    SELECT o.hostname
    FROM gpon_macs gm
    JOIN olts o ON o.id = gm.olt_id
    WHERE gm.gpon_client_id = gc.id AND gm.olt_id IS NOT NULL
    ORDER BY gm.updated_at DESC NULLS LAST
    LIMIT 1
  ) olt ON true
  ORDER BY osc.id DESC
  LIMIT ${ONU_CHANGES_SCAN}`;

function normState(value) {
  return String(value ?? '').trim().toLowerCase();
}

async function buildOnuRecentChanges() {
  const result = await onuPool.query(ONU_RECENT_CHANGES_QUERY);
  const events = [];
  for (const r of result.rows) {
    const next = normState(r.new_status);
    const prev = normState(r.previous_status);
    const nextOffline = ONU_OFFLINE_STATES.has(next);
    const prevOffline = ONU_OFFLINE_STATES.has(prev);

    // Só interessam transições: caiu (queda) ou voltou (recuperação).
    let kind = null;
    if (nextOffline && !prevOffline) kind = 'drop';
    else if (!nextOffline && prevOffline) kind = 'recovery';
    if (!kind) continue;

    events.push({
      id: Number(r.id),
      kind,
      previousStatus: cleanOnuText(r.previous_status),
      newStatus: cleanOnuText(r.new_status),
      trigger: cleanOnuText(r.new_status_trigger),
      previousRxPower: toNumberOrNull(r.previous_rx_power),
      newRxPower: toNumberOrNull(r.new_rx_power),
      at: r.at ?? null,
      ageSeconds: toNumberOrNull(r.age_seconds),
      username: r.pppoe_username ?? null,
      oltHostname: cleanOnuText(r.olt),
    });
    if (events.length >= ONU_CHANGES_RETURN) break;
  }
  const drops = events.filter((e) => e.kind === 'drop').length;
  return {
    generatedAt: new Date().toISOString(),
    drops,
    recoveries: events.length - drops,
    events,
  };
}

app.get('/api/onu-diagnostics/recent-changes', async (req, res) => {
  if (!onuPool) {
    return res
      .status(503)
      .json({ success: false, message: 'Banco de monitoramento de ONU não configurado.' });
  }
  try {
    const now = Date.now();
    const force = String(req.query.force ?? '') === 'true';
    if (!force && onuChangesCache.payload && now - onuChangesCache.at < ONU_CHANGES_TTL_MS) {
      return res.json({ success: true, cached: true, data: onuChangesCache.payload });
    }
    const payload = await buildOnuRecentChangesOnce();
    return res.json({ success: true, cached: false, data: payload });
  } catch (error) {
    console.error('Erro ao montar feed de mudanças de ONU:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Resumo de sinal ONU agrupado por código de splitter — alimenta os cards da
// listagem sem N queries individuais. Cache 60s + single-flight.
const ONU_SPLITTER_SUMMARY_TTL_MS = 60_000;
let onuSplitterSummaryCache = { at: 0, payload: null };
let onuSplitterSummaryInflight = null;

// Query 1 (main DB): username → splitter code + título legível.
const ONU_SPLITTER_USERNAME_MAP_SQL = `
SELECT DISTINCT ac."user" AS pppoe_username, ss.code AS splitter_code, ss.title AS splitter_title
FROM authentication_splitter_ports ssp
JOIN authentication_splitters ss ON ss.id = ssp.authentication_splitter_id
JOIN authentication_contracts  ac ON ac.id = ssp.authentication_contract_id
WHERE ssp.deleted = FALSE
  AND ssp.busy    = TRUE
  AND ac."user"   IS NOT NULL
  AND ss.code     IS NOT NULL
`;

// Query 2 (monitoring DB): status/bucket por username (DISTINCT ON = mais recente).
const ONU_SPLITTER_STATUS_SQL = `
SELECT DISTINCT ON (gc.pppoe_username)
  gc.pppoe_username,
  os.rx_power,
  ${ONU_BUCKET_CASE} AS bucket
FROM gpon_macs gm
JOIN  gpon_clients  gc ON gc.id = gm.gpon_client_id
LEFT JOIN onu_statuses os ON os.gpon_client_id = gc.id
WHERE gm.gpon_client_id IS NOT NULL
  AND gc.pppoe_username  IS NOT NULL
ORDER BY gc.pppoe_username,
         os.updated_at  DESC NULLS LAST,
         gm.updated_at  DESC NULLS LAST,
         gm.id          DESC
`;

// Query 3 (main DB): um nome de cliente representativo por splitter — o sinal
// projetado no GeoGrid é idêntico para toda a fibra, então um único lookup basta.
const ONU_SPLITTER_CLIENT_NAME_SQL = `
SELECT DISTINCT ON (ss.code)
  ss.code AS splitter_code,
  p.name  AS client_name
FROM authentication_splitter_ports ssp
JOIN authentication_splitters ss ON ss.id = ssp.authentication_splitter_id
JOIN authentication_contracts  ac ON ac.id = ssp.authentication_contract_id
JOIN contracts ct ON ct.id = ac.contract_id
JOIN people    p  ON p.id  = ct.client_id
WHERE ssp.deleted = FALSE
  AND ssp.busy    = TRUE
  AND ss.code     IS NOT NULL
  AND p.name      IS NOT NULL
ORDER BY ss.code
`;

async function buildOnuSplitterSummary() {
  // Executa as três queries em paralelo — as duas do main DB e a do monitoring são independentes.
  const [[mainResult, clientNameResult], monitorResult] = await Promise.all([
    Promise.all([
      pool.query(ONU_SPLITTER_USERNAME_MAP_SQL),
      pool.query(ONU_SPLITTER_CLIENT_NAME_SQL),
    ]),
    onuPool.query(ONU_SPLITTER_STATUS_SQL),
  ]);

  // Mapa: pppoe_username → splitter_code.
  const splitterByUser = new Map();
  // Mapa: splitter_code → splitter_title (nome legível).
  const titleByCode = new Map();
  for (const row of mainResult.rows) {
    if (row.pppoe_username && row.splitter_code) {
      const code = String(row.splitter_code).trim();
      splitterByUser.set(String(row.pppoe_username).trim(), code);
      if (row.splitter_title && !titleByCode.has(code)) {
        titleByCode.set(code, String(row.splitter_title).trim());
      }
    }
  }

  // Mapa: splitter_code → client_name (para busca de sinal projetado no GeoGrid).
  const nameByCode = new Map();
  for (const row of clientNameResult.rows) {
    if (row.splitter_code && row.client_name) {
      nameByCode.set(String(row.splitter_code).trim(), String(row.client_name).trim());
    }
  }

  // Agrega bucket + rxPower por splitter_code.
  const agg = new Map();
  for (const row of monitorResult.rows) {
    const username = String(row.pppoe_username ?? '').trim();
    const code = splitterByUser.get(username);
    if (!code) continue;

    if (!agg.has(code)) {
      agg.set(code, { total: 0, online: 0, degraded: 0, offline: 0, rxValues: [], title: titleByCode.get(code) ?? null });
    }
    const entry = agg.get(code);
    entry.total++;
    if (row.bucket === 'online') entry.online++;
    else if (row.bucket === 'degraded') entry.degraded++;
    else if (row.bucket === 'offline') entry.offline++;
    const rx = toNumberOrNull(row.rx_power);
    if (rx !== null && rx < 0) entry.rxValues.push(rx);
  }

  const data = {};
  for (const [code, entry] of agg) {
    const avg = entry.rxValues.length > 0
      ? Math.round((entry.rxValues.reduce((a, b) => a + b, 0) / entry.rxValues.length) * 10) / 10
      : null;
    data[code] = {
      title:            entry.title,
      total:            entry.total,
      online:           entry.online,
      degraded:         entry.degraded,
      offline:          entry.offline,
      avgRxPower:       avg,
      projectedRxPower: null,
    };
  }

  // Sinal projetado via GeoGrid — um nome representativo por splitter.
  // O valor projetado é idêntico para todos os clientes no mesmo splitter (mesma fibra),
  // então um único lookup por splitter é suficiente. Falha do GeoGrid não impede o retorno.
  if (geogridBaseUrl && geogridApiKey) {
    try {
      const normToCode = new Map();
      for (const [code] of agg) {
        const rawName = nameByCode.get(code);
        if (!rawName) continue;
        const norm = normalizeGeoName(rawName);
        if (!norm.includes(',')) normToCode.set(norm, code);
      }

      if (normToCode.size > 0) {
        const params = new URLSearchParams({
          nomes: [...normToCode.keys()].join(','),
          pagina: '1',
          registrosPorPagina: String(Math.max(100, normToCode.size + 20)),
        });
        const geoResult = await geogridProxyGetJson(`/clientesAtendimentos?${params.toString()}`);
        for (const reg of geoResult?.registros ?? []) {
          const normName = normalizeGeoName(String(reg.nome ?? ''));
          const code = normToCode.get(normName);
          if (!code || !data[code]) continue;
          for (const at of reg.atendimentos ?? []) {
            const pf = at?.potencia?.potenciaFinal;
            if (typeof pf === 'number' && Number.isFinite(pf)) {
              data[code].projectedRxPower = pf;
              break;
            }
          }
        }
      }
    } catch (err) {
      console.warn('GeoGrid indisponível para sinal projetado por splitter:', err.message);
    }
  }

  return data;
}

function buildOnuSplitterSummaryOnce() {
  if (onuSplitterSummaryInflight) return onuSplitterSummaryInflight;
  onuSplitterSummaryInflight = buildOnuSplitterSummary()
    .then((payload) => {
      onuSplitterSummaryCache = { at: Date.now(), payload };
      return payload;
    })
    .finally(() => { onuSplitterSummaryInflight = null; });
  return onuSplitterSummaryInflight;
}

app.get('/api/onu-diagnostics/summary-by-splitter', async (req, res) => {
  if (!onuPool) {
    return res
      .status(503)
      .json({ success: false, message: 'Banco de monitoramento de ONU não configurado.' });
  }
  try {
    const now = Date.now();
    const force = String(req.query.force ?? '') === 'true';
    if (!force && onuSplitterSummaryCache.payload && now - onuSplitterSummaryCache.at < ONU_SPLITTER_SUMMARY_TTL_MS) {
      return res.json({ success: true, cached: true, data: onuSplitterSummaryCache.payload });
    }
    const payload = await buildOnuSplitterSummaryOnce();
    return res.json({ success: true, cached: false, data: payload });
  } catch (error) {
    const isConnTimeout =
      error.message?.includes('Connection terminated') ||
      error.message?.includes('connection timeout') ||
      error.code === 'ECONNREFUSED' ||
      error.code === 'ETIMEDOUT';
    if (isConnTimeout) {
      console.warn('[onu-summary-splitter] Banco inacessível:', error.message);
      return res.status(503).json({ success: false, unavailable: true, data: {} });
    }
    console.error('Erro ao montar resumo ONU por splitter:', error.message, error.code ?? '', error.detail ?? '');
    return res.status(500).json({ success: false, error: error.message, code: error.code ?? null });
  }
});

// Cancelamentos (churn) por área — agregado server-side a partir da Voalle.
const CANCELLATIONS_SUMMARY_TTL_MS = 30 * 60_000;
/** @type {Map<string, { at: number, payload: unknown }>} chave = data inicial (YYYY-MM-DD) */
const cancellationsSummaryCache = new Map();

// Baseado na consulta validada com o planejamento. Filtra contrato Cancelado; o splitter
// vem do JSON de authentication_splitter_port_data. Sem dados pessoais (só área + motivo).
const CANCELLATIONS_SELECT_SQL = `
SELECT
    aaco.contract_id                                                                   AS contract_id,
    aaco.date                                                                          AS canceled_at,
    c.cancellation_motive                                                              AS motive,
    acp.title                                                                          AS access_point,
    pa.city                                                                            AS city,
    (aaco.authentication_splitter_port_data::json->'AuthenticationSplitter'->>'title') AS splitter_title,
    (aaco.authentication_splitter_port_data::json->'AuthenticationSplitterPort'->>'port') AS splitter_port
FROM authentication_contract_connection_occurrences aaco
LEFT JOIN contracts c                    ON c.id  = aaco.contract_id
LEFT JOIN authentication_access_points acp ON acp.id = aaco.authentication_access_point_id
LEFT JOIN people_addresses pa            ON pa.id = c.people_address_id
WHERE aaco.date >= $1
  AND c.v_status = 'Cancelado'
`;

app.get('/api/cancellations/summary', async (req, res) => {
  try {
    const startParam = String(req.query.start ?? '').trim();
    const start = startParam !== ''
      ? new Date(startParam)
      : new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(start.getTime())) {
      return res.status(400).json({ success: false, error: 'Parâmetro "start" inválido.' });
    }
    const startIso = start.toISOString().slice(0, 10);

    const now = Date.now();
    const force = String(req.query.force ?? '') === 'true';
    const cached = cancellationsSummaryCache.get(startIso);
    if (!force && cached && now - cached.at < CANCELLATIONS_SUMMARY_TTL_MS) {
      return res.json({ success: true, cached: true, window: { start: startIso }, data: cached.payload });
    }

    const result = await queryWithTransientRetry(CANCELLATIONS_SELECT_SQL, [startIso], {
      retries: 1,
      delayMs: 200,
    });
    const rows = result.rows.map((r) => ({
      contractId: r.contract_id,
      canceledAt: r.canceled_at,
      motive: r.motive,
      accessPoint: r.access_point,
      splitterTitle: r.splitter_title,
      splitterPort: r.splitter_port,
      city: r.city,
    }));
    const payload = aggregateCancellations(rows);
    pruneExpiredCacheEntries(cancellationsSummaryCache, CANCELLATIONS_SUMMARY_TTL_MS, now);
    cancellationsSummaryCache.set(startIso, { at: now, payload });
    return res.json({ success: true, cached: false, window: { start: startIso }, data: payload });
  } catch (error) {
    console.error('Erro ao agregar cancelamentos:', error.message, error.code ?? '');
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Cancelamentos de um único splitter (tela de detalhe) + correlação com a última massiva.
const CANCELLATIONS_BY_SPLITTER_TTL_MS = 10 * 60_000;
/** @type {Map<string, { at: number, payload: unknown }>} chave = `${title}|${startIso}|${eventIso}|${windowDays}` */
const cancellationsBySplitterCache = new Map();

const CANCELLATIONS_BY_SPLITTER_SQL = `
SELECT
    aaco.contract_id  AS contract_id,
    aaco.date         AS canceled_at,
    c.cancellation_motive AS motive,
    pa.city           AS city
FROM authentication_contract_connection_occurrences aaco
LEFT JOIN contracts c         ON c.id  = aaco.contract_id
LEFT JOIN people_addresses pa ON pa.id = c.people_address_id
WHERE aaco.date >= $1
  AND c.v_status = 'Cancelado'
  AND (aaco.authentication_splitter_port_data::json->'AuthenticationSplitter'->>'title') = $2
`;

app.get('/api/cancellations/by-splitter', async (req, res) => {
  try {
    const title = String(req.query.title ?? '').trim();
    if (title === '') {
      return res.status(400).json({ success: false, error: 'Parâmetro "title" obrigatório.' });
    }

    const startParam = String(req.query.start ?? '').trim();
    const start = startParam !== ''
      ? new Date(startParam)
      : new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(start.getTime())) {
      return res.status(400).json({ success: false, error: 'Parâmetro "start" inválido.' });
    }
    const startIso = start.toISOString().slice(0, 10);

    const eventParam = String(req.query.eventAt ?? '').trim();
    const eventAt = eventParam !== '' ? new Date(eventParam) : null;
    const eventValid = eventAt != null && !Number.isNaN(eventAt.getTime());
    const eventIso = eventValid ? eventAt.toISOString() : '';

    const windowDaysRaw = Number.parseInt(String(req.query.windowDays ?? '30'), 10);
    const windowDays = Number.isFinite(windowDaysRaw) && windowDaysRaw > 0 ? windowDaysRaw : 30;

    const cacheKey = `${title}|${startIso}|${eventIso}|${windowDays}`;
    const now = Date.now();
    const force = String(req.query.force ?? '') === 'true';
    const cached = cancellationsBySplitterCache.get(cacheKey);
    if (!force && cached && now - cached.at < CANCELLATIONS_BY_SPLITTER_TTL_MS) {
      return res.json({ success: true, cached: true, window: { start: startIso }, data: cached.payload });
    }

    const result = await queryWithTransientRetry(CANCELLATIONS_BY_SPLITTER_SQL, [startIso, title], {
      retries: 1,
      delayMs: 200,
    });
    const rows = result.rows.map((r) => ({
      contractId: r.contract_id,
      canceledAt: r.canceled_at,
      motive: r.motive,
      city: r.city,
    }));
    const payload = aggregateSplitterCancellations(rows, {
      eventAt: eventValid ? eventAt : null,
      windowDays,
    });
    pruneExpiredCacheEntries(cancellationsBySplitterCache, CANCELLATIONS_BY_SPLITTER_TTL_MS, now);
    cancellationsBySplitterCache.set(cacheKey, { at: now, payload });
    return res.json({ success: true, cached: false, window: { start: startIso }, data: payload });
  } catch (error) {
    console.error('Erro ao agregar cancelamentos do splitter:', error.message, error.code ?? '');
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Base ativa por tipo de local e condomínio — denominador para a taxa de churn normalizada.
// Reaproveita a SPLITTERS_BASE_QUERY (comprovada) com DISTINCT por splitter; muda devagar → cache longo.
const CANCELLATIONS_ACTIVE_BASE_TTL_MS = 60 * 60_000;
/** @type {{ at: number, payload: unknown } | null} */
let cancellationsActiveBaseCache = null;

const CANCELLATIONS_ACTIVE_BASE_SQL = `
SELECT
  s.tipo_local           AS tipo_local,
  s.nome_condominio      AS nome_condominio,
  COUNT(*)::int          AS splitters,
  SUM(s.busy_count)::int AS active_clients
FROM (
  SELECT DISTINCT ON (base."ID[SPLT.SECUNDARIO]")
    base."ID[SPLT.SECUNDARIO]"           AS id,
    NULLIF(TRIM(base."TIPO LOCAL"), '')  AS tipo_local,
    NULLIF(TRIM(base."NOME CONDOMÍNIO"), '') AS nome_condominio,
    COALESCE(base."BUSY_COUNT", 0)::int  AS busy_count
  FROM (${SPLITTERS_BASE_QUERY}) base
  WHERE base."ID[SPLT.SECUNDARIO]" IS NOT NULL
  ORDER BY base."ID[SPLT.SECUNDARIO]" ASC
) s
GROUP BY s.tipo_local, s.nome_condominio
`;

app.get('/api/cancellations/active-base', async (req, res) => {
  try {
    const now = Date.now();
    const force = String(req.query.force ?? '') === 'true';
    if (!force && cancellationsActiveBaseCache && now - cancellationsActiveBaseCache.at < CANCELLATIONS_ACTIVE_BASE_TTL_MS) {
      return res.json({ success: true, cached: true, data: cancellationsActiveBaseCache.payload });
    }

    const result = await queryWithTransientRetry(CANCELLATIONS_ACTIVE_BASE_SQL, [], {
      retries: 1,
      delayMs: 200,
    });

    let total = 0;
    const byTipoLocal = { 'CONDOMÍNIO': 0, UNIDADE: 0 };
    const byCondominio = {};
    for (const row of result.rows) {
      const active = Number(row.active_clients ?? 0) || 0;
      total += active;
      const tipo = String(row.tipo_local ?? '').trim().toUpperCase();
      if (tipo === 'CONDOMÍNIO') {
        byTipoLocal['CONDOMÍNIO'] += active;
        const name = String(row.nome_condominio ?? '').trim();
        if (name) byCondominio[name] = (byCondominio[name] ?? 0) + active;
      } else {
        byTipoLocal.UNIDADE += active;
      }
    }

    const payload = { total, byTipoLocal, byCondominio };
    cancellationsActiveBaseCache = { at: now, payload };
    return res.json({ success: true, cached: false, data: payload });
  } catch (error) {
    console.error('Erro ao consultar base ativa por local:', error.message, error.code ?? '');
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Áreas/condomínios em risco: onde massiva foi seguida de churn de rede na janela pós-evento.
const CANCELLATIONS_MASSIVA_IMPACT_TTL_MS = 30 * 60_000;
/** @type {Map<string, { at: number, payload: unknown }>} chave = `${startIso}|${windowDays}` */
const cancellationsMassivaImpactCache = new Map();

app.get('/api/cancellations/massiva-impact', async (req, res) => {
  try {
    const startParam = String(req.query.start ?? '').trim();
    const start = startParam !== ''
      ? new Date(startParam)
      : new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(start.getTime())) {
      return res.status(400).json({ success: false, error: 'Parâmetro "start" inválido.' });
    }
    const startIso = start.toISOString().slice(0, 10);

    const windowDaysRaw = Number.parseInt(String(req.query.windowDays ?? '30'), 10);
    const windowDays = Number.isFinite(windowDaysRaw) && windowDaysRaw > 0 ? windowDaysRaw : 30;

    const cacheKey = `${startIso}|${windowDays}`;
    const now = Date.now();
    const force = String(req.query.force ?? '') === 'true';
    const cached = cancellationsMassivaImpactCache.get(cacheKey);
    if (!force && cached && now - cached.at < CANCELLATIONS_MASSIVA_IMPACT_TTL_MS) {
      return res.json({ success: true, cached: true, window: { start: startIso }, data: cached.payload });
    }

    // Churn (Voalle) é essencial; o histórico de massivas (MySQL) é best-effort — se falhar
    // ou não estiver configurado, a seção degrada para vazio (com flag) em vez de dar erro.
    const [cancelResult, eventsWrapped] = await Promise.all([
      queryWithTransientRetry(CANCELLATIONS_SELECT_SQL, [startIso], { retries: 1, delayMs: 200 }),
      Promise.resolve()
        .then(() => massivaHistoryStore.getMassivaEventsWithSplitterInPeriod({ openedAtFrom: start }))
        .then((events) => ({ ok: true, events: Array.isArray(events) ? events : [] }))
        .catch((err) => {
          console.error('[massiva-impact] histórico de massivas indisponível:', err?.message ?? err, err?.code ?? '');
          return { ok: false, events: [] };
        }),
    ]);

    const cancelRows = cancelResult.rows.map((r) => ({
      splitterTitle: r.splitter_title,
      canceledAt: r.canceled_at,
      motive: r.motive,
    }));

    const events = eventsWrapped.events;
    const ranking = correlateMassivaChurn(cancelRows, events, { windowDays, topLimit: 50 });
    const payload = {
      windowDays,
      eventsCount: events.length,
      massivaAvailable: eventsWrapped.ok,
      ranking,
    };
    pruneExpiredCacheEntries(cancellationsMassivaImpactCache, CANCELLATIONS_MASSIVA_IMPACT_TTL_MS, now);
    cancellationsMassivaImpactCache.set(cacheKey, { at: now, payload });
    return res.json({ success: true, cached: false, window: { start: startIso }, data: payload });
  } catch (error) {
    console.error('Erro ao correlacionar massiva × churn:', error.message, error.code ?? '');
    return res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/stats', async (req, res) => {
  try {
    const row = await queryCurrentNetworkStatsRow(pool);
    const massivaLive = await massivaHistoryStore.getOpenMassivaDashboardKpis();
    const baselineSnapshot = await fetchLatestDashboardKpiBaseline(pool);
    const trends = buildDashboardTrendsPayload(baselineSnapshot, row, massivaLive);

    const oltCount = Number(row.olt_count ?? 0);
    const n = (v) => {
      const x = Number(v ?? 0);
      return Number.isFinite(x) ? x : 0;
    };
    res.json({
      success: true,
      data: {
        catalog_equipment: row.catalog_equipment,
        occupied_ports: row.occupied_ports,
        total_port_capacity: n(row.total_port_capacity),
        equipment_occupancy_green: n(row.equipment_occupancy_green),
        equipment_occupancy_yellow: n(row.equipment_occupancy_yellow),
        equipment_occupancy_red: n(row.equipment_occupancy_red),
        olt_count: Number.isFinite(oltCount) ? oltCount : 0,
        /** Legado: nomes antigos do dashboard */
        active_splitters: row.catalog_equipment,
        online_clients: row.occupied_ports,
      },
      /** % vs valores da última linha em `dashboard_kpi_daily` (pode ser captura de hoje = variação desde o snapshot). */
      trends,
    });
  } catch (error) {
    console.error('Erro ao buscar estatísticas:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/** Grava/atualiza o snapshot do dia (fus São Paulo). Usado pelo POST e pelo cron matinal. */
async function captureDashboardKpiDaily() {
  if (!dashboardKpiSnapshotWritesEnabled) {
    throw new Error(
      'Snapshot KPI indisponível: PostgreSQL só leitura. Use DB_HOST/URL com escrita no primário.',
    );
  }
  await ensureDashboardKpiTable(pool);
  const row = await queryCurrentNetworkStatsRow(pool);
  const massiva = await massivaHistoryStore.getOpenMassivaDashboardKpis();

  await pool.query(
    `INSERT INTO dashboard_kpi_daily (
      snapshot_date,
      catalog_equipment,
      occupied_ports,
      equipment_occupancy_green,
      equipment_occupancy_yellow,
      equipment_occupancy_red,
      olt_count,
      massiva_open_count,
      massiva_affected_open_sum,
      captured_at
    ) VALUES (
      ${DASHBOARD_KPI_TODAY_SQL},
      $1, $2, $3, $4, $5, $6, $7, $8,
      NOW()
    )
    ON CONFLICT (snapshot_date) DO UPDATE SET
      catalog_equipment = EXCLUDED.catalog_equipment,
      occupied_ports = EXCLUDED.occupied_ports,
      equipment_occupancy_green = EXCLUDED.equipment_occupancy_green,
      equipment_occupancy_yellow = EXCLUDED.equipment_occupancy_yellow,
      equipment_occupancy_red = EXCLUDED.equipment_occupancy_red,
      olt_count = EXCLUDED.olt_count,
      massiva_open_count = EXCLUDED.massiva_open_count,
      massiva_affected_open_sum = EXCLUDED.massiva_affected_open_sum,
      captured_at = EXCLUDED.captured_at`,
    [
      nStats(row.catalog_equipment),
      nStats(row.occupied_ports),
      nStats(row.equipment_occupancy_green),
      nStats(row.equipment_occupancy_yellow),
      nStats(row.equipment_occupancy_red),
      nStats(row.olt_count),
      massiva.openMassivas,
      massiva.affectedClientsOpen,
    ],
  );

  const dateRow = await pool.query(`SELECT ${DASHBOARD_KPI_TODAY_SQL} AS d`);
  return { snapshot_date: dateRow.rows[0]?.d ?? null };
}

/**
 * Grava/atualiza o snapshot do dia (fus São Paulo) com KPIs atuais + massivas abertas (MySQL).
 * Também roda automaticamente de manhã (cron no fuso America/Sao_Paulo), salvo se desativado no .env.
 */
app.post('/api/dashboard/kpi-daily-snapshot', async (req, res) => {
  try {
    const { snapshot_date: snapshotDate } = await captureDashboardKpiDaily();
    res.json({
      success: true,
      snapshot_date: snapshotDate,
      message: 'Snapshot diário gravado.',
    });
  } catch (error) {
    console.error('Erro ao gravar snapshot de KPIs:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

async function startServer() {
  // Escutar primeiro: /api/health fica pronto de imediato (Docker/Portainer). Antes, await a
  // Postgresql/MySQL podia atrasar ou bloquear e o healthcheck falhava (container unhealthy).
  await new Promise((resolve, reject) => {
    const httpServer = app.listen(port, () => {
      logger.info(`BFF Local rodando em http://localhost:${port}`);
      resolve();
    });
    httpServer.on('error', reject);
  });

  try {
    await ensureDashboardKpiTable(pool);
    if (dashboardKpiSnapshotWritesEnabled) {
      logger.info('Tabela dashboard_kpi_daily (PostgreSQL) verificada.');
    }
  } catch (error) {
    logger.error('Arranque: falha ao verificar PostgreSQL (conexao ou DDL). Rotas com DB podem falhar.', {
      error,
    });
  }

  if (massivaHistoryStore.configured) {
    try {
      await massivaHistoryStore.ensureReady();
      logger.info('Histórico local de massivas (MySQL) pronto.');

      const hasReliefSnapshot = await massivaHistoryStore.hasCompletedNetworkReliefSnapshot(
        SPLITTER_MAP_STRAIGHT_RADIUS_METERS,
        STREET_RELIEF_MAX_ROUTE_METERS,
      );
      if (
        !hasReliefSnapshot &&
        !isNetworkReliefSnapshotInflight(
          SPLITTER_MAP_STRAIGHT_RADIUS_METERS,
          STREET_RELIEF_MAX_ROUTE_METERS,
        )
      ) {
        scheduleNetworkReliefSnapshotCapture(
          SPLITTER_MAP_STRAIGHT_RADIUS_METERS,
          STREET_RELIEF_MAX_ROUTE_METERS,
        );
        logger.info(
          '[network-relief-snapshot] Snapshot 200 m ausente — captura em background iniciada (leitura da fila usa só a tabela).',
        );
      }
    } catch (error) {
      logger.error('Arranque: falha ao preparar MySQL (massiva).', { error });
    }
  } else {
    logger.warn('Histórico local de massivas (MySQL) desativado: configure MASSIVA_MYSQL_* no .env.local.');
  }

  startConferenciaScheduler({
    service: massivaConferenciaService,
    store: massivaConferenciaStore,
    env: process.env,
    logger,
  });

  {
    const { service, store, gateway } = getGmudClientSync();
    startGmudClientSyncScheduler({ service, store, gateway, env: process.env, logger });
  }

  startGmudCorListaScheduler({ service: getGmudCorLista(), env: process.env, logger });

  {
    const { suppressed, gateway, service } = getEventReinclusion();
    startEventReinclusionScheduler({ service, store: suppressed, gateway, env: process.env, logger });
  }

  const kpiCronDisabled = String(process.env.DASHBOARD_KPI_CRON_DISABLED ?? '').toLowerCase() === 'true';
  const kpiCronExpr = (process.env.DASHBOARD_KPI_CRON ?? '0 6 * * *').trim();
  if (!dashboardKpiSnapshotWritesEnabled) {
    logger.info('[dashboard-kpi] Cron não registrado (PostgreSQL só leitura).');
  } else if (!kpiCronDisabled) {
    cron.schedule(
      kpiCronExpr,
      async () => {
        try {
          const { snapshot_date: d } = await captureDashboardKpiDaily();
          logger.info(`[dashboard-kpi] Snapshot agendado OK (data operacional: ${d}).`);
        } catch (error) {
          logger.error('[dashboard-kpi] Falha no snapshot agendado:', { error });
        }
      },
      { timezone: 'America/Sao_Paulo' },
    );
    logger.info(
      `[dashboard-kpi] Cron ativo: "${kpiCronExpr}" America/Sao_Paulo (padrão 06:00). Desative com DASHBOARD_KPI_CRON_DISABLED=true.`,
    );
  } else {
    logger.info('[dashboard-kpi] Cron desativado (DASHBOARD_KPI_CRON_DISABLED=true).');
  }

  const splitterSnapshotCronDisabled =
    String(process.env.SPLITTER_SNAPSHOT_CRON_DISABLED ?? '').toLowerCase() === 'true';
  const splitterSnapshotCronExpr = (process.env.SPLITTER_SNAPSHOT_CRON ?? '59 23 * * *').trim();
  if (!massivaHistoryStore.configured) {
    logger.info('[splitter-snapshot] Cron não registrado (MySQL de massivas não configurado).');
  } else if (!splitterSnapshotCronDisabled) {
    cron.schedule(
      splitterSnapshotCronExpr,
      async () => {
        try {
          const data = await captureSplitterSnapshots();
          logger.info(
            `[splitter-snapshot] Captura agendada OK (${data.insertedOrUpdated} alterados, ${data.skippedUnchanged} sem mudança, ${data.snapshotCount} avaliados).`,
          );
        } catch (error) {
          logger.error('[splitter-snapshot] Falha na captura agendada:', { error });
        }
      },
      { timezone: 'America/Sao_Paulo' },
    );
    logger.info(
      `[splitter-snapshot] Cron ativo: "${splitterSnapshotCronExpr}" America/Sao_Paulo (padrão 23:59). Desative com SPLITTER_SNAPSHOT_CRON_DISABLED=true.`,
    );
  } else {
    logger.info('[splitter-snapshot] Cron desativado (SPLITTER_SNAPSHOT_CRON_DISABLED=true).');
  }

  const networkReliefSnapshotCronDisabled =
    String(process.env.NETWORK_RELIEF_SNAPSHOT_CRON_DISABLED ?? '').toLowerCase() === 'true';
  const networkReliefSnapshotCronExpr = (process.env.NETWORK_RELIEF_SNAPSHOT_CRON ?? '*/10 * * * *').trim();
  if (!massivaHistoryStore.configured) {
    logger.info('[network-relief-snapshot] Cron não registrado (MySQL não configurado).');
  } else if (!networkReliefSnapshotCronDisabled) {
    cron.schedule(
      networkReliefSnapshotCronExpr,
      async () => {
        try {
          const data = await captureNetworkReliefSnapshot({
            straightRadiusMeters: SPLITTER_MAP_STRAIGHT_RADIUS_METERS,
            maxRouteMeters: STREET_RELIEF_MAX_ROUTE_METERS,
          });
          logger.info(
            `[network-relief-snapshot] Snapshot agendado OK (${data.entryCount} casos sem alívio, ${data.scannedCount} avaliados).`,
          );
        } catch (error) {
          logger.error('[network-relief-snapshot] Falha na captura agendada:', { error });
        }
      },
      { timezone: 'America/Sao_Paulo' },
    );
    logger.info(
      `[network-relief-snapshot] Cron ativo: "${networkReliefSnapshotCronExpr}" America/Sao_Paulo (padrão a cada 10 min). Desative com NETWORK_RELIEF_SNAPSHOT_CRON_DISABLED=true.`,
    );
  } else {
    logger.info('[network-relief-snapshot] Cron desativado (NETWORK_RELIEF_SNAPSHOT_CRON_DISABLED=true).');
  }

  // Reconciliação: acha linhas de massiva_history que só foram gravadas pela antecipação
  // (ver registerOpenedHistoryEarly no front) e cuja gravação final nunca completou —
  // "history_complete = 0" por tempo demais. Sinaliza nos logs e, se configurado, num
  // webhook (reaproveita o padrão de webhook já usado em outras integrações do projeto).
  // Resposta ao item 3 da revisão da PR #45 (gravação antecipada do histórico de massiva).
  const reconciliationCronDisabled =
    String(process.env.MASSIVA_RECONCILIATION_CRON_DISABLED ?? '').toLowerCase() === 'true';
  const reconciliationCronExpr = (process.env.MASSIVA_RECONCILIATION_CRON ?? '*/15 * * * *').trim();
  const reconciliationThresholdHours = (() => {
    const n = Number.parseInt(process.env.MASSIVA_RECONCILIATION_THRESHOLD_HOURS ?? '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  })();
  const reconciliationWebhookUrl = String(process.env.MASSIVA_RECONCILIATION_WEBHOOK_URL ?? '').trim();

  if (!massivaHistoryStore.configured) {
    logger.info('[massiva-reconciliation] Cron não registrado (MySQL de massivas não configurado).');
  } else if (!reconciliationCronDisabled) {
    cron.schedule(
      reconciliationCronExpr,
      async () => {
        try {
          const stale = await massivaHistoryStore.getStaleIncompleteHistory(reconciliationThresholdHours);
          if (stale.length === 0) return;

          logger.warn(
            `[massiva-reconciliation] ${stale.length} linha(s) de histórico incompletas há mais de ${reconciliationThresholdHours}h.`,
            { items: stale },
          );

          if (reconciliationWebhookUrl !== '') {
            const linhas = stale
              .map((item) => `• ${item.protocol ?? item.assignmentId ?? item.id} — ${item.title || '(sem título)'} (aberta ${item.openedAt}, status ${item.status})`)
              .join('\n');
            try {
              await fetch(reconciliationWebhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  text: `⚠️ ${stale.length} massiva(s) com histórico incompleto há mais de ${reconciliationThresholdHours}h — confira manualmente no Elleven:\n${linhas}`,
                }),
              });
            } catch (webhookError) {
              logger.error('[massiva-reconciliation] Falha ao postar alerta no webhook.', { error: webhookError });
            }
          }
        } catch (error) {
          logger.error('[massiva-reconciliation] Falha ao consultar histórico incompleto.', { error });
        }
      },
      { timezone: 'America/Sao_Paulo' },
    );
    logger.info(
      `[massiva-reconciliation] Cron ativo: "${reconciliationCronExpr}" America/Sao_Paulo (padrão a cada 15 min, limiar ${reconciliationThresholdHours}h)` +
        (reconciliationWebhookUrl !== '' ? ', com webhook configurado' : ', sem webhook — só log') +
        '. Desative com MASSIVA_RECONCILIATION_CRON_DISABLED=true.',
    );
  } else {
    logger.info('[massiva-reconciliation] Cron desativado (MASSIVA_RECONCILIATION_CRON_DISABLED=true).');
  }
}

process.on('uncaughtException', (error) => {
  logger.fatal('uncaught_exception', { error });
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.fatal('unhandled_rejection', { reason });
});

app.use((error, req, res, next) => {
  logger.error('express_error', {
    message: error?.message,
    stack: error?.stack,
    method: req.method,
    url: req.originalUrl,
  });

  res.status(error?.status || 500).json({
    success: false,
    error: 'Internal server error',
  });
});

startServer().catch((error) => {
  logger.fatal('Falha ao iniciar o BFF Local:', { error });
  process.exit(1);
});







