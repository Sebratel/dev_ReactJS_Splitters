import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const CLIENT_ID = 'web.apps.googleusercontent.com'

const mocks = vi.hoisted(() => ({
  authListener: null as null | ((user: unknown) => Promise<void>),
  tokenListener: null as null | ((user: unknown) => void),
  signOut: vi.fn(async () => undefined),
  firebaseAuth: { currentUser: null as unknown },
  signInWithPopup: vi.fn(),
  credentialFromResult: vi.fn((): { idToken: string } | null => null),
  fetchAuthConfig: vi.fn(async () => ({ hubSso: true, hubOnly: false })),
  beginRedirect: vi.fn(),
  backoff: vi.fn(() => false),
  profile: { isActive: true, permissions: {} },
}))

vi.mock('firebase/auth', () => {
  class GoogleAuthProvider {
    static credentialFromResult = mocks.credentialFromResult
  }
  return {
    GoogleAuthProvider,
    onAuthStateChanged: (_auth: unknown, cb: (user: unknown) => Promise<void>) => {
      mocks.authListener = cb
      return () => undefined
    },
    onIdTokenChanged: (_auth: unknown, cb: (user: unknown) => void) => {
      mocks.tokenListener = cb
      return () => undefined
    },
    signInWithPopup: mocks.signInWithPopup,
    signOut: mocks.signOut,
  }
})
vi.mock('@/shared/config/firebase', () => ({ firebaseAuth: mocks.firebaseAuth }))
vi.mock('@/shared/config/env', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/shared/config/env')>()
  return {
    ...original,
    env: {
      ...original.env,
      googleClientId: 'web.apps.googleusercontent.com',
      accessAllowedEmails: [],
      accessAllowedEmailDomain: 'sebratel.com.br',
    },
    isFirebaseAuthConfigured: () => true,
    isGoogleIdentityConfigured: () => true,
  }
})
vi.mock('@/features/session/lib/hubSso', () => ({ fetchAuthConfig: mocks.fetchAuthConfig }))
vi.mock('@/features/session/lib/googleIdentity', () => ({
  beginGoogleLoginRedirect: mocks.beginRedirect,
  clearSilentRefreshFailure: vi.fn(),
  shouldBackoffSilentRefresh: mocks.backoff,
}))
vi.mock('@/features/access/api/firestoreUsers', () => ({
  ensureSplittersUserProfile: vi.fn(async () => mocks.profile),
  getSplittersUserProfile: vi.fn(async () => mocks.profile),
}))

function googleJwt(aud: string, expiresInMs: number): string {
  const payload = { aud, exp: Math.floor((Date.now() + expiresInMs) / 1000) }
  return `h.${btoa(JSON.stringify(payload))}.s`
}

function firebaseUser(token: string, claims: Record<string, unknown> = {}) {
  return {
    uid: 'u1',
    email: 'pessoa@sebratel.com.br',
    displayName: 'Pessoa',
    getIdTokenResult: async () => ({
      token,
      claims,
      expirationTime: new Date(Date.now() + 3_600_000).toISOString(),
    }),
  }
}

async function setup() {
  vi.resetModules()
  const { useAccessAuthStore } = await import('@/features/access/store/accessAuthStore')
  const { useSessionStore } = await import('@/features/session/store/sessionStore')
  useAccessAuthStore.getState().initialize()
  return { access: useAccessAuthStore, session: useSessionStore }
}

describe('token das chamadas à API', () => {
  // A primeira carga dos módulos é lenta com a suíte inteira em paralelo: fica fora do tempo dos testes.
  beforeAll(async () => {
    await setup()
  }, 60_000)

  beforeEach(() => {
    vi.clearAllMocks()
    // Fora do localhost, como em staging e produção.
    vi.stubGlobal('location', { hostname: 'splitters.example', pathname: '/gmud', search: '', hash: '' })
    mocks.authListener = null
    mocks.tokenListener = null
    mocks.backoff.mockReturnValue(false)
    mocks.firebaseAuth.currentUser = null
    mocks.fetchAuthConfig.mockResolvedValue({ hubSso: true, hubOnly: false })
    mocks.credentialFromResult.mockReturnValue(null)
    mocks.profile = { isActive: true, permissions: {} }
  })

  it('login direto: usa o token do Firebase quando o Google já recusou', async () => {
    mocks.backoff.mockReturnValue(true)
    const { access, session } = await setup()

    await mocks.authListener!(firebaseUser('firebase-1'))

    expect(mocks.beginRedirect).not.toHaveBeenCalled()
    expect(session.getState()).toMatchObject({ sessionToken: 'firebase-1', usesFirebaseToken: true })
    expect(access.getState().status).toBe('authenticated')
  })

  it('login direto: acompanha a renovação do token do Firebase', async () => {
    mocks.backoff.mockReturnValue(true)
    const { session } = await setup()
    await mocks.authListener!(firebaseUser('firebase-1'))

    mocks.tokenListener!(firebaseUser('firebase-2'))

    await vi.waitFor(() => expect(session.getState().sessionToken).toBe('firebase-2'))
  })

  it('login direto: tenta o Google antes de cair no Firebase', async () => {
    const { session } = await setup()

    await mocks.authListener!(firebaseUser('firebase-1'))

    expect(mocks.beginRedirect).toHaveBeenCalledWith('silent')
    expect(session.getState().sessionToken).toBeNull()
  })

  it('login direto: mantém o token do Google enquanto vale', async () => {
    const { session } = await setup()
    const token = googleJwt(CLIENT_ID, 3_600_000)
    session.getState().setSessionToken(token)

    await mocks.authListener!(firebaseUser('firebase-1'))

    expect(mocks.beginRedirect).not.toHaveBeenCalled()
    expect(session.getState()).toMatchObject({ sessionToken: token, usesFirebaseToken: false })
  })

  it('pelo Hub: usa o token do Firebase sem passar pelo Google', async () => {
    const { session } = await setup()

    await mocks.authListener!(firebaseUser('hub-1', { hub: true }))

    expect(mocks.beginRedirect).not.toHaveBeenCalled()
    expect(session.getState()).toMatchObject({ sessionToken: 'hub-1', usesFirebaseToken: true })
  })

  it('HUB_ONLY: login direto continua recusado e sem token', async () => {
    mocks.backoff.mockReturnValue(true)
    mocks.fetchAuthConfig.mockResolvedValue({ hubSso: true, hubOnly: true })
    const { access, session } = await setup()

    await mocks.authListener!(firebaseUser('firebase-1'))

    expect(mocks.signOut).toHaveBeenCalled()
    expect(session.getState().sessionToken).toBeNull()
    expect(access.getState().status).toBe('unauthenticated')
  })

  it('usuário inativo não recebe token', async () => {
    mocks.backoff.mockReturnValue(true)
    mocks.profile = { isActive: false, permissions: {} }
    const { access, session } = await setup()

    await mocks.authListener!(firebaseUser('firebase-1'))

    expect(session.getState().sessionToken).toBeNull()
    expect(access.getState().status).toBe('unauthenticated')
  })

  it('Hub: volta a ter token na renovação, mesmo com a sessão da aba limpa', async () => {
    const { session } = await setup()
    await mocks.authListener!(firebaseUser('hub-1', { hub: true }))
    session.getState().clearSession()

    mocks.tokenListener!(firebaseUser('hub-2', { hub: true }))

    await vi.waitFor(() =>
      expect(session.getState()).toMatchObject({ sessionToken: 'hub-2', usesFirebaseToken: true }),
    )
  })

  it('outra aba limpar o localStorage não derruba o token do Firebase', async () => {
    mocks.backoff.mockReturnValue(true)
    const { session } = await setup()
    const { initSessionCrossTabSync } = await import('@/features/session/store/sessionStore')
    initSessionCrossTabSync()
    await mocks.authListener!(firebaseUser('firebase-1'))

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'nexaview.session.v1',
        newValue: null,
        storageArea: localStorage,
      }),
    )

    expect(session.getState().sessionToken).toBe('firebase-1')
  })

  it('novo login da mesma pessoa conclui sem o aviso do Firebase', async () => {
    mocks.backoff.mockReturnValue(true)
    const user = firebaseUser('firebase-1')
    mocks.firebaseAuth.currentUser = user
    mocks.signInWithPopup.mockResolvedValue({ user })
    mocks.credentialFromResult.mockReturnValue({ idToken: googleJwt('outro-client', 3_600_000) })
    const { access, session } = await setup()

    await access.getState().signInWithGoogle()

    expect(access.getState().status).toBe('authenticated')
    expect(session.getState().sessionToken).toBe('firebase-1')
  })

  it('novo login de usuário inativo mostra o motivo em vez de ficar carregando', async () => {
    mocks.backoff.mockReturnValue(true)
    mocks.profile = { isActive: false, permissions: {} }
    const user = firebaseUser('firebase-1')
    mocks.firebaseAuth.currentUser = user
    mocks.signInWithPopup.mockResolvedValue({ user })
    const { access } = await setup()

    await access.getState().signInWithGoogle()

    expect(access.getState().status).toBe('unauthenticated')
    expect(access.getState().error).toMatch(/inativo/)
  })
})
