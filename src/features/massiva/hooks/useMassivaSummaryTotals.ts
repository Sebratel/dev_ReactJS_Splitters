import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useMassivaClientConflicts } from '@/features/massiva/hooks/useMassivaClientConflicts'
import {
  buildConflictContractSet,
  partitionClientesByConflicts,
} from '@/features/massiva/lib/excludeConflictingClients'
import { massivaPreviewTotalsFromClientes } from '@/features/massiva/lib/massivaPreviewTotalsFromClientes'
import type { MassivaLocalPreviewTotals } from '@/features/massiva/model/massivaLocalPreview'
import type { MassivaOpeningBasis } from '@/features/massiva/model/massivaOpeningBasis'
import { useMassivaOpenDraftStore } from '@/features/massiva/store/massivaOpenDraftStore'
import { fetchMassivaConnectionsFromLocalDbByRoutes } from '@/features/splitters/api/fetchSplitterConnectionsFromLocalDb'

export type MassivaSummaryTotals = {
  totals: MassivaLocalPreviewTotals
  /** Clientes que ficam de fora por já estarem em outro evento aberto. */
  excludedCount: number
}

/**
 * Números do rodapé descontando quem não vai junto na abertura (mesma regra do envio:
 * `excludeClientsInOtherEvents`). Sem lista completa ou sem a consulta, devolve a prévia como está.
 */
export function useMassivaSummaryTotals(
  basis: MassivaOpeningBasis | null,
  previewTotals: MassivaLocalPreviewTotals,
  enabled: boolean,
): MassivaSummaryTotals {
  const includeAnyway = useMassivaOpenDraftStore((s) => s.includeConflictingClients)
  const fullRoutes = useMemo(
    () =>
      basis
        ? basis.topology.routes.map((route) => ({
            apCode: route.apCode,
            slot: route.slot,
            port: route.port,
            splitterCodes: [...route.effectiveSplitterCodes],
          }))
        : [],
    [basis],
  )
  const active = enabled && !includeAnyway
  // Mesma chave das etapas Validação e Abertura: reaproveita o cache.
  const fullQuery = useQuery({
    queryKey: ['massiva', 'open', 'full-connections', JSON.stringify(fullRoutes)],
    queryFn: () => fetchMassivaConnectionsFromLocalDbByRoutes(fullRoutes),
    enabled: active && fullRoutes.length > 0,
    staleTime: 60_000,
  })
  const fullConnections = useMemo(() => fullQuery.data ?? [], [fullQuery.data])
  const { conflicts } = useMassivaClientConflicts(fullConnections, active)

  return useMemo(() => {
    const unchanged = { totals: previewTotals, excludedCount: 0 }
    if (!active || conflicts.contractIds.length === 0) return unchanged
    const { kept, excluded } = partitionClientesByConflicts(
      fullConnections,
      buildConflictContractSet(conflicts.contractIds),
    )
    if (excluded.length === 0) return unchanged
    return { totals: massivaPreviewTotalsFromClientes(kept), excludedCount: excluded.length }
  }, [active, conflicts, fullConnections, previewTotals])
}
