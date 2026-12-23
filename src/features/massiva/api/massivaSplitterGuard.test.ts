import { afterEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn()
vi.mock('@/shared/api/fetchWithSessionAuth', () => ({ fetchWithSessionAuth: (...a: unknown[]) => fetchMock(...a) }))
vi.mock('@/shared/config/env', () => ({ env: { localBffUrl: 'http://bff' } }))

import {
  checkMassivaSplitters,
  collectSplitterCodes,
  MassivaSplitterCheckError,
  MassivaSplitterConflictError,
  reserveMassivaSplitters,
} from '@/features/massiva/api/massivaSplitterGuard'

const json = (status: number, body: unknown) => ({ status, ok: status < 400, json: async () => body })

afterEach(() => fetchMock.mockReset())

describe('collectSplitterCodes', () => {
  it('junta os códigos das rotas sem repetir nem vazios', () => {
    const codes = collectSplitterCodes([
      { effectiveSplitterDisplay: [{ code: 'S1' }, { code: ' S2 ' }] },
      { effectiveSplitterDisplay: [{ code: 'S1' }, { code: '' }] },
    ])
    expect(codes).toEqual(['S1', 'S2'])
  })

  it('sem rotas devolve lista vazia', () => {
    expect(collectSplitterCodes([])).toEqual([])
  })
})

describe('reserveMassivaSplitters', () => {
  it('devolve o token quando reservou', async () => {
    fetchMock.mockResolvedValue(json(200, { success: true, data: { token: 'abc' } }))
    await expect(reserveMassivaSplitters(['S1'])).resolves.toBe('abc')
  })

  it('409 vira erro de conflito, com possibilidade de override para admin', async () => {
    fetchMock.mockResolvedValue(
      json(409, { success: false, code: 'splitter_conflict', message: 'ocupado', data: { canOverride: true } }),
    )
    const err = await reserveMassivaSplitters(['S1']).catch((e) => e)
    expect(err).toBeInstanceOf(MassivaSplitterConflictError)
    expect(err.canOverride).toBe(true)
  })

  it('envia a justificativa quando há override', async () => {
    fetchMock.mockResolvedValue(json(200, { success: true, data: { token: 't' } }))
    await reserveMassivaSplitters(['S1'], { override: { justification: 'manutenção programada' } })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body).toMatchObject({ override: true, justification: 'manutenção programada' })
  })

  it('falha de rede ou 500 bloqueia a abertura (não abre sem checar)', async () => {
    fetchMock.mockRejectedValue(new TypeError('network'))
    await expect(reserveMassivaSplitters(['S1'])).rejects.toBeInstanceOf(MassivaSplitterCheckError)
    fetchMock.mockResolvedValue(json(500, { success: false, message: 'erro' }))
    await expect(reserveMassivaSplitters(['S1'])).rejects.toBeInstanceOf(MassivaSplitterCheckError)
  })

  it('sem splitters não consulta o servidor', async () => {
    await expect(reserveMassivaSplitters([])).resolves.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('checkMassivaSplitters', () => {
  it('devolve o que impediria a abertura, sem reservar', async () => {
    const massiva = { protocol: 10, title: 'A', splitterCodes: ['S1'] }
    const gmud = { protocol: 20, title: 'G', popSite: 'SLECE' }
    fetchMock.mockResolvedValue(
      json(200, { success: true, data: { conflicts: [massiva], gmudConflicts: [gmud], canOverride: true } }),
    )
    await expect(checkMassivaSplitters(['S1'], ['SLE-1'])).resolves.toEqual({
      massivas: [massiva], gmuds: [gmud], canOverride: true,
    })
    expect(fetchMock.mock.calls[0][0]).toBe('http://bff/api/massiva/splitter-guard/check')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      splitterCodes: ['S1'], splitterLabels: ['SLE-1'],
    })
  })

  it('sem splitters não consulta; erro do servidor vira exceção', async () => {
    await expect(checkMassivaSplitters([], [])).resolves.toMatchObject({ massivas: [], gmuds: [] })
    expect(fetchMock).not.toHaveBeenCalled()
    fetchMock.mockResolvedValue(json(500, { success: false }))
    await expect(checkMassivaSplitters(['S1'], [])).rejects.toBeInstanceOf(MassivaSplitterCheckError)
  })
})
