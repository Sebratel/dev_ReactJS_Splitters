import { beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchSplittersApi } = vi.hoisted(() => ({ fetchSplittersApi: vi.fn() }))
vi.mock('@/shared/api/splittersApi', () => ({ fetchSplittersApi, usesSplittersService: () => true }))
vi.mock('@/features/autoisp/api/authAutoIsp', () => ({ autoIspAuthorizedRequest: vi.fn() }))

const { fetchAutoIspEvents } = await import('@/features/autoisp/api/fetchAutoIspEvents')
const { resolveGeocodedAddressForSplitter } = await import('@/features/splitters/api/reverseGeocode')

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('AutoISP e endereço pelo splitters-service', () => {
  beforeEach(() => {
    fetchSplittersApi.mockReset()
    localStorage.clear()
  })

  it('usa os eventos já prontos do serviço', async () => {
    const event = { id: 7, eventType: 'pon', adminStatus: 'new', resources: [] }
    fetchSplittersApi.mockResolvedValue(json({ success: true, data: [event] }))
    expect(await fetchAutoIspEvents()).toEqual([event])
    expect(fetchSplittersApi).toHaveBeenCalledExactlyOnceWith('/api/autoisp/eventos')
  })

  it('AutoISP fora do ar é erro, não lista vazia', async () => {
    fetchSplittersApi.mockResolvedValue(json({}, 503))
    await expect(fetchAutoIspEvents()).rejects.toThrow('503')
  })

  it('não chama o Nominatim pelo navegador', async () => {
    const browserFetch = vi.spyOn(globalThis, 'fetch')
    fetchSplittersApi.mockResolvedValue(json({ data: { address: { road: 'Rua A', city: 'Canoas' } } }))
    const address = await resolveGeocodedAddressForSplitter({ splitterCode: 'S1', lat: -30, lng: -51 })
    expect(JSON.stringify(address)).toContain('Rua A')
    expect(fetchSplittersApi).toHaveBeenCalledWith('/api/geocode/reverso?lat=-30&lng=-51')
    expect(browserFetch).not.toHaveBeenCalled()
  })
})
