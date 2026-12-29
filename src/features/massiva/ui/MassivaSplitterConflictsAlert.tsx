import { Ban } from 'lucide-react'
import type { MassivaSplitterConflicts } from '@/features/massiva/api/massivaSplitterGuard'

const MAX_SPLITTERS_SHOWN = 12

type Props = {
  conflicts: MassivaSplitterConflicts
  labelByCode: ReadonlyMap<string, string>
  /** O operador marcou "incluir mesmo assim" e escreveu o relato. */
  released?: boolean
}

/** Avisa, antes do clique, que a abertura será recusada e o que tirar da seleção para liberar. */
export function MassivaSplitterConflictsAlert({ conflicts, labelByCode, released = false }: Props) {
  const { massivas, gmuds, canOverride } = conflicts
  if (massivas.length === 0 && gmuds.length === 0) return null

  return (
    <div
      className="rounded-lg border border-red-300/80 bg-red-50 dark:border-red-800/60 dark:bg-red-950/40 px-4 py-3 text-red-950 dark:text-red-100"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm font-semibold">
            {released ? 'Abertura liberada com relato' : 'A abertura desta massiva será bloqueada'}
          </p>

          {massivas.map((m) => {
            const names = m.splitterCodes.map((code) => labelByCode.get(code) ?? code)
            const hidden = names.length - MAX_SPLITTERS_SHOWN
            return (
              <div key={m.protocol} className="text-sm leading-relaxed">
                <p>
                  Já existe a massiva <span className="font-mono font-semibold">{m.protocol}</span>
                  {m.title !== '' ? ` (${m.title})` : ''} aberta em:
                </p>
                <p className="break-words font-mono text-xs opacity-90">
                  {names.slice(0, MAX_SPLITTERS_SHOWN).join(', ')}
                  {hidden > 0 ? ` … e mais ${hidden}` : ''}
                </p>
              </div>
            )
          })}

          {gmuds.map((g) => (
            <p key={g.protocol} className="text-sm leading-relaxed">
              GMUD <span className="font-mono font-semibold">{g.protocol}</span>
              {g.title !== '' ? ` (${g.title})` : ''} em execução no mesmo site
              {g.popSite !== '' ? `: ${g.popSite}` : ''}.
            </p>
          ))}

          <p className={released ? 'hidden' : 'text-xs opacity-90'}>
            {massivas.length > 0
              ? gmuds.length === 0
                ? 'Para abrir, tire esses splitters da seleção, finalize a massiva aberta neles ou marque "Incluir estes clientes mesmo assim" e escreva o relato.'
                : 'Para abrir, tire esses splitters da seleção ou finalize a massiva que já está aberta neles.'
              : 'Aguarde o fim da GMUD para abrir.'}
            {massivas.length > 0 && gmuds.length > 0 ? ' Também é preciso aguardar o fim da GMUD.' : ''}
            {canOverride
              ? ' Como administrador, você também pode clicar em "Abrir massiva" e justificar a exceção.'
              : ''}
          </p>
        </div>
      </div>
    </div>
  )
}
