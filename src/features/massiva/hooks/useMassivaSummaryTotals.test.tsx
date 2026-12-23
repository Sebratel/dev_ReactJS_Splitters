import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useMassivaSummaryTotals } from '@/features/massiva/hooks/useMassivaSummaryTotals'
import type { MassivaOpeningBasis } from '@/features/massiva/model/massivaOpeningBasis'
import { useMassivaOpenDraftStore } from '@/features/massiva/store/massivaOpenDraftStore'

const mocks = vi.hoisted(() => ({ fetchConnections: vi.fn(), fetchConflicts: vi.fn() }))

vi.mock('@/features/splitters/api/fetchSplitterConnectionsFromLocalDb', () => ({
  fetchMassivaConnectionsFromLocalDbByRoutes: mocks.fetchConnections,
}))
vi.mock('@/features/massiva/api/fetchMassivaClientConflicts', () => ({
  fetchMassivaClientConflicts: mocks.fetchConflicts,
}))

const cliente = (id: number, isCorporate = false) => ({ user: `p${id}`, isCorporate, contract: { id } })
const basis = {
  topology: { routes: [{ apCode: '29428', slot: 6, port: 1, effectiveSplitterCodes: ['S1'] }] },
} as unknown as MassivaOpeningBasis
const preview = { totalAffected: 3, totalPppoes: 3, totalCorporateAffected: 1 }

function render(enabled = true) {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(() => useMassivaSummaryTotals(basis, preview, enabled), { wrapper })
}

describe('useMassivaSummaryTotals', () => {
  beforeEach(() => {
    useMassivaOpenDraftStore.getState().setIncludeConflictingClients(false)
    mocks.fetchConnections.mockReset().mockResolvedValue([cliente(1, true), cliente(2), cliente(3)])
    mocks.fetchConflicts.mockReset().mockResolvedValue({ contractIds: [1, 2], events: [] })
  })

  it('desconta quem já está em outro evento aberto', async () => {
    const { result } = render()
    await waitFor(() => expect(result.current.excludedCount).toBe(2))
    expect(result.current.totals).toEqual({ totalAffected: 1, totalPppoes: 1, totalCorporateAffected: 0 })
  })

  it('mantém a prévia quando o operador inclui mesmo assim', () => {
    useMassivaOpenDraftStore.getState().setIncludeConflictingClients(true)
    const { result } = render()
    expect(result.current).toEqual({ totals: preview, excludedCount: 0 })
    expect(mocks.fetchConflicts).not.toHaveBeenCalled()
  })

  it('mantém a prévia quando desligado (abertura em andamento ou concluída)', () => {
    const { result } = render(false)
    expect(result.current).toEqual({ totals: preview, excludedCount: 0 })
    expect(mocks.fetchConnections).not.toHaveBeenCalled()
  })

  it('mantém a prévia se a consulta de conflitos falhar', async () => {
    mocks.fetchConflicts.mockRejectedValue(new Error('x'))
    const { result } = render()
    await waitFor(() => expect(mocks.fetchConflicts).toHaveBeenCalled())
    expect(result.current).toEqual({ totals: preview, excludedCount: 0 })
  })
})
