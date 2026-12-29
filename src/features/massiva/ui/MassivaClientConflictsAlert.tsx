import { useState } from 'react'
import { ChevronDown, ChevronUp, Users } from 'lucide-react'
import { formatBrazilDateTimeShortDisplay } from '@/shared/lib/formatBrazilDisplayDate'
import { isReleaseReasonValid, MIN_RELEASE_REASON } from '@/features/massiva/lib/markReleasedOpening'
import type { MassivaClientConflicts } from '@/features/massiva/model/massivaClientConflicts'

const ORIGIN_LABEL = { massiva: 'Massiva', gmud: 'GMUD' } as const
const MAX_CLIENTS_SHOWN = 60

type Props = {
  conflicts: MassivaClientConflicts
  includeAnyway: boolean
  onIncludeAnywayChange: (value: boolean) => void
  disabled?: boolean
  /** A trava por splitter vai recusar a abertura: não dizer que dá para abrir. */
  openingBlocked?: boolean
  /** Há massiva aberta em splitter da seleção e ela pode ser liberada com relato. */
  splitterBusy?: boolean
  releaseReason?: string
  onReleaseReasonChange?: (value: string) => void
}

/**
 * Aviso de que parte da seleção já faz parte de OUTRO evento aberto. Os clientes não bloqueiam a abertura
 * (quem bloqueia é a trava por splitter, avisada em MassivaSplitterConflictsAlert), mas "incluir mesmo assim"
 * com um relato também libera o splitter ocupado por outra massiva. Por padrão esses clientes ficam de fora (não duplicam); a lista mostra quem são e de qual
 * evento, com a previsão de encerramento dele.
 */
export function MassivaClientConflictsAlert({
  conflicts,
  includeAnyway,
  onIncludeAnywayChange,
  disabled = false,
  openingBlocked = false,
  splitterBusy = false,
  releaseReason = '',
  onReleaseReasonChange,
}: Props) {
  const [expanded, setExpanded] = useState(false)
  const total = conflicts.contractIds.length
  const hasClients = total > 0 && conflicts.events.length > 0
  if (!hasClients && !splitterBusy) return null

  return (
    <div
      className="rounded-lg border border-amber-300/80 bg-amber-50 dark:border-amber-800/60 dark:bg-amber-950/40 px-4 py-3 text-amber-950 dark:text-amber-100"
      role="status"
    >
      <div className="flex items-start gap-3">
        <Users className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {!hasClients
              ? 'Há massiva aberta em splitter desta seleção'
              : total === 1
              ? '1 cliente já faz parte de outro evento aberto'
              : `${total} clientes já fazem parte de outro evento aberto`}
          </p>
          {hasClients ? (
          <>
          <p className="mt-1 text-sm leading-relaxed opacity-90">
            {includeAnyway
              ? 'Eles serão incluídos também nesta massiva (pode duplicar o aviso ao cliente).'
              : `Eles não vão junto nesta massiva: já estão sinalizados no outro evento.${openingBlocked ? '' : ' Isso não impede a abertura.'}`}
          </p>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline-offset-2 hover:underline"
            aria-expanded={expanded}
          >
            {expanded ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
            {expanded ? 'Esconder clientes' : 'Ver clientes'}
          </button>

          {expanded ? (
            <div className="mt-2 space-y-3">
              {conflicts.events.map((ev) => (
                <div key={`${ev.origin}-${ev.protocol}`} className="rounded-md border border-amber-300/60 dark:border-amber-800/50 bg-white/60 dark:bg-black/20 px-3 py-2">
                  <p className="text-xs font-semibold">
                    {ORIGIN_LABEL[ev.origin]} {ev.protocol}
                    {ev.title !== '' ? ` · ${ev.title}` : ''}
                  </p>
                  <p className="text-[11px] opacity-80">
                    {ev.clients.length} {ev.clients.length === 1 ? 'cliente' : 'clientes'} · previsão de encerramento{' '}
                    {formatBrazilDateTimeShortDisplay(ev.finishDate)}
                  </p>
                  <ul className="mt-1.5 max-h-40 space-y-0.5 overflow-y-auto font-mono text-[11px]">
                    {ev.clients.slice(0, MAX_CLIENTS_SHOWN).map((c) => (
                      <li key={c.contractId} className="flex justify-between gap-3">
                        <span className="truncate">{c.pppoe !== '' ? c.pppoe : '—'}</span>
                        <span className="shrink-0 opacity-70">contrato {c.contractId}</span>
                      </li>
                    ))}
                    {ev.clients.length > MAX_CLIENTS_SHOWN ? (
                      <li className="opacity-70">… e mais {ev.clients.length - MAX_CLIENTS_SHOWN}</li>
                    ) : null}
                  </ul>
                </div>
              ))}
            </div>
          ) : null}
          </>
          ) : null}

          <label className="mt-3 flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
              checked={includeAnyway}
              disabled={disabled}
              onChange={(e) => onIncludeAnywayChange(e.target.checked)}
            />
            <span>
              Incluir estes clientes mesmo assim.{' '}
              <span className="opacity-80">
                Use só se o outro evento já acabou, foi esquecido aberto ou é outra falha. Também libera o splitter que
                já tem massiva aberta, com relato.
              </span>
            </span>
          </label>

          {includeAnyway && splitterBusy ? (
            <div className="mt-2">
              <label className="block text-xs font-semibold" htmlFor="massiva-release-reason">
                Relato da liberação (obrigatório)
              </label>
              <textarea
                id="massiva-release-reason"
                value={releaseReason}
                onChange={(e) => onReleaseReasonChange?.(e.target.value)}
                disabled={disabled}
                rows={2}
                maxLength={500}
                className="mt-1 w-full rounded-md border border-amber-300/70 bg-surface-container-lowest px-2 py-1.5 text-xs text-on-surface"
              />
              <p className="mt-1 text-[11px] opacity-80">
                {isReleaseReasonValid(releaseReason)
                  ? 'A massiva será marcada como [LIBERADA] e o relato vai na descrição do protocolo.'
                  : `Escreva pelo menos ${MIN_RELEASE_REASON} caracteres para liberar a abertura.`}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
