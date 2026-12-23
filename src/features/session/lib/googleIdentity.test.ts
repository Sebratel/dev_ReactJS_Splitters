import { createBrowserRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  readGoogleIdTokenFromCallback,
  registerSilentRefreshFailure,
  shouldBackoffSilentRefresh,
} from '@/features/session/lib/googleIdentity'

const MODE_KEY = 'nexaview.google.mode.v1'

describe('retorno do Google com erro', () => {
  beforeEach(() => {
    sessionStorage.clear()
    sessionStorage.setItem(MODE_KEY, 'silent')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    sessionStorage.clear()
    window.history.replaceState({}, '', '/')
  })

  it('volta para a tela de origem e registra a recusa', () => {
    window.history.replaceState({}, '', '/#error=interaction_required&state=%2Fgmud%3Faba%3Dagenda')

    expect(readGoogleIdTokenFromCallback()).toEqual({
      kind: 'error',
      error: 'interaction_required',
      mode: 'silent',
    })
    expect(`${window.location.pathname}${window.location.search}`).toBe('/gmud?aba=agenda')
    expect(window.location.hash).toBe('')
    expect(shouldBackoffSilentRefresh()).toBe(true)
  })

  it('o router acompanha, e não só o endereço', async () => {
    // O Request do Node recusa o AbortSignal do jsdom; o router só guarda url, método e sinal.
    vi.stubGlobal(
      'Request',
      class {
        url: string
        method = 'GET'
        signal?: AbortSignal | null
        constructor(url: string, init?: RequestInit) {
          this.url = url
          this.signal = init?.signal
        }
      },
    )
    window.history.replaceState({}, '', '/#error=interaction_required&state=%2Fgmud%3Faba%3Dagenda')
    const router = createBrowserRouter([{ path: '/' }, { path: '/gmud' }])
    expect(router.state.location.pathname).toBe('/')

    readGoogleIdTokenFromCallback()

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/gmud'))
    expect(router.state.location.search).toBe('?aba=agenda')
    router.dispose()
  })

  it('ignora state que aponta para outro site', () => {
    window.history.replaceState({}, '', '/#error=access_denied&state=%2F%2Foutro.example')

    expect(readGoogleIdTokenFromCallback()).toMatchObject({ kind: 'error' })
    expect(window.location.pathname).toBe('/')
  })

  it('respeita a janela de espera pedida', () => {
    registerSilentRefreshFailure()
    const em5min = Date.now() + 5 * 60_000

    expect(shouldBackoffSilentRefresh(em5min)).toBe(false)
    expect(shouldBackoffSilentRefresh(em5min, 30 * 60_000)).toBe(true)
  })
})
