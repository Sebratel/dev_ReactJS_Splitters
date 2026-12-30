import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const fetchMock = vi.fn()
vi.mock('@/shared/api/fetchWithSessionAuth', () => ({ fetchWithSessionAuth: (...a: unknown[]) => fetchMock(...a) }))

import { useMassivaSplitterConflicts } from '@/features/massiva/hooks/useMassivaSplitterConflicts'
import type { MassivaRouteConnectionResolved } from '@/features/massiva/model/massivaOpeningBasis'

const routes = [
  { effectiveSplitterDisplay: [{ code: 'S1', label: 'NHO-C-1' }] },
] as unknown as MassivaRouteConnectionResolved[]

function setup(own?: { opening?: boolean; ignoreProtocols?: number[] }) {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook((props: typeof own) => useMassivaSplitterConflicts(routes, true, props), {
    wrapper,
    initialProps: own,
  })
}

describe('useMassivaSplitterConflicts', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          conflicts: [
            { protocol: 10, title: '', splitterCodes: ['S1'] },
            { protocol: 11, title: '', splitterCodes: ['S1'] },
          ],
          gmudConflicts: [],
        },
      }),
    })
  })

  it('traz os conflitos e o rótulo do splitter', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.conflicts.massivas).toHaveLength(2))
    expect(result.current.labelByCode.get('S1')).toBe('NHO-C-1')
  })

  it('a massiva recém-aberta nesta tela não conflita com ela mesma', async () => {
    const { result } = setup({ ignoreProtocols: [10] })
    await waitFor(() => expect(result.current.conflicts.massivas.map((m) => m.protocol)).toEqual([11]))
  })

  it('durante a abertura não avisa', async () => {
    const { result, rerender } = setup({ opening: false })
    await waitFor(() => expect(result.current.conflicts.massivas).toHaveLength(2))
    rerender({ opening: true })
    expect(result.current.conflicts.massivas).toEqual([])
  })
})
