import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { fetchGmudDetail } from '@/features/gmud/api/gmudDetail'
import { formFromGmudRequest } from '@/features/gmud/model/gmudEdicao'
import { GmudNewScreen } from '@/features/gmud/ui/GmudNewScreen'
import { useIsGmudCommitteeMember } from '@/features/gmud/hooks/useGmudCommittee'
import { useAccessAuthStore } from '@/features/access/store/accessAuthStore'
import { gmudEhAutor } from '@/features/gmud/lib/gmudLifecycle'
import { cn } from '@/shared/lib/utils'

const AVISO = 'mx-auto max-w-xl rounded-2xl border border-neutral-200/90 bg-surface-container-lowest p-8 text-center text-sm dark:border-white/10'

/** Edita uma GMUD já registrada, enquanto o Comitê não decidiu. A regra final é conferida também no servidor. */
export function GmudEditScreen() {
  const { protocol: raw } = useParams()
  const protocol = Number.parseInt(String(raw ?? ''), 10)
  const valido = Number.isFinite(protocol) && protocol > 0
  const canApprove = useAccessAuthStore((s) => s.hasPermission('canApproveGmud'))
  const isAdmin = useAccessAuthStore((s) => s.hasPermission('isAdmin'))
  const email = useAccessAuthStore((s) => s.profile?.email)
  const isCommitteeMember = useIsGmudCommitteeMember()

  const query = useQuery({
    queryKey: ['gmud', 'detail', protocol],
    queryFn: () => fetchGmudDetail(protocol),
    enabled: valido,
    refetchOnMount: 'always',
  })
  const d = query.data
  const inicial = useMemo(() => (d?.request ? formFromGmudRequest(d.request) : null), [d?.request])

  if (!valido) return <div className={cn(AVISO)}>Protocolo inválido.</div>
  if (query.isLoading) {
    return (
      <div className={cn(AVISO, 'flex items-center justify-center gap-2')}>
        <Loader2 className="size-4 animate-spin" aria-hidden /> Carregando a GMUD…
      </div>
    )
  }
  if (query.isError || !d) return <div className={cn(AVISO)}>Não foi possível carregar a GMUD {protocol}.</div>

  const voltar = (
    <Link to={`/gmud/${protocol}`} className="mt-3 inline-block font-semibold text-primary underline-offset-2 hover:underline">
      Voltar à GMUD
    </Link>
  )
  if (!d.request || !inicial) {
    return (
      <div className={AVISO}>
        Esta GMUD não foi aberta pela plataforma, então não pode ser editada aqui.
        <div>{voltar}</div>
      </div>
    )
  }
  if (!(canApprove || isAdmin || isCommitteeMember || gmudEhAutor(d.request, email))) {
    return (
      <div className={AVISO}>
        Somente o autor da GMUD ou o Comitê podem editá-la.
        <div>{voltar}</div>
      </div>
    )
  }
  const fechada = Boolean(d.request.ellevenEncerradoEm || d.voalle.conclusionDate)
  if (fechada || d.request.statusComite !== 'pendente') {
    return (
      <div className={AVISO}>
        {fechada ? 'A GMUD já foi encerrada' : 'O Comitê já decidiu esta GMUD'}, então ela não pode mais ser editada.
        <div>{voltar}</div>
      </div>
    )
  }

  return (
    <GmudNewScreen
      key={protocol}
      edicao={{
        protocol,
        inicial,
        assignmentId: d.request.assignmentId ?? d.voalle.assignmentId ?? null,
        incidentStatusId: d.voalle.statusId,
      }}
    />
  )
}
