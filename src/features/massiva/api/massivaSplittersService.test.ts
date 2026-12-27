import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MassivaOpenFinalContext } from '@/features/massiva/model/massivaOpenReadiness'
import { ApiError } from '@/shared/api/apiError'

type Request = { path: string; method: string; body: Record<string, unknown>; headers?: Record<string, string>; timeoutMs?: number }

const bffRequest = vi.fn<(input: Request) => Promise<unknown>>()
const nodeFetch = vi.fn()

vi.mock('@/shared/api/bffClient', () => ({ bffClient: { request: (input: Request) => bffRequest(input) } }))
vi.mock('@/shared/api/fetchWithSessionAuth', () => ({ fetchWithSessionAuth: (...a: unknown[]) => nodeFetch(...a) }))
vi.mock('@/shared/config/env', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/shared/config/env')>()
  return { ...original, env: { ...original.env, massivaSplittersService: true, massivaAfetadosPath: '/api/v1/afetados' } }
})

const { openMassivaFromContext } = await import('@/features/massiva/api/openMassivaFromContext')
const { finalizeMassivaOnServer } = await import('@/features/massiva/api/finalizeMassivaOnServer')
const { MassivaSplitterConflictError } = await import('@/features/massiva/api/massivaSplitterGuard')
const { useMassivaOpenDraftStore } = await import('@/features/massiva/store/massivaOpenDraftStore')
const { updateMassivaExpectedClose } = await import('@/features/massiva/api/updateMassivaExpectedClose')

const context = {
  personId: 1,
  operatorEmail: 'ana@x.com',
  operatorName: 'Ana',
  idempotencyKey: 't1',
  assignmentDescription: 'queda',
  assignmentFinalDateLocal: '2026-01-02T10:00:00',
  assignmentBeginningDateLocal: null,
  eventIdentifiedAtLocal: null,
  eventIdentifiedBy: 'tecnico',
  descriptionAutoSyncEnabled: false,
  affectedUsersQuantityFlutterParity: 3,
  plan: { apiDefaults: {}, requests: [{ authenticationAccessPointCode: 'AP-1', assignmentTitle: 'Massiva AP-1' }] },
  basis: {
    collectedClientes: [],
    topology: {
      routes: [{
        apCode: 'AP-1', apDisplayTitle: 'OLT 1', slot: 1, port: 2, effectiveSplitterCodes: ['S1'],
        effectiveSplitterDisplay: [{ code: 'S1', label: 'X-1-2/1' }],
      }],
    },
  },
} as unknown as MassivaOpenFinalContext

const EVENTO = '/api/v1/splitters/massivas/abrir-evento'
const aberto = { accessPointCode: 'AP-1', protocol: 100, assignmentId: 200, message: '' }
const resultado = { results: [aberto], failures: [], afetadosPostedCount: 3 }

function recusa(status: number, code: string, message: string, data?: unknown) {
  return new ApiError(status, `HTTP ${status}`, JSON.stringify({ success: false, code, message, data }))
}

describe('massiva pelo splitters-service', () => {
  beforeEach(() => {
    bffRequest.mockReset()
    nodeFetch.mockReset()
    bffRequest.mockResolvedValue({ success: true, data: resultado })
    useMassivaOpenDraftStore.getState().reset()
  })

  afterEach(() => vi.useRealTimers())

  it('abertura inteira é uma chamada só, com a seleção e o formulário', async () => {
    useMassivaOpenDraftStore.setState({ infraProtocolType: 'cto_lo' })

    const result = await openMassivaFromContext({ ...context, splitterOverride: { justification: 'outra queda' } })

    expect(result).toEqual({ results: [{ ...aberto, createdProtocols: [] }], afetadosPostedCount: 3 })
    expect(bffRequest).toHaveBeenCalledTimes(1)
    expect(nodeFetch).not.toHaveBeenCalled()
    expect(bffRequest.mock.calls[0]?.[0]).toMatchObject({
      path: EVENTO,
      method: 'POST',
      headers: { 'Idempotency-Key': 't1' },
      body: {
        accessPoints: [{ code: 'AP-1', title: 'Massiva AP-1', voalle: { personId: 1, authenticationAccessPointCode: 'AP-1' } }],
        routes: [{ apCode: 'AP-1', slot: 1, port: 2, splitterCodes: ['S1'], splitters: [{ code: 'S1', label: 'X-1-2/1' }] }],
        overrideJustification: 'outra queda',
        infra: { type: 'cto_lo', label: 'CTO LO' },
      },
    })
  })

  it('falha parcial diz o que abriu e o que fazer', async () => {
    bffRequest.mockResolvedValue({
      data: { ...resultado, failures: [{ accessPointCode: 'AP-2', message: 'recusado' }], followUpWarning: 'Selecione só o AP-2.' },
    })

    const error = (await openMassivaFromContext(context).catch((e: unknown) => e)) as Error

    expect(error.message).toBe(
      'Falha ao abrir massiva.\nAP-2: recusado\nAbertas: AP-1 (protocolo 100).\nSelecione só o AP-2.',
    )
  })

  it('conflito de splitter continua oferecendo a liberação ao administrador', async () => {
    bffRequest.mockRejectedValue(recusa(409, 'splitter_conflict', 'Já existe massiva.', { canOverride: true }))

    const error = await openMassivaFromContext(context).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(MassivaSplitterConflictError)
    expect(error).toMatchObject({ code: 'splitter_conflict', canOverride: true, message: 'Já existe massiva.' })
    expect(bffRequest).toHaveBeenCalledTimes(1)
  })

  it('falha explicada pelo serviço não é consultada nem reenviada', async () => {
    bffRequest.mockRejectedValue(recusa(500, 'CLIENTES_INDISPONIVEIS', 'Nada foi aberto.'))

    await expect(openMassivaFromContext(context)).rejects.toThrow('Nada foi aberto.')
    expect(bffRequest).toHaveBeenCalledTimes(1)
  })

  it('resposta perdida: consulta o resultado e nunca reenvia a abertura', async () => {
    vi.useFakeTimers()
    bffRequest
      .mockRejectedValueOnce(new ApiError(504, 'HTTP 504', '<html>'))
      .mockRejectedValueOnce(new ApiError(503, 'HTTP 503', '{"message":"indisponível"}'))
      .mockResolvedValueOnce({ data: { status: 'EM_ANDAMENTO' } })
      .mockResolvedValueOnce({ data: { status: 'CONCLUIDA', result: resultado } })

    const opening = openMassivaFromContext(context)
    await vi.advanceTimersByTimeAsync(10_000)

    await expect(opening).resolves.toMatchObject({ results: [{ protocol: 100 }] })
    expect(bffRequest.mock.calls.map(([r]) => `${r.method} ${r.path}`)).toEqual([
      `POST ${EVENTO}`, `GET ${EVENTO}/t1`, `GET ${EVENTO}/t1`, `GET ${EVENTO}/t1`,
    ])
  })

  it('resposta perdida e serviço sem registro: manda conferir antes de repetir', async () => {
    vi.useFakeTimers()
    bffRequest.mockResolvedValue({ data: { status: 'DESCONHECIDA' } })
    bffRequest.mockRejectedValueOnce(new ApiError(408, 'HTTP 408', ''))

    const opening = openMassivaFromContext(context).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(10_000)

    expect(((await opening) as Error).message).toMatch(/Tempo limite.*Confira/)
  })

  it('finalizar usa o serviço e repassa os avisos', async () => {
    bffRequest.mockResolvedValue({ success: true, data: { ok: true, infraCancel: { protocol: 5, ok: true } } })
    const input = { mode: 'cancelar', protocol: 1, assignmentId: 2, description: 'motivo' } as const

    await expect(finalizeMassivaOnServer(input)).resolves.toMatchObject({ handled: true, infraCancel: { protocol: 5 } })
    expect(bffRequest.mock.calls[0]?.[0]).toMatchObject({ path: '/api/v1/splitters/massivas/finalizar', method: 'POST', body: input })
    expect(nodeFetch).not.toHaveBeenCalled()

    bffRequest.mockRejectedValue(recusa(422, 'VOALLE_RECUSOU', 'A Voalle recusou a operação.'))
    await expect(finalizeMassivaOnServer(input)).rejects.toThrow('A Voalle recusou a operação.')
  })

  it('previsão grava os dois lados numa chamada', async () => {
    await updateMassivaExpectedClose({ protocol: 9, assignmentId: 19, newExpectedClose: new Date(2026, 2, 4, 5, 6, 7) })

    expect(bffRequest.mock.calls[0]?.[0]).toMatchObject({
      path: '/api/v1/splitters/massivas/9/previsao', method: 'PATCH',
      body: { assignmentId: 19, expectedCloseAt: '2026-03-04T05:06:07' },
    })
  })
})
