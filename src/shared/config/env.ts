/**
 * Configuração centralizada (somente variáveis públicas VITE_*).
 * Valores padrão espelham o uso atual no app Flutter onde aplicável.
 */

function str(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const t = value.trim()
  return t.length > 0 ? t : fallback
}

function csv(value: unknown): string[] {
  if (typeof value !== 'string') return []
  return value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item !== '')
}

function int(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value === 'string') {
    const n = Number.parseInt(value.trim(), 10)
    if (Number.isFinite(n)) return n
  }
  return fallback
}

/**
 * Base do BFF usada em `bffClient`.
 * Em `npm run dev`, se `VITE_BFF_BASE_URL` estiver vazio, usa URL relativa (`/api/...`) no mesmo
 * origin do Vite — o `server.proxy` em `vite.config.ts` encaminha ao gateway e evita CORS.
 * Se precisar apontar direto ao HTTPS do BFF no browser, defina `VITE_BFF_BASE_URL` (aí o
 * backend precisa liberar CORS para o origin do app).
 */
function bffBaseUrlResolved(): string {
  const fromEnv = str(import.meta.env.VITE_BFF_BASE_URL, '')
  if (fromEnv !== '') return fromEnv

  // Fallback para desenvolvimento (proxy local /api)
  if (import.meta.env.DEV) return ''

  // Em produção, se VITE_BFF_BASE_URL não foi definida, tenta VITE_LOCAL_BFF_URL
  const localEnv = str(import.meta.env.VITE_LOCAL_BFF_URL, '')
  if (localEnv !== '') return localEnv

  // Caso as variáveis não estejam definidas em PROD, retornamos vazio para forçar path relativo
  // O Vite Preview ou Nginx fará o proxy para o backend apropriado.
  return ''
}

/**
 * Path do POST de abertura no BFF. Em `vite` dev, se `VITE_MASSIVA_OPEN_PATH` estiver vazio,
 * em dev usa salvar-massiva-via-api se a variável estiver vazia.
 * Build de produção exige variável (ou o deploy define).
 */
function massivaOpenPathResolved(): string {
  const fromEnv = str(import.meta.env.VITE_MASSIVA_OPEN_PATH, '')
  if (fromEnv !== '') return fromEnv
  if (import.meta.env.DEV) return '/api/v1/massivas/salvar-massiva-via-api'
  return ''
}

/** Em dev, espelha `.env.example` quando a variável não está definida (paridade com `massivaOpenPath`). */
function massivaClosePathResolved(): string {
  const fromEnv = str(import.meta.env.VITE_MASSIVA_CLOSE_PATH, '')
  if (fromEnv !== '') return fromEnv
  if (import.meta.env.DEV) return '/api/v1/massivas/finalizar-chamado-via-api'
  return ''
}

/** POST de abertura de protocolo de infraestrutura vinculado à massiva (gateway → opendetailedsolicitation). */
function massivaInfraOpenPathResolved(): string {
  const fromEnv = str(import.meta.env.VITE_MASSIVA_INFRA_OPEN_PATH, '')
  if (fromEnv !== '') return fromEnv
  if (import.meta.env.DEV) return '/api/v1/massivas/abrir-protocolo-infra-via-api'
  return ''
}

/** POST de registro de afetados após abertura (`usuarioAfetadoEntities` + `assignmentId`). */
function massivaAfetadosPathResolved(): string {
  const fromEnv = str(import.meta.env.VITE_MASSIVA_AFETADOS_PATH, '')
  if (fromEnv !== '') return fromEnv
  if (import.meta.env.DEV) return '/api/v1/afetados'
  return ''
}

/** GET listagem de massivas — em dev assume path do BFF se a variável estiver vazia. */
function massivaListPathResolved(): string {
  const fromEnv = str(import.meta.env.VITE_MASSIVA_LIST_PATH, '')
  if (fromEnv !== '') return fromEnv
  if (import.meta.env.DEV) return '/api/v1/massivas/recuperar-pelo-banco'
  return ''
}

/**
 * Base URL para GET `/api/splitters` e rotas SQL no projeto `server/`.
 * Em dev, sem `VITE_LOCAL_BFF_URL`, assume-se o Node local em `http://localhost:3001`
 * (comportamento histórico). Para apontar para outro host, defina `VITE_LOCAL_BFF_URL`.
 *
 * Nota: usar base vazia para passar só pelo proxy do Vite quebra quem depende do `server/`
 * na 3001 — por isso não é o default.
 */
function localBffUrlResolved(): string {
  const fromEnv = str(import.meta.env.VITE_LOCAL_BFF_URL, '')
  if (fromEnv !== '') return fromEnv.replace(/\/$/, '')

  if (import.meta.env.DEV) return 'http://localhost:3001'

  return ''
}

export const env = {
  hubOrigin: str(
    import.meta.env.VITE_HUB_ORIGIN,
    'https://hub-apps.sebratel.net.br',
  ),
  bffBaseUrl: bffBaseUrlResolved(),
  /** Endpoint opcional de perfil do Hub (paridade com HUB_SESSION_ENDPOINT no Flutter). */
  hubSessionEndpoint: str(import.meta.env.VITE_HUB_SESSION_ENDPOINT, ''),
  /** Client ID web para solicitar o Google ID token no browser. */
  googleClientId: str(import.meta.env.VITE_GOOGLE_CLIENT_ID, ''),
  /** Redirect URI fixa do OAuth Google, usada para evitar mismatch entre localhost/127.0.0.1/portas. */
  googleRedirectUri: str(import.meta.env.VITE_GOOGLE_REDIRECT_URI, ''),
  /**
   * Reverse geocode (paridade `REVERSE_GEOCODE_ENDPOINT` no Flutter).
   * Recomendado no web para evitar CORS ao Nominatim; se vazio, tenta Nominatim direto.
   */
  reverseGeocodeEndpoint: str(
    import.meta.env.VITE_REVERSE_GEOCODE_ENDPOINT,
    '',
  ),
  devSessionToken: str(import.meta.env.VITE_DEV_SESSION_TOKEN, ''),
  /**
   * GeoGrid: só a base URL (sinal de "habilitado", não é segredo). As chamadas passam
   * sempre pelo BFF (`/api/geogrid`), que injeta a `api-key` no backend (`GEOGRID_API_KEY`).
   */
  geogridBaseUrl: str(
    import.meta.env.VITE_GEOGRID_BASE_URL,
    'https://eros.geogridmaps.com.br/sebratel/api/v3',
  ),
  /**
   * GET no BFF — listagem de massivas (paridade `MASSIVA_API_GATEWAY_LIST_ENDPOINT` no Flutter,
   * mas sempre como path relativo ao `bffBaseUrl`). Ex.: `/api/v1/massivas/recuperar-pelo-banco`
   */
  massivaListPath: massivaListPathResolved(),
  /**
   * Grava massivas pelo splitters-service (Elleven e MariaDB numa chamada só) em vez de chamar o gateway e o
   * backend Node em separado. Desligado por padrão: exige o splitters-service novo publicado no gateway.
   */
  massivaSplittersService: import.meta.env.VITE_MASSIVA_SPLITTERS_SERVICE === 'true',
  /**
   * Lê splitters, massivas, ONU, clientes, GeoGrid, AutoISP e endereços pelo splitters-service em vez do backend
   * Node (ver `splittersApi.ts`). Desligado por padrão: exige as rotas `/api/v1/splitters/painel` no gateway.
   */
  painelSplittersService: import.meta.env.VITE_PAINEL_SPLITTERS_SERVICE === 'true',
  /** POST de abertura de massiva no BFF (paridade `MASSIVA_API_GATEWAY_ENDPOINT` no Flutter, como path). */
  massivaOpenPath: massivaOpenPathResolved(),
  /** DELETE para encerramento de massiva no BFF (paridade `finalizar-chamado-via-api`). */
  massivaClosePath: massivaClosePathResolved(),
  /** DELETE para encerramento de GMUD no gateway (endpoint dedicado, sem a lógica de vinculados). */
  gmudClosePath: str(import.meta.env.VITE_GMUD_CLOSE_PATH, '/api/v1/gmud/encerrar-via-api'),
  /**
   * Template da URL de um protocolo no Elleven/Voalle (web), para o botão "Abrir no Elleven"
   * no detalhe da GMUD. `{protocol}` é o placeholder do número. O UUID no caminho é o tenant
   * da Sebratel (fixo). Sobrescreva por `VITE_ELLEVEN_PROTOCOL_URL` se o tenant/rota mudar.
   * Vazio = botão oculto.
   */
  ellevenProtocolUrlTemplate: str(
    import.meta.env.VITE_ELLEVEN_PROTOCOL_URL,
    'https://erp.sebratel.net.br/ui/a856a7d6-67eb-43ed-aa08-e516a1b3e70d/legacy/internal/attendance#/customer-attendance/{protocol}',
  ),
  /** POST de relato no protocolo da GMUD (sem encerrar), ex.: reagendamento. */
  gmudReportPath: str(import.meta.env.VITE_GMUD_REPORT_PATH, '/api/v1/gmud/relato-via-api'),
  /** POST de abertura de protocolo de infraestrutura no BFF (`abrir-protocolo-infra-via-api`). */
  massivaInfraOpenPath: massivaInfraOpenPathResolved(),
  /** POST de afetados no BFF (segunda etapa após abertura). */
  massivaAfetadosPath: massivaAfetadosPathResolved(),
  /**
   * Código do ponto de acesso usado em chamados de sistema (sem rota de rede).
   * Confirmar com a equipe qual authenticationAccessPointCode o Elleven aceita para incidentes
   * de sistema interno/externo e definir aqui ou em VITE_MASSIVA_SISTEMA_AP_CODE.
   */
  massivaSistemaApCode: str(import.meta.env.VITE_MASSIVA_SISTEMA_AP_CODE, ''),
  /**
   * Corpo do DELETE `finalizar-chamado-via-api`: o BFF espera os mesmos campos da integração Elleven
   * (strings), não só assignmentId + description.
   */
  massivaCloseIncidentStatusId: str(
    import.meta.env.VITE_MASSIVA_CLOSE_INCIDENT_STATUS_ID,
    '4',
  ),
  /** `incidentStatusId` de cancelamento na Voalle (8 = Cancelado). Mesmo endpoint do encerramento. */
  massivaCancelIncidentStatusId: str(
    import.meta.env.VITE_MASSIVA_CANCEL_INCIDENT_STATUS_ID,
    '8',
  ),
  /** IDs adicionais de `incidentStatusId` tratados como encerrado/cancelado (ex.: `3,5`). */
  massivaClosedIncidentStatusIds: str(
    import.meta.env.VITE_MASSIVA_CLOSED_INCIDENT_STATUS_IDS,
    '',
  ),
  massivaCloseProgress: str(import.meta.env.VITE_MASSIVA_CLOSE_PROGRESS, '0'),
  massivaClosePriority: str(import.meta.env.VITE_MASSIVA_CLOSE_PRIORITY, '35'),
  massivaCloseNotificationTarget: str(
    import.meta.env.VITE_MASSIVA_CLOSE_NOTIFICATION_TARGET,
    '0',
  ),
  massivaClosePrivateReport: str(
    import.meta.env.VITE_MASSIVA_CLOSE_PRIVATE_REPORT,
    'true',
  ),
  /** Base da API de afetados para limpeza pós-encerramento (`.../protocol/{id}`). */
  massivaAffectedUsersPath: str(import.meta.env.VITE_MASSIVA_AFFECTED_USERS_PATH, ''),
  /** Endpoint de listagem de eventos do AutoISP (não é segredo — só a URL). A autenticação
   * é feita no backend (`AUTOISP_*`), que devolve o token via `GET /api/autoisp/token`. */
  autoIspEventsEndpoint: str(import.meta.env.VITE_AUTOISP_EVENTS_ENDPOINT, ''),
  /** BFF operacional para queries SQL/auxiliares (local no dev, remoto em staging/prod). */
  localBffUrl: localBffUrlResolved(),
  /**
   * OpenID Connect (react-oidc-context / oidc-client-ts). Quando authority e client_id
   * estão preenchidos, o app exige login OIDC e envia `access_token` no Bearer do BFF.
   */
  oidcAuthority: str(import.meta.env.VITE_OIDC_AUTHORITY, ''),
  oidcClientId: str(import.meta.env.VITE_OIDC_CLIENT_ID, ''),
  /** Path absoluto no mesmo origin do app (ex. /callback). */
  oidcRedirectPath: str(import.meta.env.VITE_OIDC_REDIRECT_PATH, '/callback'),
  oidcScope: str(import.meta.env.VITE_OIDC_SCOPE, 'openid profile email'),
  /** Opcional; se vazio, usa `window.location.origin` em runtime. */
  oidcPostLogoutRedirectUri: str(import.meta.env.VITE_OIDC_POST_LOGOUT_REDIRECT_URI, ''),
  firebaseApiKey: str(import.meta.env.VITE_FIREBASE_API_KEY, ''),
  firebaseAuthDomain: str(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN, ''),
  firebaseProjectId: str(import.meta.env.VITE_FIREBASE_PROJECT_ID, ''),
  firebaseStorageBucket: str(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET, ''),
  firebaseMessagingSenderId: str(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID, ''),
  firebaseAppId: str(import.meta.env.VITE_FIREBASE_APP_ID, ''),
  /** Modo de autenticação mockada (pula login OIDC/Google). */
  authMock: import.meta.env.VITE_AUTH_MOCK === 'true',
  mockUserEmail: str(import.meta.env.VITE_MOCK_USER_EMAIL, ''),
  mockUserName: str(import.meta.env.VITE_MOCK_USER_NAME, ''),
  accessAllowedEmails: csv(import.meta.env.VITE_ACCESS_ALLOWED_EMAILS),
  accessAllowedEmailDomain: str(import.meta.env.VITE_ACCESS_ALLOWED_EMAIL_DOMAIN, '').toLowerCase(),
  /**
   * Auto-refresh do detalhe de splitter (clientes/portas + dados técnicos), em ms.
   * Padrão conservador para reduzir carga no BFF.
   */
  splitterDetailRefreshMs: Math.min(
    5 * 60_000,
    Math.max(15_000, int(import.meta.env.VITE_SPLITTER_DETAIL_REFRESH_MS, 60_000)),
  ),
  /**
   * URL ou path do ícone do botão flutuante "Solicitar acesso" (ex. `/meu-icone.png` em `public/`
   * ou `https://...`). Se vazio, usa ícone padrão ou imagem guardada no navegador (ver componente).
   */
  accessRequestFabImage: str(import.meta.env.VITE_ACCESS_REQUEST_FAB_IMAGE, ''),
  /**
   * Retrato ISA no hero da home (`public/` ou URL absoluta). Se vazio, usa `/isa-hero.png`.
   */
  isaHeroImage: str(import.meta.env.VITE_ISA_HERO_IMAGE, ''),
  /**
   * Elastic APM RUM (browser). Vazio = desligado, e o agente nem chega a ser descarregado
   * (o import é dinâmico). O endereço tem de ser alcançável pelo NAVEGADOR do utilizador —
   * um host interno do Docker (`http://apm-server:8200`) não serve aqui.
   */
  apmServerUrl: str(import.meta.env.VITE_APM_SERVER_URL, ''),
  apmServiceName: str(import.meta.env.VITE_APM_SERVICE_NAME, 'splitters-web'),
  apmServiceVersion: str(import.meta.env.VITE_APM_SERVICE_VERSION, ''),
  apmEnvironment: str(
    import.meta.env.VITE_APM_ENVIRONMENT,
    import.meta.env.DEV ? 'development' : 'production',
  ),
} as const


export type Env = typeof env

export function isAuthMockEnabled(): boolean {
  return env.authMock
}

export function isOidcConfigured(): boolean {
  if (isAuthMockEnabled()) return false
  return env.oidcAuthority.trim() !== '' && env.oidcClientId.trim() !== ''
}

export function isFirebaseAuthConfigured(): boolean {
  if (isAuthMockEnabled()) return false
  return (
    env.firebaseApiKey.trim() !== '' &&
    env.firebaseAuthDomain.trim() !== '' &&
    env.firebaseProjectId.trim() !== '' &&
    env.firebaseAppId.trim() !== ''
  )
}

/**
 * AutoISP aparece no browser quando o endpoint de eventos está definido. As credenciais
 * ficam no backend (`AUTOISP_*`); se o backend não estiver configurado, o token endpoint
 * responde 503 e a UI mostra "indisponível".
 */
export function isAutoIspConfigured(): boolean {
  if (isAuthMockEnabled()) return false
  return env.autoIspEventsEndpoint.trim() !== ''
}

export function isGoogleIdentityConfigured(): boolean {
  const clientId = env.googleClientId.trim()
  if (isAuthMockEnabled()) return false
  if (clientId === '') return false
  if (clientId === 'seu_client_id_web_do_google.apps.googleusercontent.com') {
    return false
  }
  return clientId.includes('.apps.googleusercontent.com')
}

/**
 * URLs absolutas (`https://...`) ou prefixo `/__autoisp/...` (proxy do Vite em dev — evita CORS).
 */
export function isAutoIspBrowserReady(): boolean {
  if (!isAutoIspConfigured()) return false
  // O navegador só fala com o gateway: não há CORS a contornar.
  if (env.painelSplittersService) return true
  const ev = env.autoIspEventsEndpoint.trim()
  return ev.includes('://') || ev.startsWith('/__autoisp')
}

/**
 * O RUM só liga quando há um `serverUrl` absoluto: enquanto o APM Server não tiver endereço
 * público (decisão de rede/proxy reverso), a instrumentação fica no código sem enviar nada.
 */
export function isApmRumConfigured(): boolean {
  const url = env.apmServerUrl.trim()
  return url.startsWith('http://') || url.startsWith('https://')
}

/**
 * Espelha a heurística de ambiente local do Flutter (main.dart).
 */
export function isLocalDevHostname(): boolean {
  if (typeof window === 'undefined') return false
  const h = window.location.hostname
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h.endsWith('.trycloudflare.com') ||
    h.startsWith('192.168.') ||
    h.startsWith('10.') ||
    h.startsWith('172.')
  )
}
