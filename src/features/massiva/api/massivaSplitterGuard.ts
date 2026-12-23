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

/** A checagem de duplicidade por splitter não pôde ser feita (BFF fora do ar ou erro). */
export class MassivaSplitterCheckError extends Error {
  constructor(message?: string) {
    super(
      message?.trim()
        ? message
        : 'Não foi possível verificar se já existe massiva aberta neste splitter. Tente novamente em instantes.',
    )
    this.name = 'MassivaSplitterCheckError'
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
 * quando já há massiva aberta no mesmo splitter ou outra abertura em andamento. Se a checagem não puder ser
 * feita (rede/500) a abertura também é bloqueada: sem a trava não dá para garantir que não há duplicidade.
 * Admin pode passar por cima do conflito com justificativa (`options.override`).
 */
export async function reserveMassivaSplitters(
  splitterCodes: readonly string[],
  options: { override?: SplitterOverride; signal?: AbortSignal; labels?: readonly string[] } = {},
): Promise<string | null> {
  if (splitterCodes.length === 0) return null
  let response: Response
  try {
    response = await fetchWithSessionAuth(`${env.localBffUrl}/api/massiva/splitter-guard/reserve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        splitterCodes,
        splitterLabels: options.labels ?? [],
        ...(options.override ? { override: true, justification: options.override.justification } : {}),
      }),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new MassivaSplitterCheckError()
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
    throw new MassivaSplitterCheckError(parsed?.message)
  }
  return parsed.data?.token ?? null
}

/** O que impediria a abertura agora: massivas abertas nos mesmos splitters e GMUDs em execução no site. */
export type MassivaSplitterConflicts = {
  massivas: Array<{ protocol: number; title: string; splitterCodes: string[] }>
  gmuds: Array<{ protocol: number; title: string; popSite: string }>
  canOverride: boolean
}

export const EMPTY_MASSIVA_SPLITTER_CONFLICTS: MassivaSplitterConflicts = {
  massivas: [],
  gmuds: [],
  canOverride: false,
}

/** Prévia da trava (somente leitura, não reserva): permite avisar antes do clique em "Abrir massiva". */
export async function checkMassivaSplitters(
  splitterCodes: readonly string[],
  labels: readonly string[],
  signal?: AbortSignal,
): Promise<MassivaSplitterConflicts> {
  if (splitterCodes.length === 0) return EMPTY_MASSIVA_SPLITTER_CONFLICTS
  const response = await fetchWithSessionAuth(`${env.localBffUrl}/api/massiva/splitter-guard/check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ splitterCodes, splitterLabels: labels }),
    signal,
  })
  const parsed = (await response.json().catch(() => null)) as {
    success?: boolean
    message?: string
    data?: {
      conflicts?: MassivaSplitterConflicts['massivas']
      gmudConflicts?: MassivaSplitterConflicts['gmuds']
      canOverride?: boolean
    }
  } | null
  if (!response.ok || !parsed?.success || !parsed.data) {
    throw new MassivaSplitterCheckError(parsed?.message)
  }
  return {
    massivas: parsed.data.conflicts ?? [],
    gmuds: parsed.data.gmudConflicts ?? [],
    canOverride: parsed.data.canOverride === true,
  }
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

/** Rótulos dos splitters da seleção (o prefixo identifica o site, usado na regra de GMUD em execução). */
export function collectSplitterLabels(
  routes: ReadonlyArray<{ effectiveSplitterDisplay: ReadonlyArray<{ label?: string; code: string }> }>,
): string[] {
  const labels = new Set<string>()
  for (const route of routes) {
    for (const entry of route.effectiveSplitterDisplay) {
      const label = (entry.label ?? '').trim()
      if (label !== '') labels.add(label)
    }
  }
  return [...labels]
}
