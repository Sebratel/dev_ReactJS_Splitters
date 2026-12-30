import { create } from 'zustand'
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  onIdTokenChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import { fetchAuthConfig } from '@/features/session/lib/hubSso'
import {
  beginGoogleLoginRedirect,
  clearSilentRefreshFailure,
  shouldBackoffSilentRefresh,
} from '@/features/session/lib/googleIdentity'
import {
  isSessionTokenAlignedWithGatewayGoogleAudience,
  shouldRefreshGoogleIdToken,
} from '@/features/session/lib/googleToken'
import { useSessionStore } from '@/features/session/store/sessionStore'
import { firebaseAuth } from '@/shared/config/firebase'
import { env, isFirebaseAuthConfigured, isGoogleIdentityConfigured } from '@/shared/config/env'
import {
  ensureSplittersUserProfile,
  getSplittersUserProfile,
} from '@/features/access/api/firestoreUsers'
import {
  defaultSplittersPermissions,
  type SplittersPermissionSet,
  type SplittersUserProfile,
} from '@/features/access/model/access.types'

type AccessAuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

type AccessAuthState = {
  status: AccessAuthStatus
  initialized: boolean
  user: User | null
  profile: SplittersUserProfile | null
  error: string | null
  initialize: () => void
  signInWithGoogle: () => Promise<void>
  signOutUser: () => Promise<void>
  refreshProfile: () => Promise<void>
  hasPermission: (permission: keyof SplittersPermissionSet) => boolean
}

function displayNameFromFirebaseUser(user: User): string {
  const fromProfile = (user.displayName ?? '').trim()
  if (fromProfile !== '') return fromProfile
  const fromEmail = (user.email ?? '').trim()
  if (fromEmail !== '') return fromEmail.split('@')[0] ?? fromEmail
  return 'Usuario'
}

let unsubscribeAuthListener: null | (() => void) = null
let unsubscribeFirebaseTokenListener: null | (() => void) = null
/**
 * Motivo de um signOut feito por nós (ex.: HUB_ONLY). O `onAuthStateChanged(null)` que vem
 * depois zeraria o erro da tela; assim ele mostra o motivo, em qualquer ordem que chegue.
 */
let signOutReason: string | null = null
const googleProvider = new GoogleAuthProvider()

const HUB_ONLY_MESSAGE = 'O Splitters agora abre somente pelo Hub Apps. Entre pelo Hub para continuar.'

/** Depois de uma recusa do Google, a aba segue com o token do Firebase sem redirecionar a cada carga. */
const SILENT_REFRESH_RETRY_MS = 30 * 60_000

/**
 * O Bearer das chamadas passa a ser o ID token do Firebase — o BFF já o aceita — e acompanha a
 * renovação automática do SDK. Usado na sessão aberta pelo Hub e no login direto quando o Google
 * não devolve o token dele.
 */
function adoptFirebaseSession(idToken: string, expirationTime: string): void {
  const session = useSessionStore.getState()
  session.setUsesFirebaseToken(true)
  session.setSessionTokenWithExpiry(idToken, Date.parse(expirationTime) || null)

  if (unsubscribeFirebaseTokenListener !== null || !firebaseAuth) return
  unsubscribeFirebaseTokenListener = onIdTokenChanged(firebaseAuth, (user) => {
    if (!user) {
      unsubscribeFirebaseTokenListener?.()
      unsubscribeFirebaseTokenListener = null
      return
    }
    void user.getIdTokenResult().then((result) => {
      const current = useSessionStore.getState()
      // O Hub só tem este token: repõe mesmo que a sessão da aba tenha sido limpa.
      if (result.claims.hub !== true && !current.usesFirebaseToken) return
      current.setUsesFirebaseToken(true)
      current.setSessionTokenWithExpiry(result.token, Date.parse(result.expirationTime) || null)
    })
  })
}

function isAllowedFirebaseEmail(email: string | null | undefined): boolean {
  const normalized = (email ?? '').trim().toLowerCase()
  if (normalized === '') return false

  const allowed = env.accessAllowedEmails
  if (allowed.length > 0 && allowed.includes(normalized)) return true

  const allowedDomain = env.accessAllowedEmailDomain
  if (allowedDomain !== '') {
    const domain = allowedDomain.startsWith('@') ? allowedDomain : `@${allowedDomain}`
    return normalized.endsWith(domain)
  }

  return allowed.length === 0
}

/**
 * Login direto: garante um Bearer do Google (`aud` = Web client). Sem token válido em memória,
 * dispara OAuth implícito `prompt=none` para repor. Devolve `false` quando não há token nem como
 * pedir um (Google recusou, sem client ID…): quem chama usa o token do Firebase.
 */
function ensureGoogleBearer(): boolean {
  const { sessionToken } = useSessionStore.getState()
  const st = typeof sessionToken === 'string' ? sessionToken.trim() : ''
  if (
    st !== '' &&
    isSessionTokenAlignedWithGatewayGoogleAudience(st, env.googleClientId) &&
    !shouldRefreshGoogleIdToken(st)
  ) {
    return true
  }

  // Rotas standalone (ex.: monitor de parede em nova aba) não devem disparar um
  // hard-redirect OAuth — o token BFF não é essencial nessas telas e o redirect
  // quebraria a sessão ao redirecionar a aba para o Google e depois para a raiz.
  const STANDALONE_ROUTES = ['/massiva/monitor']
  if (STANDALONE_ROUTES.includes(window.location.pathname)) return false

  // Em dev local (localhost) o redirect silencioso causa loop infinito:
  // Google retorna interaction_required → app redireciona de novo → loop.
  if (window.location.hostname === 'localhost') return false

  if (!isGoogleIdentityConfigured()) return false
  if (shouldBackoffSilentRefresh(Date.now(), SILENT_REFRESH_RETRY_MS)) return false

  try {
    clearSilentRefreshFailure()
    beginGoogleLoginRedirect('silent')
    return true
  } catch {
    // Client ID inválido ou ambiente sem `window`
    return false
  }
}

export const useAccessAuthStore = create<AccessAuthState>((set, get) => {
  /** Confere e-mail, perfil e HUB_ONLY da pessoa logada no Firebase, define o token e o status. */
  const applyFirebaseUser = async (firebaseUser: User | null): Promise<void> => {
    if (!firebaseUser) {
      set({
        initialized: true,
        status: 'unauthenticated',
        user: null,
        profile: null,
        error: signOutReason,
      })
      return
    }

    try {
      if (!isAllowedFirebaseEmail(firebaseUser.email)) {
        if (firebaseAuth) {
          await signOut(firebaseAuth)
        }
        useSessionStore.getState().clearSession()
        set({
          initialized: true,
          status: 'unauthenticated',
          user: null,
          profile: null,
          error: 'Seu e-mail não está liberado para acesso nesta fase.',
        })
        return
      }

      const profile = await ensureSplittersUserProfile({
        uid: firebaseUser.uid,
        email: firebaseUser.email ?? '',
        displayName: displayNameFromFirebaseUser(firebaseUser),
        photoURL: firebaseUser.photoURL ?? null,
      })

      const tokenResult = await firebaseUser.getIdTokenResult()
      const viaHub = tokenResult.claims.hub === true

      if (viaHub) {
        adoptFirebaseSession(tokenResult.token, tokenResult.expirationTime)
      } else if ((await fetchAuthConfig()).hubOnly) {
        // Login direto com HUB_ONLY ligado: ninguém segue, sem exceção (o BFF também recusa).
        signOutReason = HUB_ONLY_MESSAGE
        if (firebaseAuth) await signOut(firebaseAuth)
        useSessionStore.getState().clearSession()
        set({
          initialized: true,
          status: 'unauthenticated',
          user: null,
          profile: null,
          error: HUB_ONLY_MESSAGE,
        })
        return
      }

      if (profile.isActive && !viaHub && !ensureGoogleBearer()) {
        adoptFirebaseSession(tokenResult.token, tokenResult.expirationTime)
      }

      set({
        initialized: true,
        status: profile.isActive ? 'authenticated' : 'unauthenticated',
        user: firebaseUser,
        profile,
        error: profile.isActive ? null : 'Seu usuario esta inativo. Contate um administrador.',
      })
    } catch (error) {
      set({
        initialized: true,
        status: 'unauthenticated',
        user: null,
        profile: null,
        error: error instanceof Error ? error.message : 'Falha ao carregar perfil de acesso.',
      })
    }
  }

  return {
    status: isFirebaseAuthConfigured() ? 'loading' : 'unauthenticated',
    initialized: false,
    user: null,
    profile: null,
    error: null,

    initialize: () => {
      if (!isFirebaseAuthConfigured() || !firebaseAuth) {
        set({ initialized: true, status: 'unauthenticated' })
        return
      }

      if (unsubscribeAuthListener !== null) return

      unsubscribeAuthListener = onAuthStateChanged(firebaseAuth, applyFirebaseUser)
    },

    signInWithGoogle: async () => {
      if (!firebaseAuth) {
        throw new Error('Firebase Auth nao configurado.')
      }
      // HUB_ONLY: nem abre o popup/redirect do Google — a entrada é só pelo Hub Apps.
      if ((await fetchAuthConfig()).hubOnly) {
        throw new Error(HUB_ONLY_MESSAGE)
      }

      signOutReason = null
      set({ status: 'loading', error: null })

      try {
        const previousUid = firebaseAuth.currentUser?.uid
        const result = await signInWithPopup(firebaseAuth, googleProvider)
        const cred = GoogleAuthProvider.credentialFromResult(result)
        const fromOAuth =
          typeof cred?.idToken === 'string' && cred.idToken.trim() !== ''
            ? cred.idToken.trim()
            : ''
        if (
          fromOAuth !== '' &&
          isSessionTokenAlignedWithGatewayGoogleAudience(fromOAuth, env.googleClientId)
        ) {
          useSessionStore.getState().setUsesFirebaseToken(false)
          await useSessionStore.getState().acceptSessionToken(fromOAuth)
        } else if (
          isGoogleIdentityConfigured() &&
          !shouldBackoffSilentRefresh(Date.now(), SILENT_REFRESH_RETRY_MS)
        ) {
          clearSilentRefreshFailure()
          beginGoogleLoginRedirect('silent')
          return
        }
        // Sem token do Google para a API, `applyFirebaseUser` adota o do Firebase. O Firebase só
        // avisa o listener quando a pessoa muda: se já era ela, chamar aqui ou o status não sai de
        // `loading`.
        if (previousUid === result.user.uid) {
          await applyFirebaseUser(result.user)
          return
        }
        // O listener pode ter recusado o login enquanto isto rodava (HUB_ONLY): não apagar o motivo.
        if (signOutReason === null) set({ error: null })
      } catch (error) {
        set({
          status: 'unauthenticated',
          error: error instanceof Error ? error.message : 'Nao foi possivel autenticar.',
        })
        throw error
      }
    },

    signOutUser: async () => {
      if (!firebaseAuth) return
      await signOut(firebaseAuth)
      useSessionStore.getState().clearSession()
      set({ status: 'unauthenticated', user: null, profile: null, error: null })
    },

    refreshProfile: async () => {
      const current = get().user
      if (!current) return

      const profile = await getSplittersUserProfile(current.uid)
      set({
        profile,
        status: profile && profile.isActive ? 'authenticated' : 'unauthenticated',
        error: profile && !profile.isActive
          ? 'Seu usuario esta inativo. Contate um administrador.'
          : null,
      })
    },

    hasPermission: (permission) => {
      if (!isFirebaseAuthConfigured()) {
        return true
      }

      const profile = get().profile
      if (!profile || !profile.isActive) return false

      const permissions = profile.permissions ?? defaultSplittersPermissions
      return Boolean(permissions[permission])
    },
  }
})
