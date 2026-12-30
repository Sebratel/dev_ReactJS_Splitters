import { beforeEach, describe, expect, it, vi } from 'vitest'

const { env, fetchWithSessionAuth } = vi.hoisted(() => ({
  env: { localBffUrl: 'http://node', bffBaseUrl: 'http://gw', painelSplittersService: true },
  fetchWithSessionAuth: vi.fn(),
}))
vi.mock('@/shared/config/env', () => ({ env }))
vi.mock('@/shared/api/fetchWithSessionAuth', () => ({ fetchWithSessionAuth }))

const { fetchSplittersApi, resolveSplittersApiUrl } = await import('@/shared/api/splittersApi')

describe('splittersApi', () => {
  beforeEach(() => {
    env.painelSplittersService = true
    fetchWithSessionAuth.mockReset()
  })

  it('leva ao splitters-service o que ele atende, com a query', () => {
    expect(resolveSplittersApiUrl('/api/splitters?page=2&search=a/b')).toBe(
      'http://gw/api/v1/splitters/painel/splitters?page=2&search=a/b',
    )
    expect(resolveSplittersApiUrl('/api/onu-diagnostics/by-username/ana%40x')).toBe(
      'http://gw/api/v1/splitters/painel/onu-diagnostics/by-username/ana%40x',
    )
  })

  it.each([
    '/api/gmud/list',
    '/api/splitters/network-relief-queue?x=1',
    '/api/isa/planning-assistant/chat',
    '/api/massiva/conferencia/status',
    '/api/eventos/gmud/1/clientes-excluidos',
  ])('%s continua no Node', (path) => {
    expect(resolveSplittersApiUrl(path)).toBe(`http://node${path}`)
  })

  it('com a flag desligada tudo vai ao Node', () => {
    env.painelSplittersService = false
    expect(resolveSplittersApiUrl('/api/olts')).toBe('http://node/api/olts')
  })

  it('devolve 503 às telas quando o serviço responde 424, com o mesmo corpo', async () => {
    fetchWithSessionAuth.mockResolvedValue(new Response('{"code":"NAO_CONFIGURADO"}', { status: 424 }))
    const response = await fetchSplittersApi('/api/onu-diagnostics/summary')
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ code: 'NAO_CONFIGURADO' })
  })
})
