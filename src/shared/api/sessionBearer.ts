import { getOidcAccessToken } from '@/app/auth/oidcAccessToken'
import { getGoogleIdTokenExpiryMs } from '@/features/session/lib/googleToken'
import { useSessionStore } from '@/features/session/store/sessionStore'

function nonEmpty(token: unknown): string | null {
  return typeof token === 'string' && token.trim() !== '' ? token : null
}

/** Só considera vencido o JWT que declara `exp`; token opaco segue em uso. */
function isExpired(token: string): boolean {
  const expiresAtMs = getGoogleIdTokenExpiryMs(token)
  return expiresAtMs !== null && Date.now() >= expiresAtMs
}

/**
 * Bearer das chamadas ao BFF e ao gateway.
 *
 * O ID token do Google dura cerca de 1h e o monitor de parede (`/massiva/monitor`) não o renova:
 * o redirect ao Google tiraria o painel da tela. Sem token de sessão válido, usa o ID token do
 * Firebase da mesma pessoa, que o SDK renova sozinho e o BFF também aceita.
 */
export async function resolveSessionBearer(): Promise<string | null> {
  const oidc = nonEmpty(getOidcAccessToken())
  if (oidc !== null) return oidc

  const sessionToken = nonEmpty(useSessionStore.getState().sessionToken)
  if (sessionToken !== null && !isExpired(sessionToken)) return sessionToken

  try {
    // Só carregado quando falta token: o caminho comum não depende do Firebase.
    const { firebaseAuth } = await import('@/shared/config/firebase')
    const firebaseToken = nonEmpty(await firebaseAuth?.currentUser?.getIdToken())
    if (firebaseToken !== null) return firebaseToken
  } catch {
    // Sem rede para renovar: segue com o que houver e o servidor decide.
  }
  return sessionToken
}
