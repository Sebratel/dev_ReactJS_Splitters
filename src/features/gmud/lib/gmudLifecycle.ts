import { isGmudDisponivel, type GmudListItem } from '@/features/gmud/model/gmud'

/**
 * Regras de ciclo de vida da GMUD para habilitar/esconder as ações da tela.
 *
 * - **Avaliar** (decisão do Comitê) é um ato ÚNICO: aparece só enquanto o Comitê não decidiu
 *   (pendente) e o protocolo está aberto. Depois de Aprovada/Negada, some.
 * - **Concluir** só faz sentido numa GMUD aprovada e com protocolo aberto.
 * - **Cancelar** vale para qualquer GMUD com protocolo aberto (até pendente).
 * - **Encerrada** (terminal) = concluída, negada, cancelada ou já fechada no Elleven/Voalle.
 */

/** O Comitê já decidiu (aprovou ou negou) — não dá pra reavaliar. */
export function gmudComiteDecidido(g: Pick<GmudListItem, 'extra'>): boolean {
  const s = g.extra?.statusComite
  return s === 'aprovada' || s === 'negada'
}

/** Cancelada: pelo plataforma/Elleven ou já cancelada no Voalle (o status do protocolo traz "cancel"). */
export function gmudCancelada(g: Pick<GmudListItem, 'extra'> & { status?: string | null }): boolean {
  return g.extra?.ellevenEncerradoStatus === 'cancelada' || /cancel/i.test(g.status ?? '')
}

/** Protocolo encerrado/terminal (concluída, negada, cancelada ou fechado no Elleven/Voalle). */
export function gmudEncerrada(g: Pick<GmudListItem, 'extra' | 'conclusionDate'> & { status?: string | null }): boolean {
  const e = g.extra
  return (
    gmudCancelada(g) ||
    Boolean(e?.ellevenEncerradoEm) ||
    e?.statusExec === 'concluida' ||
    e?.statusComite === 'negada' ||
    e?.ellevenEncerradoStatus === 'cancelada' ||
    Boolean(g.conclusionDate)
  )
}

/** Mostra o botão "Avaliar": GMUD da plataforma, Comitê ainda pendente e protocolo aberto. */
export function gmudPodeAvaliar(g: Pick<GmudListItem, 'extra' | 'conclusionDate'> & { status?: string | null }): boolean {
  return g.extra != null && !gmudComiteDecidido(g) && !gmudEncerrada(g)
}

/** Mostra o botão "Editar": GMUD da plataforma, Comitê ainda sem decidir e protocolo aberto. */
export function gmudPodeEditar(g: Pick<GmudListItem, 'extra' | 'conclusionDate'>): boolean {
  return g.extra != null && !gmudComiteDecidido(g) && !gmudEncerrada(g)
}

/** Mostra o botão "Concluir": aprovada pelo Comitê e pelas áreas, e protocolo aberto. */
export function gmudPodeConcluir(g: Pick<GmudListItem, 'extra' | 'conclusionDate'> & { status?: string | null }): boolean {
  return isGmudDisponivel(g.extra?.statusComite, g.extra?.statusAreas) && !gmudEncerrada(g)
}

/** Mostra o botão "Cancelar": GMUD da plataforma com protocolo aberto (inclusive pendente). */
export function gmudPodeCancelar(g: Pick<GmudListItem, 'extra' | 'conclusionDate'> & { status?: string | null }): boolean {
  return g.extra != null && !gmudEncerrada(g)
}

/** O AUTOR só cancela antes da execução começar; em execução, só o Comitê (ou quem aprova) cancela. */
export function gmudAutorPodeCancelar(g: Pick<GmudListItem, 'extra' | 'conclusionDate'> & { status?: string | null }): boolean {
  return gmudPodeCancelar(g) && g.extra?.statusExec !== 'em_execucao'
}

/** Rótulo do motivo de encerramento, quando houver. */
export function gmudEncerramentoLabel(g: Pick<GmudListItem, 'extra'>): string | null {
  switch (g.extra?.ellevenEncerradoStatus) {
    case 'concluida':
      return 'Concluída'
    case 'negada':
      return 'Negada'
    case 'cancelada':
      return 'Cancelada'
    default:
      return null
  }
}

/** O e-mail é de quem abriu a GMUD ou do solicitante — esse autor pode cancelar a própria GMUD. */
export function gmudEhAutor(
  request: { createdByEmail?: string | null; solicitanteEmail?: string | null } | null | undefined,
  email: string | null | undefined,
): boolean {
  const quem = (email ?? '').trim().toLowerCase()
  if (quem === '' || !request) return false
  return (
    (request.createdByEmail ?? '').trim().toLowerCase() === quem ||
    (request.solicitanteEmail ?? '').trim().toLowerCase() === quem
  )
}
