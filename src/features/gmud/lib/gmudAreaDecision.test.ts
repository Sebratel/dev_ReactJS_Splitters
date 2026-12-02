import { describe, expect, it } from 'vitest'
import type { GmudAreaApproval } from '@/features/gmud/api/gmudAreaApprovals'
import { aceitaDecisaoDeArea, minhasAreasPendentes } from '@/features/gmud/lib/gmudAreaDecision'

const area = (o: Partial<GmudAreaApproval>): GmudAreaApproval => ({
  id: 1, areaId: 1, areaLabel: 'A', status: 'pendente', decidedByEmail: null, decidedByName: null,
  decidedAt: null, motivo: null, pessoas: [], podeDecidir: false, ...o,
})
const aberta = { closed: false, statusAreas: 'pendente', statusComite: 'pendente' }

describe('minhasAreasPendentes', () => {
  it('só as pendentes pelas quais a pessoa responde', () => {
    const areas = [
      area({ id: 1, areaLabel: 'Minha', podeDecidir: true }),
      area({ id: 2, areaLabel: 'Outra' }),
      area({ id: 3, areaLabel: 'Já decidida', status: 'aprovada', podeDecidir: true }),
    ]
    expect(minhasAreasPendentes(areas, aberta).map((a) => a.areaLabel)).toEqual(['Minha'])
  })
  it('GMUD negada ou encerrada não pede mais decisão', () => {
    const areas = [area({ podeDecidir: true })]
    expect(minhasAreasPendentes(areas, { ...aberta, closed: true })).toEqual([])
    expect(minhasAreasPendentes(areas, { ...aberta, statusAreas: 'negada' })).toEqual([])
    expect(minhasAreasPendentes(areas, { ...aberta, statusComite: 'negada' })).toEqual([])
  })
  it('Comitê aprovado não fecha a decisão das áreas', () => {
    expect(aceitaDecisaoDeArea({ ...aberta, statusComite: 'aprovada' })).toBe(true)
  })
})
