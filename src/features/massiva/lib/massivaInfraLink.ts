type InfraLinkRow = {
  protocol: number | null
  status: 'aberta' | 'encerrada' | 'cancelada'
  infraProtocol: number | null
  infraAssignmentId: number | null
}

export type MassivaInfraLink = {
  infraProtocol: number | null
  infraAssignmentId: number | null
  /** Outras massivas ABERTAS ligadas à mesma infra: enquanto houver alguma, a infra não é cancelada. */
  otherOpenProtocols: number[]
}

/**
 * Infra aberta junto com a massiva, segundo o histórico local (a listagem do gateway não traz esse vínculo).
 * Null quando a massiva não tem infra. É só uma prévia para a tela: quem decide é o backend.
 */
export function resolveMassivaInfraLink(
  rows: readonly InfraLinkRow[],
  protocol: number,
): MassivaInfraLink | null {
  const own = rows.find(
    (r) => r.protocol === protocol && (r.infraAssignmentId != null || r.infraProtocol != null),
  )
  if (!own) return null
  const infraAssignmentId = own.infraAssignmentId
  const others = new Set<number>()
  if (infraAssignmentId != null) {
    for (const r of rows) {
      if (r.status !== 'aberta' || r.infraAssignmentId !== infraAssignmentId) continue
      if (r.protocol != null && r.protocol !== protocol) others.add(r.protocol)
    }
  }
  return {
    infraProtocol: own.infraProtocol,
    infraAssignmentId,
    otherOpenProtocols: [...others].sort((a, b) => a - b),
  }
}
