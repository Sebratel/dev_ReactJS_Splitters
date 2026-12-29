import { env } from '@/shared/config/env'
import { fetchWithSessionAuth } from '@/shared/api/fetchWithSessionAuth'
import {
  requestMassivaSplittersService,
  usesMassivaSplittersService,
} from '@/features/massiva/api/massivaSplittersService'

type FinalizeMassivaInput = {
  mode: 'encerrar' | 'cancelar'
  protocol: number
  assignmentId: number
  description: string
  tipoIncidente?: string | null
  impacto?: string | null
  area?: string | null
  tecnologia?: string | null
  classificacao?: string | null
  cnl?: string | null
}

/**
 * Cancelar a massiva também cancela o protocolo de infra aberto junto (quando existe). `keptOpen`: a infra ficou
 * aberta de propósito, porque ainda atende as massivas em `openMassivas`.
 */
export type InfraCancelResult = {
  protocol: number | null
  ok: boolean
  reason?: string
  /** Falha em que não deu para saber se outras massivas ainda dependem da infra. */
  unverified?: boolean
  keptOpen?: boolean
  openMassivas?: number[]
}

/** Cancelar a INFRA também cancela as massivas abertas ligadas a ela (cancelamento reverso). */
export type LinkedMassivaCancelResult = { cancelled: Array<number | null>; failed: Array<{ protocol: number | null; reason?: string }> }

type FinalizeResponse = {
  success?: boolean
  code?: string
  message?: string
  data?: { localHistoryWarning?: string; infraCancel?: InfraCancelResult; linkedMassivaCancel?: LinkedMassivaCancelResult }
}

export type FinalizeMassivaOnServerResult =
  /** O backend encerrou/cancelou de ponta a ponta (Elleven, afetados e histórico local). */
  | {
      handled: true
      localHistoryWarning?: string
      infraCancel?: InfraCancelResult
      linkedMassivaCancel?: LinkedMassivaCancelResult
    }
  /** O backend não tem o gateway configurado: use o fluxo antigo, feito pelo navegador. */
  | { handled: false }

/**
 * Com o splitters-service ligado, é ele quem finaliza (Elleven e MariaDB, ou nenhum dos dois).
 * Sem ele: encerra ou cancela a massiva pelo backend (POST /api/massiva/finalize). O backend faz os 3 passos
 * (Elleven, limpeza dos afetados, histórico local) numa só requisição, então fechar a aba no meio não
 * deixa mais o Elleven encerrado com o histórico local "aberta".
 *
 * Só devolve `handled: false` quando o backend avisa que não tem o gateway configurado (nada foi feito).
 * Qualquer outra falha lança: refazer pelo fluxo antigo poderia finalizar duas vezes no Elleven.
 */
export async function finalizeMassivaOnServer(
  input: FinalizeMassivaInput,
): Promise<FinalizeMassivaOnServerResult> {
  if (usesMassivaSplittersService()) {
    return handledResult(
      await requestMassivaSplittersService<FinalizeResponse>({ path: '/finalizar', method: 'POST', body: input }),
    )
  }

  const response = await fetchWithSessionAuth(`${env.localBffUrl}/api/massiva/finalize`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json;charset=UTF-8',
    },
    body: JSON.stringify(input),
  })

  const parsed = (await response.json().catch(() => null)) as FinalizeResponse | null

  if (response.status === 503 && parsed?.code === 'gateway_not_configured') {
    return { handled: false }
  }
  if (!response.ok || !parsed?.success) {
    throw new Error(parsed?.message ?? `Erro ao finalizar a massiva: ${response.status}`)
  }
  return handledResult(parsed)
}

function handledResult(parsed: FinalizeResponse): FinalizeMassivaOnServerResult {
  return {
    handled: true,
    localHistoryWarning: parsed.data?.localHistoryWarning,
    ...(parsed.data?.infraCancel ? { infraCancel: parsed.data.infraCancel } : {}),
    ...(parsed.data?.linkedMassivaCancel ? { linkedMassivaCancel: parsed.data.linkedMassivaCancel } : {}),
  }
}
