import { env } from '@/shared/config/env'
import { fetchWithSessionAuth } from '@/shared/api/fetchWithSessionAuth'

export type AreaApprovalStatus = 'pendente' | 'aprovada' | 'negada'
export type GmudAreasStatus = 'nao_aplicavel' | AreaApprovalStatus

/** Situação de uma área no detalhe da GMUD. */
export type GmudAreaApproval = {
  id: number
  areaId: number
  areaLabel: string
  status: AreaApprovalStatus
  decidedByEmail: string | null
  decidedByName: string | null
  decidedAt: string | null
  motivo: string | null
  pessoas: Array<{ email: string; nome: string }>
  /** Quem está vendo responde por esta área e ela ainda está pendente: mostra Aprovar/Reprovar. */
  podeDecidir?: boolean
}

export type AreaApprovalOutcome = {
  decision: 'aprovada' | 'negada'
  area: string
  areasStatus: GmudAreasStatus
  /** Reprovou: o protocolo foi cancelado no Elleven? Null na aprovação. */
  canceladoNoElleven: boolean | null
}

/** Pedido de área esperando a decisão de quem está logado (sino da plataforma). */
export type MyPendingAreaApproval = {
  protocol: number
  areaId: number
  areaLabel: string
  titulo: string
}

async function parse<T>(response: Response, fallback: string): Promise<T> {
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.success) {
    const message = (result && typeof result.message === 'string' && result.message) || fallback
    const error = new Error(message) as Error & { statusCode?: number }
    error.statusCode = response.status
    throw error
  }
  return result.data as T
}

const JSON_HEADERS = { 'Content-Type': 'application/json' }

/** Quem responde pela área aprova ou reprova dentro da GMUD (reprovar exige motivo). */
export async function decideAreaApproval(
  protocol: number,
  areaId: number,
  input: { decision: 'aprovada' | 'negada'; motivo?: string },
): Promise<AreaApprovalOutcome> {
  const response = await fetchWithSessionAuth(
    `${env.localBffUrl}/api/gmud/${protocol}/area-approvals/${areaId}/decide`,
    { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(input) },
  )
  return parse<AreaApprovalOutcome>(response, 'Não foi possível registrar a decisão da área.')
}

export async function fetchMyPendingAreaApprovals(): Promise<MyPendingAreaApproval[]> {
  const response = await fetchWithSessionAuth(`${env.localBffUrl}/api/gmud/area-approvals/mine`)
  const data = await parse<{ items: MyPendingAreaApproval[] }>(response, 'Falha ao carregar suas aprovações pendentes.')
  return data.items
}

export type ApprovalAreasCheck = {
  areas: Array<{ label: string; pessoas: number }>
  semResponsavel: string[]
}

/** Antes de abrir o protocolo: confere se toda área da GMUD tem quem aprove. */
export async function checkApprovalAreas(input: {
  tipo: string
  categoria: string
  categoriaData: unknown
  recursosAdministrativos: Record<string, string>
}): Promise<ApprovalAreasCheck> {
  const response = await fetchWithSessionAuth(`${env.localBffUrl}/api/gmud/approval-areas/check`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(input),
  })
  return parse<ApprovalAreasCheck>(response, 'Falha ao conferir os responsáveis pelas áreas.')
}

/** O Comitê aprova em nome de uma área que não respondeu. */
export async function overrideAreaApproval(protocol: number, areaId: number): Promise<void> {
  const response = await fetchWithSessionAuth(
    `${env.localBffUrl}/api/gmud/${protocol}/area-approvals/${areaId}/override`,
    { method: 'POST' },
  )
  await parse<unknown>(response, 'Falha ao aprovar em nome da área.')
}
