import { CheckCircle2, Loader2, ShieldCheck, XCircle } from 'lucide-react'
import type { GmudAreaApproval } from '@/features/gmud/api/gmudAreaApprovals'
import { useAreaDecision } from '@/features/gmud/hooks/useAreaDecision'
import { AREA_SMALL_BUTTON as SMALL_BUTTON } from '@/features/gmud/lib/gmudAreaDecision'
import { cn } from '@/shared/lib/utils'

export function AreaDecisionButtons({
  area,
  decision,
}: {
  area: GmudAreaApproval
  decision: ReturnType<typeof useAreaDecision>
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        disabled={decision.isPending}
        onClick={() => decision.aprovar(area)}
        className={cn(SMALL_BUTTON, 'bg-emerald-600 text-white hover:bg-emerald-700')}
      >
        {decision.pendingFor(area.areaId, 'aprovada') ? (
          <Loader2 size={13} className="animate-spin" aria-hidden />
        ) : (
          <CheckCircle2 size={13} aria-hidden />
        )}
        Aprovar
      </button>
      <button
        type="button"
        disabled={decision.isPending}
        onClick={() => void decision.reprovar(area)}
        className={cn(
          SMALL_BUTTON,
          'bg-surface-container-lowest text-rose-700 ring-1 ring-rose-300 hover:bg-rose-50 dark:text-rose-200 dark:ring-rose-800/60 dark:hover:bg-rose-950/40',
        )}
      >
        {decision.pendingFor(area.areaId, 'negada') ? (
          <Loader2 size={13} className="animate-spin" aria-hidden />
        ) : (
          <XCircle size={13} aria-hidden />
        )}
        Reprovar
      </button>
    </div>
  )
}

/**
 * Faixa no topo da GMUD para quem responde por uma área pendente: o pedido de aprovação chega
 * por e-mail/sino e a decisão fica à vista, sem rolar até o cartão "Aprovações".
 */
export function GmudMyAreaApprovalBanner({
  protocol,
  areas,
  onChanged,
}: {
  protocol: number
  /** Já filtradas por `minhasAreasPendentes` (lib/gmudAreaDecision). */
  areas: GmudAreaApproval[]
  onChanged: () => void
}) {
  const decision = useAreaDecision(protocol, onChanged)
  if (areas.length === 0) return null
  return (
    <section
      aria-label="Sua aprovação"
      className="flex flex-col gap-2 rounded-lg bg-primary/10 px-4 py-3 ring-1 ring-primary/40 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
    >
      <p className="flex items-center gap-2 text-sm text-on-surface">
        <ShieldCheck size={16} className="shrink-0 text-on-surface-variant" aria-hidden />
        <span>
          Sua aprovação pela área{areas.length === 1 ? '' : 's'}{' '}
          <span className="font-semibold">{areas.map((a) => a.areaLabel).join(', ')}</span>
        </span>
      </p>
      <div className="flex flex-col gap-2">
        {areas.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-2">
            {areas.length > 1 ? <span className="text-xs font-semibold text-on-surface-variant">{a.areaLabel}</span> : null}
            <AreaDecisionButtons area={a} decision={decision} />
          </div>
        ))}
      </div>
    </section>
  )
}
