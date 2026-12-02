import type { GmudAreaApproval } from '@/features/gmud/api/gmudAreaApprovals'

/** Botão compacto das ações de aprovação da área (faixa do topo e cartão "Aprovações"). */
export const AREA_SMALL_BUTTON =
  'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60'

/** A GMUD ainda aceita decisão de área? Não se já foi negada (por área ou Comitê) ou encerrada. */
export function aceitaDecisaoDeArea(input: {
  closed: boolean
  statusAreas: string | null | undefined
  statusComite: string | null | undefined
}): boolean {
  return !input.closed && input.statusAreas !== 'negada' && input.statusComite !== 'negada'
}

/** Áreas pendentes pelas quais quem está vendo responde (e a GMUD ainda aceita decisão). */
export function minhasAreasPendentes(
  areas: GmudAreaApproval[],
  input: Parameters<typeof aceitaDecisaoDeArea>[0],
): GmudAreaApproval[] {
  if (!aceitaDecisaoDeArea(input)) return []
  return areas.filter((a) => a.status === 'pendente' && a.podeDecidir === true)
}
