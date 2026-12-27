import { env } from '@/shared/config/env'
import { fetchWithSessionAuth } from '@/shared/api/fetchWithSessionAuth'

const SERVICE_BASE_PATH = '/api/v1/splitters/painel'

/**
 * Rotas do backend Node que o splitters-service também atende, com a mesma query, corpo e resposta.
 * O que não está aqui (GMUD, alívio de rede, assistente, login, configurações) continua no Node.
 */
const SERVICE_ROUTES: readonly RegExp[] = [
  /^\/olts$/,
  /^\/stats$/,
  /^\/splitters$/,
  /^\/splitters-by-code$/,
  /^\/splitters\/(primarios|operational-priority|filter-options|access-points|connections|neighbors|neighbors-routed|condo-redistribution|intelligence-batch|trends|rotas-por-pppoe)$/,
  /^\/intelligence\/maintenance-by-splitter$/,
  /^\/massiva\/(routes|clientes-em-evento|clientes-excluidos)$/,
  /^\/massiva\/connections(\/batch|\/batch-summary)?$/,
  /^\/massiva\/splitter-guard\/(check|reserve|release)$/,
  /^\/massiva\/history\/(list|mttd-mttr-kpis|splitter-stats|open-splitter-codes|open-filter-splitter-codes|affected-verifications|period-rollup|period-links|day-shift-recurrence|update-classification|verify-affected-clients|affected-clients-signal|affected-signal-progress)$/,
  /^\/massivas\/hsm$/,
  /^\/eventos\/massiva\/[^/]+\/clientes-excluidos$/,
  /^\/onu-diagnostics\/(batch|summary|by-model|recent-changes|summary-by-splitter)$/,
  /^\/onu-diagnostics\/by-username\/[^/]+$/,
  /^\/clientes\/[^/]+(\/patrimonios)?$/,
  /^\/equipamentos\/overview$/,
  /^\/cancellations\/(summary|by-splitter|active-base|massiva-impact)$/,
  /^\/geogrid\/(clientesAtendimentos|clientes\/[^/]+|equipamentos\/[^/]+\/portas)$/,
  /^\/autoisp\/eventos$/,
  /^\/geocode\/reverso$/,
]

export function usesSplittersService(): boolean {
  return env.painelSplittersService
}

/** Endereço de uma rota `/api/...`: splitters-service (pelo gateway) quando ele atende, senão o backend Node. */
export function resolveSplittersApiUrl(path: string): string {
  const route = path.split('?')[0].replace(/^\/api(?=\/)/, '')
  if (usesSplittersService() && SERVICE_ROUTES.some((pattern) => pattern.test(route))) {
    return `${env.bffBaseUrl}${SERVICE_BASE_PATH}${path.slice('/api'.length)}`
  }
  return `${env.localBffUrl}${path}`
}

/**
 * Chamada às rotas de splitters, massiva, ONU e clientes. `path` começa em `/api/`.
 *
 * Banco de ONU ou integração fora do ar chega como 424, porque o gateway substitui a resposta de um 503.
 * As telas já tratam 503 como "indisponível": a troca é desfeita aqui.
 */
export async function fetchSplittersApi(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetchWithSessionAuth(resolveSplittersApiUrl(path), init)
  if (response.status !== 424) return response
  return new Response(await response.text(), { status: 503, headers: response.headers })
}
