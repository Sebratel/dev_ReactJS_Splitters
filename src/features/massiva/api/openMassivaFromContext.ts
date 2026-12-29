import { closeMassivaTicket } from '@/features/massiva/api/closeMassivaTicket'
import { excludeClientsInOtherEvents, type ClientExclusionResult } from '@/features/massiva/api/excludeClientsInOtherEvents'
import {
  parseSkippedContractIds,
  recordExcludedClients,
  type ExcludedClientInput,
} from '@/features/massiva/api/recordExcludedClients'
import {
  buildMassivaAfetadosRequestBody,
  collectMapeableAfetadosClientes,
  pickPrimaryOpenResult,
  resolveProtocolAndAssignment,
  type UsuarioAfetadoEntity,
} from '@/features/massiva/lib/buildMassivaAfetadosRequestBody'
import { buildMassivaOpenRequestBody } from '@/features/massiva/lib/buildMassivaOpenRequestBody'
import { massivaLocalDateTimeToGatewayIso } from '@/features/massiva/lib/validateMassivaOpenDraft'
import { fetchMassivaConnectionsFromLocalDbByRoutes } from '@/features/splitters/api/fetchSplitterConnectionsFromLocalDb'
import { registerOpenedMassivaHistoryInLocalDb } from '@/features/massiva/api/registerOpenedMassivaHistoryInLocalDb'
import { usesMassivaSplittersService } from '@/features/massiva/api/massivaSplittersService'
import { openMassivaEventOnServer } from '@/features/massiva/api/openMassivaEventOnServer'
import { registerMassivaAffectedClientsInLocalDb } from '@/features/massiva/api/registerMassivaAffectedClientsInLocalDb'
import { openInfraSolicitation } from '@/features/massiva/api/openInfraSolicitation'
import {
  buildInfraSolicitationDescription,
  type InfraMaskRoute,
} from '@/features/massiva/lib/buildInfraSolicitationDescription'
import { infraProtocolOption } from '@/features/massiva/model/massivaInfraProtocol'
import { useMassivaOpenDraftStore } from '@/features/massiva/store/massivaOpenDraftStore'
import { parseDateTimeLocalToDate } from '@/features/massiva/lib/formatMassivaListDate'
import { formatBrazilDateTimeShortDisplay } from '@/shared/lib/formatBrazilDisplayDate'
import {
  formatMassivaOpenApiFailure,
  parseMassivaOpenHttpResult,
} from '@/features/massiva/lib/parseMassivaOpenResponse'
import {
  MassivaOpenAggregateError,
  type MassivaOpenMutationSuccessPayload,
  type MassivaOpenSingleResult,
} from '@/features/massiva/model/massivaOpenMutation'
import type { MassivaOpenFinalContext } from '@/features/massiva/model/massivaOpenReadiness'
import {
  collectSplitterCodes,
  collectSplitterLabels,
  releaseMassivaSplitters,
  reserveMassivaSplitters,
} from '@/features/massiva/api/massivaSplitterGuard'
import { bffClient } from '@/shared/api/bffClient'
import { ApiError, NetworkError } from '@/shared/api/apiError'
import { env } from '@/shared/config/env'
import { formatQueryError } from '@/shared/lib/formatQueryError'
import type { SplitterCliente } from '@/features/splitters/model/splitterCliente'

const AUTO_CLOSE_NO_CLIENTS = 'Não foi acionado nenhum cliente na abertura.'

const LOCAL_HISTORY_WARNING =
  'A massiva foi aberta, mas o historico local por splitter nao foi registrado. O painel da rede e os indicadores locais podem ficar inconsistentes ate corrigir essa gravacao.'

function appendFollowUpWarning(
  payload: MassivaOpenMutationSuccessPayload,
  warning: string,
): MassivaOpenMutationSuccessPayload {
  const normalized = warning.trim()
  if (normalized === '') return payload

  const current = payload.followUpWarning?.trim() ?? ''
  if (current === '') {
    return {
      ...payload,
      followUpWarning: normalized,
    }
  }

  if (current.includes(normalized)) return payload

  return {
    ...payload,
    followUpWarning: `${current}\n${normalized}`,
  }
}

function closePathConfigured(): boolean {
  return env.massivaClosePath.trim() !== ''
}

/**
 * Extrai o motivo real de uma falha do POST de afetados. O gateway devolve o motivo no corpo
 * (`{ message, errors }`), mas o ApiError.message traz só "HTTP 400 em /api/v1/afetados".
 * Aqui desembrulhamos o corpo para o operador ver a causa (ex.: indisponibilidade do banco de
 * afetados no gateway) em vez de um código genérico.
 */
function describeAfetadosFailure(error: unknown): string {
  if (error instanceof ApiError) {
    try {
      const parsed = JSON.parse(error.body) as { message?: unknown; errors?: unknown }
      const parts: string[] = []
      const message = typeof parsed.message === 'string' ? parsed.message.trim() : ''
      if (message !== '') parts.push(message)
      if (Array.isArray(parsed.errors)) {
        const errs = parsed.errors.map((e) => String(e).trim()).filter((s) => s !== '')
        if (errs.length > 0) parts.push(errs.join('; '))
      }
      if (parts.length > 0) return `${error.message} — ${parts.join(' — ')}`
    } catch {
      // corpo não era JSON — cai no formato padrão abaixo
    }
  }
  return formatQueryError(error)
}

/**
 * Timeout da gravação antecipada do histórico (ver `registerOpenedHistoryEarly`). Curto de
 * propósito: essa chamada é feita em série dentro do loop de abertura dos APs — sem um limite
 * próprio, um MySQL/BFF travado prende a abertura inteira (ela já é best-effort e nunca lança,
 * mas sem timeout ficaria pendurada até o timeout genérico de 30s do `fetchWithSessionAuth`).
 */
const EARLY_HISTORY_TIMEOUT_MS = 5_000

/**
 * Timeout/queda no POST de abertura é um resultado AMBÍGUO: o Elleven pode ter recebido e criado
 * o protocolo mesmo sem o navegador confirmar (proxy/gateway caiu na volta, ou a conexão caiu
 * antes da resposta chegar). Diferente de um 4xx de validação, onde o Elleven certamente recusou.
 * Essa é justamente a janela que a gravação antecipada NÃO cobre (ela só roda depois de um
 * resultado parseado com sucesso) — avisamos o operador em vez de deixar um "falha no AP" genérico.
 */
function isAmbiguousMassivaOpenFailure(error: unknown): boolean {
  if (error instanceof NetworkError) return true
  if (error instanceof ApiError) return error.status === 408 || error.status >= 500
  return false
}

function normalizeAp(value: string | null | undefined): string {
  return String(value ?? '').trim().toLowerCase()
}

function canonicalAp(value: string | null | undefined): string {
  return normalizeAp(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function apNumericTokens(value: string | null | undefined): Set<string> {
  const tokens = String(value ?? '').match(/\d+/g) ?? []
  return new Set(tokens.filter((token) => token.length >= 3))
}

function apCodesMatch(actual: string, expected: string): boolean {
  const actualNorm = normalizeAp(actual)
  const expectedNorm = normalizeAp(expected)
  if (actualNorm === '' || expectedNorm === '') return false
  const actualCanonical = canonicalAp(actualNorm)
  const expectedCanonical = canonicalAp(expectedNorm)
  if (
    actualCanonical === expectedCanonical ||
    actualCanonical.includes(expectedCanonical) ||
    expectedCanonical.includes(actualCanonical)
  ) {
    return true
  }

  const actualTokens = apNumericTokens(actualNorm)
  const expectedTokens = apNumericTokens(expectedNorm)
  if (actualTokens.size === 0 || expectedTokens.size === 0) return false
  for (const token of actualTokens) {
    if (expectedTokens.has(token)) return true
  }
  return false
}

function clientesForAccessPoint(
  clientes: readonly SplitterCliente[],
  accessPointCode: string,
): SplitterCliente[] {
  return clientes.filter((cliente) => {
    const access = cliente.accessPoint
    if (access == null) return false
    const codeOrTitle = access.code.trim() !== '' ? access.code : access.title
    return apCodesMatch(codeOrTitle, accessPointCode)
  })
}

/**
 * O preview usa uma amostra de 50 conexões (otimização para massivas grandes), mas a
 * abertura precisa registrar TODOS os afetados. Busca a lista completa por rota antes de
 * montar o payload de afetados. Em falha, mantém a amostra (degradação controlada).
 */
async function withFullCollectedClientes(
  context: MassivaOpenFinalContext,
): Promise<MassivaOpenFinalContext> {
  const routes = context.basis.topology.routes.map((route) => ({
    apCode: route.apCode,
    slot: route.slot,
    port: route.port,
    splitterCodes: [...route.effectiveSplitterCodes],
  }))
  if (routes.length === 0) return context

  try {
    const full = await fetchMassivaConnectionsFromLocalDbByRoutes(routes)
    if (full.length <= context.basis.collectedClientes.length) return context
    return { ...context, basis: { ...context.basis, collectedClientes: full } }
  } catch (error) {
    console.warn(
      '[Massiva] Falha ao buscar a lista completa de afetados; registrando com a amostra do preview.',
      error,
    )
    return context
  }
}

function formatLocalDateTimeShort(local: string | null): string {
  if (local == null || local.trim() === '') return ''
  const instant = parseDateTimeLocalToDate(local.slice(0, 16))
  if (instant === null) return ''
  return formatBrazilDateTimeShortDisplay(instant)
}

/**
 * Abre — quando o operador selecionou um tipo — 1 protocolo de infraestrutura agregando todos os APs.
 * Best-effort: qualquer falha vira aviso (`followUpWarning`) e NÃO derruba a massiva já aberta.
 */
async function openInfraProtocolIfSelected(
  context: MassivaOpenFinalContext,
  successes: MassivaOpenSingleResult[],
): Promise<{ infraProtocol: number | null; infraAssignmentId: number | null; warning: string | null }> {
  const draft = useMassivaOpenDraftStore.getState()
  const option = infraProtocolOption(draft.infraProtocolType)
  if (option === null) {
    return { infraProtocol: null, infraAssignmentId: null, warning: null }
  }

  const routes: InfraMaskRoute[] = context.basis.topology.routes.map((route) => ({
    apCode: route.apCode,
    apDisplayTitle: route.apDisplayTitle,
    // Nomenclatura do(s) splitter(s) da rota (ss.title) — vira "Número da CTO".
    splitterLabel: route.effectiveSplitterDisplay
      .map((s) => s.label.trim())
      .filter((label) => label !== '')
      .join(', '),
    slot: route.slot,
    port: route.port,
    affected: collectMapeableAfetadosClientes(
      clientesForAccessPoint(context.basis.collectedClientes, route.apCode),
    ).length,
  }))
  const totalAffected = routes.reduce((sum, route) => sum + route.affected, 0)

  const primary = pickPrimaryOpenResult(successes)
  const primaryIds = primary != null ? resolveProtocolAndAssignment(primary) : null

  const description = buildInfraSolicitationDescription({
    type: option.code,
    massivaProtocol: primaryIds?.protocol ?? null,
    routes,
    totalAffected,
    signalDbm: draft.infraSignalDbm,
    avaria: draft.infraAvaria,
    responsavel: context.operatorName,
    eventStartDisplay: formatLocalDateTimeShort(context.assignmentBeginningDateLocal),
    eventIdentifiedDisplay: formatLocalDateTimeShort(context.eventIdentifiedAtLocal),
  })

  const primaryAp =
    context.plan.requests[0]?.authenticationAccessPointCode?.trim() ||
    context.basis.topology.routes[0]?.apCode?.trim() ||
    null

  const finalDateIso =
    massivaLocalDateTimeToGatewayIso(context.assignmentFinalDateLocal) ??
    context.assignmentFinalDateLocal

  // Backbone exige Site (matriz interna). Sem site, nem chamamos o Elleven — avisamos claro.
  const siteCode = draft.infraSiteCode?.trim() ?? ''
  if (option.code === 'backbone' && siteCode === '') {
    return {
      infraProtocol: null,
      infraAssignmentId: null,
      warning: `Protocolo de infraestrutura (${option.label}) não foi aberto: selecione o Site (obrigatório para Backbone). A massiva foi aberta normalmente.`,
    }
  }

  try {
    const result = await openInfraSolicitation({
      infraType: option.code,
      personId: context.personId,
      authenticationAccessPointCode: primaryAp,
      authenticationSiteCode: option.code === 'backbone' ? siteCode : null,
      assignmentTitle: `Infra - ${option.label}`,
      assignmentDescription: description,
      assignmentFinalDateIso: finalDateIso,
      // Sufixo `:infra` — a infra é um protocolo à parte dos APs, mas estável entre retries.
      idempotencyKey: context.idempotencyKey ? `${context.idempotencyKey}:infra` : undefined,
    })

    if (result.protocol == null) {
      return {
        infraProtocol: null,
        infraAssignmentId: null,
        warning: `Protocolo de infraestrutura (${option.label}) foi solicitado, mas a resposta não trouxe o número do protocolo.`,
      }
    }
    return {
      infraProtocol: result.protocol,
      infraAssignmentId: result.assignmentId,
      warning: null,
    }
  } catch (e) {
    return {
      infraProtocol: null,
      infraAssignmentId: null,
      warning: `Falha ao abrir o protocolo de infraestrutura (${option.label}): ${formatQueryError(e)}. A massiva foi aberta normalmente.`,
    }
  }
}

/**
 * Grava a linha do histórico local logo após o Elleven abrir o protocolo de um AP, antes dos
 * afetados e da infra. Sem isso, qualquer interrupção entre a abertura e a gravação final (aba
 * fechada, timeout do proxy, falha em outro AP) deixa o protocolo só no Elleven.
 *
 * O servidor faz upsert por assignment/protocolo, então a gravação final continua valendo e só
 * completa a mesma linha (infra, afetados, encerramento automático). O estado aqui é sempre
 * "aberta": só a gravação final marca "encerrada", depois que o Elleven confirma o encerramento.
 * Best-effort: nunca lança, para não transformar um protocolo já aberto em falha do AP.
 */
async function registerOpenedHistoryEarly(
  context: MassivaOpenFinalContext,
  opened: MassivaOpenSingleResult,
): Promise<void> {
  try {
    await registerOpenedMassivaHistoryInLocalDb(
      context,
      { results: [opened] },
      {
        complete: false,
        keepalive: true,
        signal: AbortSignal.timeout(EARLY_HISTORY_TIMEOUT_MS),
      },
    )
  } catch (error) {
    console.warn(
      `[Massiva] Falha na gravação antecipada do histórico (AP ${opened.accessPointCode}); será tentada de novo ao final.`,
      error,
    )
  }
}

/** Abre UM ponto de acesso e deixa a linha do histórico criada (a segunda parte é de melhor esforço). */
async function openAccessPoint(
  context: MassivaOpenFinalContext,
  req: MassivaOpenFinalContext['plan']['requests'][number],
  path: string,
  signal?: AbortSignal,
): Promise<MassivaOpenSingleResult> {
  const accessPointCode = req.authenticationAccessPointCode
  const body = buildMassivaOpenRequestBody(context, req)
  // Chave por AP: cada ponto de acesso é um protocolo distinto (não deduplicar entre si),
  // mas estável entre retries da mesma tentativa (o gateway deduplica a repetição).
  const idempotencyKey = context.idempotencyKey ? `${context.idempotencyKey}:${accessPointCode}` : undefined

  const data: unknown = await bffClient.request({
    path,
    method: 'POST',
    body,
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    signal,
  })
  const parsed = parseMassivaOpenHttpResult(data, accessPointCode)
  await registerOpenedHistoryEarly(context, parsed)
  return parsed
}

/**
 * Registra os clientes que ficaram de fora deste AP por já estarem em outro evento: os que o próprio front
 * deixou de fora (conhecem o evento que os segurou) e os que o gateway recusou na hora de gravar (sem o evento).
 * Melhor esforço: nunca lança.
 */
async function recordExcludedForAp(
  context: MassivaOpenFinalContext,
  exclusion: ClientExclusionResult,
  accessPointCode: string,
  ids: { protocol: number; assignmentId: number },
  gatewaySkipped: readonly number[],
  sentEntities: readonly UsuarioAfetadoEntity[] = [],
): Promise<void> {
  const clients: ExcludedClientInput[] = []
  const seen = new Set<number>()
  for (const c of clientesForAccessPoint(exclusion.excludedClientes, accessPointCode)) {
    const contractId = c.contract?.id
    if (contractId == null || seen.has(contractId)) continue
    seen.add(contractId)
    const blocker = exclusion.blockedBy.get(contractId)
    clients.push({ contractId, pppoe: c.user.trim(), corporate: c.isCorporate === true, blockedByProtocol: blocker?.protocol ?? null, blockedByType: blocker?.type ?? null })
  }
  for (const contractId of gatewaySkipped) {
    if (seen.has(contractId)) continue
    seen.add(contractId)
    const sent = sentEntities.find((e) => e.contractId === contractId)
    clients.push({ contractId, pppoe: sent?.pppoe ?? '', corporate: false })
  }
  if (clients.length === 0) return
  await recordExcludedClients({
    protocol: ids.protocol,
    assignmentId: ids.assignmentId,
    reason: context.assignmentDescription,
    finishDate: context.assignmentFinalDateLocal,
    clients,
  })
}

/**
 * Com o splitters-service ligado, a abertura inteira é uma chamada só e tudo abaixo roda lá. Desligado:
 * um POST por entrada em `context.plan.requests` — paridade sequência em `_openMassiva`.
 * Em seguida: POST de afetados (seleção da rota) ou encerramento automático se não houver clientes mapeáveis.
 */
export async function openMassivaFromContext(
  inputContext: MassivaOpenFinalContext,
  signal?: AbortSignal,
): Promise<MassivaOpenMutationSuccessPayload> {
  if (usesMassivaSplittersService()) return openMassivaEventOnServer(inputContext, signal)

  // Trava por splitter (MBA-1979): bloqueia se já há massiva aberta no mesmo splitter ou outra abertura em
  // andamento. A reserva vale só durante a abertura e é liberada no fim (expira sozinha se algo falhar).
  const guardToken = await reserveMassivaSplitters(
    collectSplitterCodes(inputContext.basis.topology.routes),
    {
      signal,
      override: inputContext.splitterOverride,
      labels: collectSplitterLabels(inputContext.basis.topology.routes),
    },
  )
  try {
    return await openMassivaGuarded(inputContext, signal)
  } finally {
    await releaseMassivaSplitters(guardToken)
  }
}

async function openMassivaGuarded(
  inputContext: MassivaOpenFinalContext,
  signal?: AbortSignal,
): Promise<MassivaOpenMutationSuccessPayload> {
  const fullContext = await withFullCollectedClientes(inputContext)
  // Cliente que já está em outro evento aberto não entra de novo (não duplica): fica de fora deste.
  const exclusion = await excludeClientsInOtherEvents(fullContext, signal)
  const context = exclusion.context
  const path = context.massivaOpenPath.trim()
  if (path === '') {
    throw new Error('Path de abertura vazio no contexto.')
  }

  const afetadosPath = context.massivaAfetadosPath.trim()
  if (afetadosPath === '') {
    throw new Error('Path de afetados vazio no contexto.')
  }

  const successes: MassivaOpenSingleResult[] = []
  const failures: Array<{ accessPointCode: string; message: string }> = []

  for (const req of context.plan.requests) {
    try {
      successes.push(await openAccessPoint(context, req, path, signal))
    } catch (e) {
      console.error(`[Massiva] Falha no AP: ${req.authenticationAccessPointCode}`, e)
      const message = isAmbiguousMassivaOpenFailure(e)
        ? `${formatMassivaOpenApiFailure(e)} — resposta não confirmada: o Elleven pode ter criado o protocolo mesmo assim. Verifique manualmente no Elleven antes de tentar reabrir este AP.`
        : formatMassivaOpenApiFailure(e)
      failures.push({
        accessPointCode: req.authenticationAccessPointCode,
        message,
      })
    }
  }

  if (failures.length > 0) {
    throw new MassivaOpenAggregateError(successes, failures)
  }

  const base: MassivaOpenMutationSuccessPayload = { results: successes }
  const primary = pickPrimaryOpenResult(successes)
  const ids = primary != null ? resolveProtocolAndAssignment(primary) : null
  const mapeableCount = collectMapeableAfetadosClientes(context.basis.collectedClientes).length

  if (mapeableCount === 0 && context.skipAutoCloseWithoutClients === true) {
    // Assunto de sistema: não há clientes por natureza. O protocolo fica ABERTO (sem POST de
    // afetados e sem encerramento automático); o operador encerra pelo fluxo normal.
    let payload: MassivaOpenMutationSuccessPayload = base
    try {
      // `complete: true`: não há afetados a gravar, então a linha já nasce completa (a reconciliação
      // de history_complete=0 não deve tentar "completar" uma massiva de sistema).
      await registerOpenedMassivaHistoryInLocalDb(context, payload, { complete: true })
    } catch (localError) {
      console.warn('[Massiva] Falha ao registrar histórico local após abertura de sistema.', localError)
      payload = appendFollowUpWarning(payload, LOCAL_HISTORY_WARNING)
    }
    return payload
  }

  if (mapeableCount === 0 && exclusion.excludedCount > 0) {
    // Todos os clientes da seleção já estão em outro evento aberto: este evento abre, mas sem
    // afetados próprios — e NÃO é encerrado automaticamente (a queda é real, só o aviso ao cliente
    // já está coberto pelo outro evento).
    for (const opened of successes) {
      const opIds = resolveProtocolAndAssignment(opened)
      if (opIds != null) await recordExcludedForAp(context, exclusion, opened.accessPointCode, opIds, [])
    }
    let payload: MassivaOpenMutationSuccessPayload = {
      ...base,
      excludedClientsCount: exclusion.excludedCount,
      excludedClientsEventProtocols: exclusion.eventProtocols,
      followUpWarning: `Todos os ${exclusion.excludedCount} clientes da seleção já fazem parte de outro evento aberto (protocolo ${exclusion.eventProtocols.join(', ')}). Esta massiva foi aberta sem clientes próprios.`,
    }
    try {
      // `complete: true`: sem afetados próprios a gravar, a linha já nasce completa.
      await registerOpenedMassivaHistoryInLocalDb(context, payload, { complete: true })
    } catch (localError) {
      console.warn('[Massiva] Falha ao registrar histórico local após abertura.', localError)
      payload = appendFollowUpWarning(payload, LOCAL_HISTORY_WARNING)
    }
    return payload
  }

  if (mapeableCount === 0) {
    if (ids != null && closePathConfigured()) {
      try {
        await closeMassivaTicket({
          assignmentId: ids.assignmentId,
          protocol: ids.protocol,
          closeDescription: AUTO_CLOSE_NO_CLIENTS,
        })
        let payload: MassivaOpenMutationSuccessPayload = { ...base, autoClosedWithoutClients: true }
        try {
          await registerOpenedMassivaHistoryInLocalDb(context, payload, { complete: true })
        } catch (localError) {
          console.warn('[Massiva] Falha ao registrar histórico local após autoencerramento.', localError)
          payload = appendFollowUpWarning(payload, LOCAL_HISTORY_WARNING)
        }
        return payload
      } catch (e) {
        throw new Error(
          `Massiva aberta, mas o encerramento automático (sem clientes na seleção) falhou: ${formatQueryError(e)}`,
        )
      }
    }

    const followUpWarning =
      ids == null
        ? 'Nenhum cliente com PPPoE e contrato na seleção; a resposta da abertura não trouxe protocolo/assignment para encerrar automaticamente.'
        : closePathConfigured()
          ? ''
          : 'Nenhum cliente com PPPoE e contrato na seleção. Defina VITE_MASSIVA_CLOSE_PATH para permitir encerramento automático do protocolo.'

    let payload = followUpWarning !== ''
      ? { ...base, followUpWarning }
      : base

    try {
      await registerOpenedMassivaHistoryInLocalDb(context, payload, { complete: true })
    } catch (localError) {
      console.warn('[Massiva] Falha ao registrar histórico local após abertura.', localError)
      payload = appendFollowUpWarning(payload, LOCAL_HISTORY_WARNING)
    }

    return payload
  }

  let afetadosPostedCount = 0
  const afetadosWarnings: string[] = []
  // A cópia local (massiva_affected_clients) é gravada por AP, mas só DEPOIS do
  // registerOpenedMassivaHistoryInLocalDb — a gravação é keyed pela linha de massiva_history,
  // que só existe após aquele registro. Coletamos aqui e persistimos no fim.
  const localAffectedCopies: Array<{
    protocol: number
    assignmentId: number
    entities: readonly UsuarioAfetadoEntity[]
  }> = []

  for (const opened of successes) {
    const ids = resolveProtocolAndAssignment(opened)
    if (ids == null) {
      afetadosWarnings.push(
        `AP ${opened.accessPointCode}: resposta da abertura não trouxe protocolo/assignmentId — afetados não registrados.`,
      )
      continue
    }

    const scopedClientes = clientesForAccessPoint(
      context.basis.collectedClientes,
      opened.accessPointCode,
    )
    const afetadosBody = buildMassivaAfetadosRequestBody(
      context,
      ids.protocol,
      ids.assignmentId,
      scopedClientes,
    )

    let gatewaySkipped: number[] = []
    try {
      const afetadosResponse = await bffClient.request<unknown>({
        path: afetadosPath,
        method: 'POST',
        body: afetadosBody,
        signal,
      })
      gatewaySkipped = parseSkippedContractIds(afetadosResponse)
      afetadosPostedCount += afetadosBody.usuarioAfetadoEntities.length - gatewaySkipped.length
    } catch (afetadosError) {
      const msg = describeAfetadosFailure(afetadosError)
      console.warn(`[Massiva] Falha ao registrar afetados para AP ${opened.accessPointCode}.`, afetadosError)
      afetadosWarnings.push(`AP ${opened.accessPointCode}: falha ao registrar afetados — ${msg}.`)
    }

    // Quem ficou de fora (já em outro evento): vira histórico deste evento e fila de reinclusão.
    await recordExcludedForAp(context, exclusion, opened.accessPointCode, ids, gatewaySkipped, afetadosBody.usuarioAfetadoEntities)

    // Cópia local (nosso MySQL) da mesma lista de afetados, independente do gateway —
    // viabiliza a verificação "ainda sem sinal?" pós-encerramento sem depender do DELETE
    // de limpeza do gateway. Só coletamos aqui; a gravação acontece após o histórico existir.
    localAffectedCopies.push({
      protocol: ids.protocol,
      assignmentId: ids.assignmentId,
      entities: afetadosBody.usuarioAfetadoEntities,
    })
  }

  let payload: MassivaOpenMutationSuccessPayload = {
    ...base,
    afetadosPostedCount,
    ...(exclusion.excludedCount > 0
      ? {
          excludedClientsCount: exclusion.excludedCount,
          excludedClientsEventProtocols: exclusion.eventProtocols,
        }
      : {}),
  }

  if (afetadosWarnings.length > 0) {
    payload = appendFollowUpWarning(
      payload,
      `Afetados não registrados em alguns pontos de acesso:\n${afetadosWarnings.join('\n')}`,
    )
  }

  // Protocolo de infraestrutura (opcional): 1 por evento, best-effort com aviso.
  const infra = await openInfraProtocolIfSelected(context, successes)
  if (infra.infraProtocol != null) {
    payload = {
      ...payload,
      infraProtocol: infra.infraProtocol,
      infraAssignmentId: infra.infraAssignmentId,
    }
  }
  if (infra.warning != null) {
    payload = appendFollowUpWarning(payload, infra.warning)
  }

  try {
    await registerOpenedMassivaHistoryInLocalDb(context, payload, { complete: true })
  } catch (localError) {
    console.warn('[Massiva] Falha ao registrar histórico local após abertura.', localError)
    payload = appendFollowUpWarning(payload, LOCAL_HISTORY_WARNING)
  }

  // Só agora, com a linha de massiva_history criada, gravamos a cópia local dos afetados
  // (a gravação é keyed por essa linha). Best-effort: falha aqui não derruba a abertura.
  for (const copy of localAffectedCopies) {
    try {
      await registerMassivaAffectedClientsInLocalDb(copy)
    } catch (localAffectedError) {
      console.warn(
        `[Massiva] Falha ao gravar cópia local dos afetados (protocolo ${copy.protocol}).`,
        localAffectedError,
      )
    }
  }

  return payload
}
