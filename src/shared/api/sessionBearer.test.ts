import { beforeEach, describe, expect, it, vi } from 'vitest'

const estado = vi.hoisted(() => ({
  oidc: null as string | null,
  sessionToken: null as string | null,
  currentUser: null as { getIdToken: () => Promise<string> } | null,
}))

vi.mock('@/app/auth/oidcAccessToken', () => ({ getOidcAccessToken: () => estado.oidc }))
vi.mock('@/features/session/store/sessionStore', () => ({
  useSessionStore: { getState: () => ({ sessionToken: estado.sessionToken }) },
}))
vi.mock('@/shared/config/firebase', () => ({
  firebaseAuth: {
    get currentUser() {
      return estado.currentUser
    },
  },
}))

import { resolveSessionBearer } from '@/shared/api/sessionBearer'

function jwt(expiraEmSegundos: number): string {
  const payload = { exp: Math.floor(Date.now() / 1000) + expiraEmSegundos }
  return `h.${btoa(JSON.stringify(payload))}.s`
}

describe('resolveSessionBearer', () => {
  beforeEach(() => {
    estado.oidc = null
    estado.sessionToken = null
    estado.currentUser = null
  })

  it('prioriza o token OIDC', async () => {
    estado.oidc = 'oidc'
    estado.sessionToken = 'sessao'
    expect(await resolveSessionBearer()).toBe('oidc')
  })

  it('mantém o token do Google enquanto vale, sem consultar o Firebase', async () => {
    const getIdToken = vi.fn(async () => 'firebase')
    estado.sessionToken = jwt(600)
    estado.currentUser = { getIdToken }
    expect(await resolveSessionBearer()).toBe(estado.sessionToken)
    expect(getIdToken).not.toHaveBeenCalled()
  })

  it('monitor aberto há mais de 1h: token do Google vencido dá lugar ao do Firebase', async () => {
    estado.sessionToken = jwt(-60)
    estado.currentUser = { getIdToken: async () => 'firebase-renovado' }
    expect(await resolveSessionBearer()).toBe('firebase-renovado')
  })

  it('usa o Firebase quando não há token de sessão (F5 no monitor)', async () => {
    estado.currentUser = { getIdToken: async () => 'firebase' }
    expect(await resolveSessionBearer()).toBe('firebase')
  })

  it('segue com o token vencido se o Firebase não conseguir renovar', async () => {
    estado.sessionToken = jwt(-60)
    estado.currentUser = { getIdToken: async () => Promise.reject(new Error('sem rede')) }
    expect(await resolveSessionBearer()).toBe(estado.sessionToken)
  })

  it('devolve null sem nenhuma sessão', async () => {
    expect(await resolveSessionBearer()).toBeNull()
  })
})
