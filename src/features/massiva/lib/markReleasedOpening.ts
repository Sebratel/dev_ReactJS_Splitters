import type { MassivaOpenFinalContext } from '@/features/massiva/model/massivaOpenReadiness'

/** Mesmo mínimo exigido pelo servidor para liberar um conflito de splitter. */
export const MIN_RELEASE_REASON = 10

/** Marca no título: aparece no Elleven e nos cartões do Hub. */
export const RELEASED_TITLE_MARK = '[LIBERADA]'

export function isReleaseReasonValid(reason: string): boolean {
  return reason.trim().length >= MIN_RELEASE_REASON
}

/**
 * Abertura com splitter que já tem massiva (MBA-1979): leva o pedido de liberação ao servidor e deixa a massiva
 * marcada, com o relato do operador no começo da descrição enviada ao Elleven.
 */
export function markReleasedOpening(
  context: MassivaOpenFinalContext,
  release: { reason: string; protocols: readonly number[] },
): MassivaOpenFinalContext {
  const reason = release.reason.trim()
  const operator = context.operatorName.trim() || context.operatorEmail.trim()
  const occupied =
    release.protocols.length > 0 ? ` (massiva ${release.protocols.join(', ')} já aberta no splitter)` : ''
  const header = [
    `⚠️ ABERTA COM LIBERAÇÃO${occupied}`,
    `Relato${operator !== '' ? ` de ${operator}` : ''}: ${reason}`,
  ].join('\n')

  return {
    ...context,
    splitterOverride: { justification: reason },
    assignmentDescription: `${header}\n\n${context.assignmentDescription}`,
    plan: {
      ...context.plan,
      requests: context.plan.requests.map((request) => ({
        ...request,
        assignmentTitle: `${request.assignmentTitle} ${RELEASED_TITLE_MARK}`,
      })),
    },
  }
}
