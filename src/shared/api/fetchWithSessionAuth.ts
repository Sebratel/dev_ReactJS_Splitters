import { resolveSessionBearer } from '@/shared/api/sessionBearer'
import { logApiCall } from '@/shared/lib/callLogger'

/** Timeout padrão para chamadas ao BFF local (Node/MySQL). */
const LOCAL_BFF_TIMEOUT_MS = 30_000

/**
 * Wrapper de fetch para endpoints que exigem Bearer no browser.
 * Inclui timeout de 30s para evitar hang indefinido quando o BFF local estiver indisponível.
 */
export async function fetchWithSessionAuth(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers)
  if (!headers.has('Authorization')) {
    const token = await resolveSessionBearer()
    if (token) headers.set('Authorization', `Bearer ${token}`)
  }

  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), LOCAL_BFF_TIMEOUT_MS)

  const externalSignal = init?.signal as AbortSignal | undefined
  const onExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort()
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true })
  }

  const startedAt = Date.now()
  const requestPath = typeof input === 'string' ? input : input instanceof URL ? input.pathname : String((input as Request).url ?? '')
  const isClientLogsCall = requestPath.includes('/api/client-logs')

  try {
    const response = await fetch(input, {
      ...init,
      headers,
      signal: controller.signal,
    })
    if (!isClientLogsCall) {
      logApiCall({
        method: (init?.method ?? 'GET').toUpperCase(),
        path: requestPath,
        status: response.status,
        durationMs: Date.now() - startedAt,
      })
    }
    return response
  } catch (error) {
    if (!isClientLogsCall) {
      logApiCall({
        method: (init?.method ?? 'GET').toUpperCase(),
        path: requestPath,
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    throw error
  } finally {
    window.clearTimeout(timeoutId)
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort)
    }
  }
}

