import {
  MassivaServiceError,
  requestMassivaSplittersService,
} from '@/features/massiva/api/massivaSplittersService'
import { MassivaSplitterConflictError } from '@/features/massiva/api/massivaSplitterGuard'
import { buildMassivaOpenRequestBody } from '@/features/massiva/lib/buildMassivaOpenRequestBody'
import { infraProtocolOption } from '@/features/massiva/model/massivaInfraProtocol'
import {
  MassivaOpenAggregateError,
  type MassivaOpenMutationSuccessPayload,
  type MassivaOpenSingleResult,
} from '@/features/massiva/model/massivaOpenMutation'
import type { MassivaOpenFinalContext } from '@/features/massiva/model/massivaOpenReadiness'
import { useMassivaOpenDraftStore } from '@/features/massiva/store/massivaOpenDraftStore'
import { ApiError, NetworkError } from '@/shared/api/apiError'

type EventResult = Omit<MassivaOpenMutationSuccessPayload, 'results'> & {
  results: Array<Omit<MassivaOpenSingleResult, 'createdProtocols'>>
  failures: Array<{ accessPointCode: string; message: string }>
}

type EventStatus = {
  status: 'EM_ANDAMENTO' | 'CONCLUIDA' | 'FALHOU' | 'DESCONHECIDA'
  result?: EventResult
  error?: { code: string; message: string; details?: { data?: { canOverride?: boolean } } }
}

const PATH = '/abrir-evento'
const POLL_INTERVAL_MS = 3_000
const POLL_TIMEOUT_MS = 10_000
/** Um evento com muitos pontos de acesso pode levar minutos: cada um é um protocolo no Elleven. */
const POLL_LIMIT_MS = 8 * 60_000

const NOT_CONFIRMED =
  'Tempo limite: não foi possível confirmar se a massiva foi aberta. Confira em Massivas recentes ou no Elleven antes de tentar de novo.'

/** Só a seleção e o formulário: clientes, trava, afetados, infra e histórico são resolvidos no serviço. */
function buildEventBody(context: MassivaOpenFinalContext) {
  const draft = useMassivaOpenDraftStore.getState()
  const infra = infraProtocolOption(draft.infraProtocolType)
  return {
    accessPoints: context.plan.requests.map((request) => ({
      code: request.authenticationAccessPointCode,
      title: request.assignmentTitle,
      voalle: buildMassivaOpenRequestBody(context, request),
    })),
    routes: context.basis.topology.routes.map((route) => ({
      apCode: route.apCode,
      apDisplayTitle: route.apDisplayTitle,
      slot: route.slot,
      port: route.port,
      splitterCodes: route.effectiveSplitterCodes,
      splitters: route.effectiveSplitterDisplay.map(({ code, label }) => ({ code, label })),
    })),
    operatorEmail: context.operatorEmail,
    operatorName: context.operatorName,
    description: context.assignmentDescription,
    finalDate: context.assignmentFinalDateLocal,
    eventStart: context.assignmentBeginningDateLocal,
    eventIdentifiedAt: context.eventIdentifiedAtLocal,
    identifiedBy: context.eventIdentifiedBy,
    refreshAffectedCount: context.descriptionAutoSyncEnabled,
    keepOpenWithoutClients: context.skipAutoCloseWithoutClients === true,
    includeConflictingClients: context.includeConflictingClients === true,
    overrideJustification: context.splitterOverride?.justification ?? null,
    infra:
      infra === null
        ? null
        : {
            type: infra.code,
            label: infra.label,
            siteCode: draft.infraSiteCode ?? null,
            signalDbm: draft.infraSignalDbm,
            avaria: draft.infraAvaria,
          },
  }
}

function explainRefusal(error: unknown): unknown {
  if (!(error instanceof MassivaServiceError)) return error
  if (error.code !== 'splitter_conflict' && error.code !== 'splitter_locked') return error
  return new MassivaSplitterConflictError(error.message, error.code, error.canOverride)
}

/** A resposta se perdeu no caminho (tempo, rede, proxy), mas o serviço pode ter seguido com a abertura. */
function lostResponse(error: unknown): boolean {
  if (error instanceof MassivaServiceError) return error.code === 'ABERTURA_EM_ANDAMENTO'
  if (error instanceof ApiError) return error.status === 408 || error.status >= 500
  return error instanceof NetworkError
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Pergunta o resultado pela chave. Nunca reenvia a abertura: isso poderia criar outro protocolo. */
async function waitForResult(key: string): Promise<EventResult> {
  const deadline = Date.now() + POLL_LIMIT_MS
  let unknownAnswers = 0
  while (Date.now() < deadline && unknownAnswers < 3) {
    await wait(POLL_INTERVAL_MS)
    let current: EventStatus | undefined
    try {
      const response = await requestMassivaSplittersService<{ data?: EventStatus }>({
        path: `${PATH}/${encodeURIComponent(key)}`,
        method: 'GET',
        timeoutMs: POLL_TIMEOUT_MS,
      })
      current = response?.data
    } catch (error) {
      if (!lostResponse(error)) throw error
      continue
    }
    if (current?.status === 'CONCLUIDA' && current.result) return current.result
    if (current?.status === 'FALHOU' && current.error) {
      const { code, message, details } = current.error
      throw new MassivaServiceError(code, message, details?.data?.canOverride === true)
    }
    unknownAnswers = current?.status === 'EM_ANDAMENTO' ? 0 : unknownAnswers + 1
  }
  throw new Error(NOT_CONFIRMED)
}

async function requestOpening(context: MassivaOpenFinalContext, signal?: AbortSignal): Promise<EventResult> {
  const idempotencyKey = context.idempotencyKey
  try {
    const response = await requestMassivaSplittersService<{ data?: EventResult }>({
      path: PATH,
      method: 'POST',
      body: buildEventBody(context),
      idempotencyKey,
      signal,
    })
    if (!response?.data?.results) throw new Error(NOT_CONFIRMED)
    return response.data
  } catch (error) {
    if (!lostResponse(error)) throw error
    if (!idempotencyKey) throw new Error(NOT_CONFIRMED)
    return waitForResult(idempotencyKey)
  }
}

/** Abre o evento inteiro (todos os pontos de acesso) numa única chamada ao splitters-service. */
export async function openMassivaEventOnServer(
  context: MassivaOpenFinalContext,
  signal?: AbortSignal,
): Promise<MassivaOpenMutationSuccessPayload> {
  let data: EventResult
  try {
    data = await requestOpening(context, signal)
  } catch (error) {
    throw explainRefusal(error)
  }
  const { failures, results, ...rest } = data
  const opened = results.map((result) => ({ ...result, createdProtocols: [] }))
  if (failures.length > 0) {
    throw new MassivaOpenAggregateError(opened, failures, rest.followUpWarning)
  }
  return { ...rest, results: opened }
}
