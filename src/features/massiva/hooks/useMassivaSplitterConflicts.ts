import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  checkMassivaSplitters,
  collectSplitterCodes,
  collectSplitterLabels,
  EMPTY_MASSIVA_SPLITTER_CONFLICTS,
  type MassivaSplitterConflicts,
} from '@/features/massiva/api/massivaSplitterGuard'
import { massivaKeys } from '@/features/massiva/model/massivaKeys'
import type { MassivaRouteConnectionResolved } from '@/features/massiva/model/massivaOpeningBasis'

const NO_ROUTES: readonly MassivaRouteConnectionResolved[] = []

/**
 * Prévia da trava por splitter: avisa antes do clique que a abertura será recusada. Falha silenciosa
 * (sem aviso): quem bloqueia de verdade é a reserva feita no backend ao abrir.
 */
export function useMassivaSplitterConflicts(
  routes: readonly MassivaRouteConnectionResolved[] = NO_ROUTES,
  enabled = true,
  own: { opening?: boolean; ignoreProtocols?: readonly number[] } = {},
): { conflicts: MassivaSplitterConflicts; labelByCode: ReadonlyMap<string, string> } {
  const codes = useMemo(() => collectSplitterCodes(routes).sort(), [routes])
  const labels = useMemo(() => collectSplitterLabels(routes).sort(), [routes])
  const labelByCode = useMemo(() => {
    const map = new Map<string, string>()
    for (const route of routes) {
      for (const entry of route.effectiveSplitterDisplay) {
        const label = entry.label.trim()
        if (label !== '') map.set(entry.code.trim(), label)
      }
    }
    return map
  }, [routes])

  const query = useQuery({
    queryKey: massivaKeys.splitterConflicts(codes, labels),
    queryFn: ({ signal }) => checkMassivaSplitters(codes, labels, signal),
    enabled: enabled && codes.length > 0,
    staleTime: 15_000,
    refetchInterval: 60_000,
    retry: false,
  })

  // Com erro na última consulta, o dado em cache pode estar velho: não afirma que há bloqueio.
  // Durante a abertura o histórico já recebe a própria massiva: também não avisa.
  const data = query.isError || own.opening ? undefined : query.data
  const conflicts = data ?? EMPTY_MASSIVA_SPLITTER_CONFLICTS
  const ignore = own.ignoreProtocols ?? []
  return {
    conflicts:
      ignore.length > 0
        ? { ...conflicts, massivas: conflicts.massivas.filter((m) => !ignore.includes(m.protocol)) }
        : conflicts,
    labelByCode,
  }
}
