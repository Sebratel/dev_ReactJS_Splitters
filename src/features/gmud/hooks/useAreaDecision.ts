import { useMutation } from '@tanstack/react-query'
import { decideAreaApproval, type GmudAreaApproval } from '@/features/gmud/api/gmudAreaApprovals'
import { gmudConfirm } from '@/features/gmud/lib/gmudConfirm'
import { showGmudError } from '@/features/gmud/lib/gmudFeedback'
import { showFeedbackDialog } from '@/shared/store/feedbackDialogStore'

type Decision = { areaId: number; decision: 'aprovada' | 'negada'; motivo?: string }

/**
 * Decisão da área dentro da GMUD (faixa do topo e cartão "Aprovações"). Aprovar é um clique;
 * reprovar pede o motivo, porque nega a GMUD e cancela o protocolo no Elleven.
 */
export function useAreaDecision(protocol: number, onChanged: () => void) {
  const mutation = useMutation({
    onError: (error) => showGmudError(error, 'Não foi possível registrar a decisão da área'),
    mutationFn: ({ areaId, decision, motivo }: Decision) => decideAreaApproval(protocol, areaId, { decision, motivo }),
    onSuccess: (outcome) => {
      if (outcome.decision === 'negada' && outcome.canceladoNoElleven === false) {
        showFeedbackDialog({
          variant: 'warning',
          title: 'GMUD reprovada',
          message: `A reprovação foi registrada, mas o protocolo ${protocol} não foi cancelado no Elleven. Cancele por lá ou avise o Comitê.`,
        })
      }
      onChanged()
    },
  })

  const aprovar = (area: Pick<GmudAreaApproval, 'areaId'>) => mutation.mutate({ areaId: area.areaId, decision: 'aprovada' })

  const reprovar = async (area: Pick<GmudAreaApproval, 'areaId' | 'areaLabel'>) => {
    const { confirmado, texto } = await gmudConfirm({
      titulo: `Reprovar pela área "${area.areaLabel}"?`,
      mensagem: `A GMUD fica negada e o protocolo ${protocol} é cancelado no Elleven.`,
      confirmar: 'Reprovar',
      cancelar: 'Voltar',
      tom: 'destrutivo',
      campoTexto: { rotulo: 'Motivo da reprovação', placeholder: 'Obrigatório', obrigatorio: true },
    })
    if (confirmado) mutation.mutate({ areaId: area.areaId, decision: 'negada', motivo: texto.trim() })
  }

  /** Qual botão mostra o carregando (área + decisão em andamento). */
  const pendingFor = (areaId: number, decision: 'aprovada' | 'negada') =>
    mutation.isPending && mutation.variables?.areaId === areaId && mutation.variables?.decision === decision

  return { aprovar, reprovar, pendingFor, isPending: mutation.isPending }
}
