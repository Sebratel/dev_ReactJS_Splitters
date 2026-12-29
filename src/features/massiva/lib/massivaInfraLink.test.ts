import { describe, expect, it } from 'vitest'
import { resolveMassivaInfraLink } from '@/features/massiva/lib/massivaInfraLink'

const row = (
  protocol: number,
  status: 'aberta' | 'encerrada' | 'cancelada',
  infraAssignmentId: number | null = 555,
) => ({ protocol, status, infraProtocol: infraAssignmentId === null ? null : 1900, infraAssignmentId })

describe('resolveMassivaInfraLink', () => {
  it('lista as outras massivas abertas da mesma infra, sem repetir nem incluir a própria', () => {
    const rows = [row(3, 'aberta'), row(1, 'aberta'), row(2, 'aberta'), row(2, 'aberta')]
    expect(resolveMassivaInfraLink(rows, 1)).toEqual({
      infraProtocol: 1900,
      infraAssignmentId: 555,
      otherOpenProtocols: [2, 3],
    })
  })

  it('ignora massivas já finalizadas e as de outra infra', () => {
    const rows = [row(1, 'aberta'), row(2, 'encerrada'), row(3, 'cancelada'), row(4, 'aberta', 777)]
    expect(resolveMassivaInfraLink(rows, 1)?.otherOpenProtocols).toEqual([])
  })

  it('infra com protocolo mas sem assignment: mantém o vínculo com id nulo', () => {
    const rows = [{ protocol: 1, status: 'aberta' as const, infraProtocol: 1900, infraAssignmentId: null }]
    expect(resolveMassivaInfraLink(rows, 1)).toEqual({ infraProtocol: 1900, infraAssignmentId: null, otherOpenProtocols: [] })
  })

  it('massiva sem infra ou fora do histórico devolve null (e não casa null com null)', () => {
    const rows = [row(1, 'aberta', null), row(2, 'aberta', null)]
    expect(resolveMassivaInfraLink(rows, 1)).toBeNull()
    expect(resolveMassivaInfraLink(rows, 99)).toBeNull()
  })
})
