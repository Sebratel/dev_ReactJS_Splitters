import { env } from '@/shared/config/env'
import { fetchWithSessionAuth } from '@/shared/api/fetchWithSessionAuth'

/** Splitter já ocupado por outra massiva aberta, ou reservado por outra abertura em andamento. */
export class MassivaSplitterConflictError extends Error {
  readonly code: 'splitter_conflict' | 'splitter_locked'
  readonly canOverride: boolean

  constructor(message: string, code: 'splitter_conflict' | 'splitter_locked', canOverride = false) {
    super(message)
    this.name = 'MassivaSplitterConflictError'
    this.code = code
    this.canOverride = canOverride
  }
}

type GuardResponse = {
  success?: boolean
  code?: string
  message?: string
  data?: { token?: string | null; canOverride?: boolean }
}

export type SplitterOverride = { justification: string }

/**
 * Reserva os splitters no BFF antes de abrir a massiva (MBA-1979). Lança `MassivaSplitterConflictError` (409)
 * quando já há massiva aberta no mesmo splitter ou outra abertura em andamento. Falha de infraestrutura
 * (rede/500) NÃO bloqueia a abertura: devolve null e a abertura segue como antes.
 */
export async function reserveMassivaSplitters(
  splitterCodes: readonly string[],
  options: { override?: SplitterOverride; signal?: AbortSignal } = {},
): Promise<string | null> {
  if (splitterCodes.length === 0) return null
  let response: Response
  try {
    response = await fetchWithSessionAuth(`${env.localBffUrl}/api/massiva/splitter-guard/reserve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        splitterCodes,
        ...(options.override ? { override: true, justification: options.override.justification } : {}),
      }),
      signal: options.signal,
    })
  } catch (error) {
    console.warn('[Massiva] Não foi possível reservar os splitters; abrindo sem a trava.', error)
    return null
  }
  const parsed = (await response.json().catch(() => null)) as GuardResponse | null
  if (response.status === 409 && (parsed?.code === 'splitter_conflict' || parsed?.code === 'splitter_locked')) {
    throw new MassivaSplitterConflictError(
      parsed.message ?? 'Já existe massiva aberta neste splitter.',
      parsed.code,
      parsed.data?.canOverride === true,
    )
  }
  if (!response.ok || !parsed?.success) {
    console.warn('[Massiva] Reserva de splitters falhou; abrindo sem a trava.', response.status)
    return null
  }
  return parsed.data?.token ?? null
}

/** Libera a reserva (melhor esforço: a reserva expira sozinha em alguns minutos). */
export async function releaseMassivaSplitters(token: string | null): Promise<void> {
  if (token == null || token === '') return
  try {
    await fetchWithSessionAuth(`${env.localBffUrl}/api/massiva/splitter-guard/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      keepalive: true,
    })
  } catch (error) {
    console.warn('[Massiva] Não foi possível liberar a reserva dos splitters (expira sozinha).', error)
  }
}

/** Códigos de splitter da seleção — os mesmos gravados em massiva_history_splitters. */
export function collectSplitterCodes(
  routes: ReadonlyArray<{ effectiveSplitterDisplay: ReadonlyArray<{ code: string }> }>,
): string[] {
  const codes = new Set<string>()
  for (const route of routes) {
    for (const entry of route.effectiveSplitterDisplay) {
      const code = entry.code.trim()
      if (code !== '') codes.add(code)
    }
  }
  return [...codes]
}
