import { useMutation } from '@tanstack/react-query'
import { CheckCircle2, Clock, Loader2, ShieldCheck, XCircle } from 'lucide-react'
import { overrideAreaApproval, type GmudAreaApproval, type GmudAreasStatus } from '@/features/gmud/api/gmudAreaApprovals'
import { CardTitle } from '@/features/gmud/ui/detail/GmudDetailCards'
import { AreaDecisionButtons } from '@/features/gmud/ui/detail/GmudAreaDecision'
import { CARD as DETAIL_CARD } from '@/features/gmud/ui/indicators/indicatorTheme'
import { gmudConfirm } from '@/features/gmud/lib/gmudConfirm'
import { cn } from '@/shared/lib/utils'
import { showGmudError } from '@/features/gmud/lib/gmudFeedback'
import { describeAreasSummary } from '@/features/gmud/lib/gmudApprovalText'
import { AREA_SMALL_BUTTON as SMALL_BUTTON, aceitaDecisaoDeArea } from '@/features/gmud/lib/gmudAreaDecision'
import { useAreaDecision } from '@/features/gmud/hooks/useAreaDecision'

const STATUS_STYLE: Record<GmudAreaApproval['status'], { label: string; cls: string; Icon: typeof Clock }> = {
  pendente: {
    label: 'Pendente',
    cls: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-800/50',
    Icon: Clock,
  },
  aprovada: {
    label: 'Aprovada',
    cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-800/50',
    Icon: CheckCircle2,
  },
  negada: {
    label: 'Reprovada',
    cls: 'bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:ring-rose-800/50',
    Icon: XCircle,
  },
}

function formatWhen(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''
}

export function GmudAreaApprovalsCard({
  protocol,
  areas,
  statusAreas,
  statusComite,
  committee,
  closed,
  canOverride,
  onChanged,
}: {
  protocol: number
  areas: GmudAreaApproval[]
  statusAreas: GmudAreasStatus
  statusComite?: string | null
  /** Quando informado, o Comitê aparece como a primeira linha do cartão. */
  committee?: { decididoEm: string | null; aprovadoPor: string | null } | null
  /** Protocolo já encerrado no Elleven: ninguém mais precisa decidir. */
  closed?: boolean
  /** Comitê ou admin: pode aprovar em nome de uma área. */
  canOverride: boolean
  onChanged: () => void
}) {
  const override = useMutation({
    onError: (error) => showGmudError(error, 'Não foi possível aprovar em nome da área'),
    mutationFn: (areaId: number) => overrideAreaApproval(protocol, areaId),
    onSuccess: onChanged,
  })

  // Quem responde pela área decide aqui mesmo (antes era um link público por e-mail).
  const decision = useAreaDecision(protocol, onChanged)

  const showAreas = areas.length > 0 && statusAreas !== 'nao_aplicavel'
  if (!showAreas && !committee) return null
  const comiteKey = (statusComite ?? 'pendente') as 'pendente' | 'aprovada' | 'negada'
  const comiteStyle = STATUS_STYLE[comiteKey] ?? STATUS_STYLE.pendente
  // GMUD já negada (por área ou Comitê) ou encerrada: ninguém mais decide.
  const aceitaDecisao = aceitaDecisaoDeArea({ closed: Boolean(closed), statusAreas, statusComite })
  const busy = decision.isPending || override.isPending

  return (
    <section className={cn(DETAIL_CARD, 'space-y-3 p-4')}>
      <CardTitle icon={<ShieldCheck size={16} />}>Aprovações</CardTitle>
      {showAreas ? (
        <p className="text-xs text-on-surface-variant">
          {describeAreasSummary({ statusAreas: statusAreas as 'pendente' | 'aprovada' | 'negada', statusComite, closed: Boolean(closed) })}
        </p>
      ) : (
        <p className="text-xs text-on-surface-variant">Só o Comitê decide esta GMUD.</p>
      )}

      <ul className="divide-y divide-neutral-200/70 dark:divide-white/10">
        {committee ? (
          <li className="space-y-1 py-2.5 first:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-on-surface">Comitê</p>
              <span className={cn('inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold ring-1', comiteStyle.cls)}>
                <comiteStyle.Icon size={11} aria-hidden />{' '}
                {comiteKey === 'pendente' && closed ? 'Sem decisão' : comiteKey === 'negada' ? 'Negada' : comiteStyle.label}
              </span>
            </div>
            {committee.decididoEm ? (
              <p className="text-xs text-on-surface-variant">
                {committee.aprovadoPor ?? 'Responsável'} · {formatWhen(committee.decididoEm)}
              </p>
            ) : null}
          </li>
        ) : null}
        {(showAreas ? areas : []).map((a) => {
          const st = STATUS_STYLE[a.status]
          const pendente = a.status === 'pendente'
          const minhaVez = pendente && aceitaDecisao && a.podeDecidir === true
          return (
            <li
              key={a.id}
              className={cn('space-y-1.5 py-2.5 first:pt-0 last:pb-0', minhaVez && 'rounded-md bg-primary/10 px-2.5 first:pt-2.5 last:pb-2.5')}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-on-surface">{a.areaLabel}</p>
                <span className={cn('inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold ring-1', st.cls)}>
                  <st.Icon size={11} aria-hidden /> {pendente && closed ? 'Sem decisão' : st.label}
                </span>
              </div>
              {pendente && !closed ? (
                <p className="text-xs text-on-surface-variant">
                  {minhaVez ? 'Você responde por esta área. ' : ''}
                  Aguardando uma de {a.pessoas.length} pessoa{a.pessoas.length === 1 ? '' : 's'}:{' '}
                  {a.pessoas.map((p) => p.nome).join(', ')}
                </p>
              ) : pendente ? null : (
                <p className="text-xs text-on-surface-variant">
                  {a.decidedByName ?? 'Responsável'} · {formatWhen(a.decidedAt)}
                  {a.motivo ? ` — ${a.motivo}` : ''}
                </p>
              )}
              {minhaVez ? (
                <div className="pt-0.5">
                  <AreaDecisionButtons area={a} decision={decision} />
                </div>
              ) : null}
              {pendente && aceitaDecisao && canOverride && !minhaVez ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void gmudConfirm({
                      titulo: `Aprovar em nome da área "${a.areaLabel}"?`,
                      mensagem: 'Isso fica registrado na linha do tempo.',
                      confirmar: 'Aprovar',
                      cancelar: 'Voltar',
                    }).then(({ confirmado }) => {
                      if (confirmado) override.mutate(a.areaId)
                    })
                  }}
                  className={cn(SMALL_BUTTON, 'text-on-surface ring-1 ring-neutral-200/70 hover:bg-surface-container-low dark:ring-white/10')}
                >
                  {override.isPending && override.variables === a.areaId ? (
                    <Loader2 size={12} className="animate-spin" aria-hidden />
                  ) : (
                    <ShieldCheck size={12} aria-hidden />
                  )}
                  Aprovar em nome da área
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
