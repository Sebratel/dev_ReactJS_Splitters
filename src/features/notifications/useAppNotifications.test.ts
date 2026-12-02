import { describe, expect, it } from 'vitest'
import { groupAreaApprovalsByGmud } from '@/features/notifications/useAppNotifications'

describe('groupAreaApprovalsByGmud', () => {
  it('junta as áreas da mesma GMUD num item só', () => {
    const grouped = groupAreaApprovalsByGmud([
      { protocol: 1, areaId: 10, areaLabel: 'Financeiro', titulo: 'Troca de OLT' },
      { protocol: 2, areaId: 11, areaLabel: 'RH', titulo: 'Senior' },
      { protocol: 1, areaId: 12, areaLabel: 'Comercial', titulo: 'Troca de OLT' },
    ])
    expect(grouped).toEqual([
      { protocol: 1, titulo: 'Troca de OLT', areas: ['Financeiro', 'Comercial'] },
      { protocol: 2, titulo: 'Senior', areas: ['RH'] },
    ])
  })

  it('lista vazia não gera item', () => {
    expect(groupAreaApprovalsByGmud([])).toEqual([])
  })
})
