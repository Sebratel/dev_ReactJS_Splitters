import { env } from '@/shared/config/env'
import { fetchWithSessionAuth } from '@/shared/api/fetchWithSessionAuth'
import type {
  GmudFormState,
  GmudSistemasInternosData,
  GmudSistemasExternosData,
  GmudRedeExternaImpactoData,
} from '@/features/gmud/model/gmudForm'

/** POP/Site é só da Rede Externa: ao trocar de categoria o formulário o mantém, mas ele não deve ser gravado. */
export function corpoGmud<T extends { categoria: string; popSite: string }>(form: T): T {
  return form.categoria === 'rede_externa' || form.popSite === '' ? form : { ...form, popSite: '' }
}

export type CreateGmudResult = { id: number | null; voalleProtocol: number | null; camposAlterados?: string[] }

/**
 * Registra a GMUD no nosso banco (campos do formulário). O protocolo já foi aberto no Elleven
 * antes desta chamada; `assignmentId` (quando informado) é guardado para permitir o encerramento
 * automático do protocolo quando a GMUD for concluída/negada.
 */
export async function createGmud(
  form: GmudFormState & {
    voalleProtocol: string
    assignmentId?: number | null
    /** Edição de GMUD existente (antes da decisão do Comitê): não abre nem reaprova nada. */
    edicao?: boolean
    categoriaData?: GmudSistemasInternosData | GmudSistemasExternosData | GmudRedeExternaImpactoData | null
  },
): Promise<CreateGmudResult> {
  const response = await fetchWithSessionAuth(`${env.localBffUrl}/api/gmud/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpoGmud(form)),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.success) {
    const message =
      (result && typeof result.message === 'string' && result.message) ||
      'Falha ao registrar a GMUD.'
    const error = new Error(message) as Error & { statusCode?: number }
    error.statusCode = response.status
    throw error
  }
  return result.data as CreateGmudResult
}
