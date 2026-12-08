import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, CalendarClock, CheckCircle2, ClipboardList, Gavel, Link2, ListTree, Maximize2, MessageSquarePlus, Pencil } from 'lucide-react'
import { AppPageHeader } from '@/shared/ui/AppPageHeader'
import { useAccessAuthStore } from '@/features/access/store/accessAuthStore'
import { fetchGmudDetail, type GmudDetail } from '@/features/gmud/api/gmudDetail'
import type { GmudAgendaItem } from '@/features/gmud/api/gmudAgenda'
import type { GmudListItem } from '@/features/gmud/model/gmud'
import { gmudDisplayTitle } from '@/features/gmud/lib/gmudTitle'
import { htmlToPlainText } from '@/features/gmud/lib/gmudText'
import { gmudDeadline } from '@/features/gmud/lib/gmudDeadline'
import { buildGmudTimeline } from '@/features/gmud/lib/gmudTimeline'
import { GmudApprovalModal } from '@/features/gmud/ui/GmudApprovalModal'
import { GmudLinksModal } from '@/features/gmud/ui/GmudLinksModal'
import { GmudRescheduleModal } from '@/features/gmud/ui/GmudRescheduleModal'
import { GmudLinkedMassivasCard, GmudScopeCard, GmudTimelineCard, GmudWindowHistoryCard } from '@/features/gmud/ui/detail/GmudDetailCards'
import { GmudDetailSummary } from '@/features/gmud/ui/detail/GmudDetailSummary'
import { GmudAreaApprovalsCard } from '@/features/gmud/ui/detail/GmudAreaApprovalsCard'
import { GmudMyAreaApprovalBanner } from '@/features/gmud/ui/detail/GmudAreaDecision'
import { minhasAreasPendentes } from '@/features/gmud/lib/gmudAreaDecision'
import { GmudStatusTrail } from '@/features/gmud/ui/detail/GmudStatusTrail'
import { buildStatusTrail, closedPendingNotice } from '@/features/gmud/lib/gmudStatusTrail'
import { formatBrazilDateTimeShortDisplay } from '@/shared/lib/formatBrazilDisplayDate'
import { GmudClientImpactCard } from '@/features/gmud/ui/detail/GmudClientImpactCard'
import { GmudAttachmentsSection } from '@/features/gmud/ui/GmudAttachmentsSection'
import { GmudFlowchartSection } from '@/features/gmud/ui/GmudFlowchartSection'
import { GmudPresentationModal } from '@/features/gmud/ui/GmudPresentation'
import { fetchGmudAttachments } from '@/features/gmud/api/gmudAttachments'
import { podeApresentar } from '@/features/gmud/lib/gmudApresentacao'
import { fetchGmudFlowchart } from '@/features/gmud/api/gmudFlowchart'
import { GmudRedeExternaImpactoCard, GmudSistemasExternosCard, GmudSistemasInternosCard } from '@/features/gmud/ui/detail/GmudCategoryDataCards'
import type { GmudRedeExternaImpactoData, GmudSistemasExternosData, GmudSistemasInternosData } from '@/features/gmud/model/gmudForm'
import { buildGmudCloseDescription, closeGmudInElleven } from '@/features/gmud/api/closeGmudInElleven'
import { updateGmudApproval } from '@/features/gmud/api/updateGmudApproval'
import { gmudAutorPodeCancelar, gmudEhAutor, gmudEncerrada, gmudPodeAvaliar, gmudPodeCancelar, gmudPodeConcluir, gmudPodeEditar } from '@/features/gmud/lib/gmudLifecycle'
import { useIsGmudCommitteeMember } from '@/features/gmud/hooks/useGmudCommittee'
import { isGmudDisponivel } from '@/features/gmud/model/gmud'
import { GmudReportModal } from '@/features/gmud/ui/GmudReportModal'
import { GmudEllevenStatusAlert } from '@/features/gmud/ui/GmudEllevenStatusAlert'
import { CARD } from '@/features/gmud/ui/indicators/indicatorTheme'
import { gmudConfirm } from '@/features/gmud/lib/gmudConfirm'
import { cn } from '@/shared/lib/utils'
import { showGmudError } from '@/features/gmud/lib/gmudFeedback'

/** Adapta o detalhe ao formato que os modais existentes (avaliar/vincular) já usam. */
function toListItem(d: GmudDetail): GmudListItem {
  const r = d.request
  const assignmentId = r?.assignmentId ?? d.voalle.assignmentId ?? null
  return {
    protocol: d.voalle.protocol,
    assignmentId,
    title: d.voalle.title,
    description: d.voalle.description,
    openedAt: d.voalle.openedAt,
    slaDate: d.voalle.slaDate,
    conclusionDate: d.voalle.conclusionDate,
    status: d.voalle.status,
    statusId: d.voalle.statusId,
    requester: d.voalle.requester,
    requesterEmail: d.voalle.requesterEmail,
    massivaLinksCount: d.links.length,
    extra: r
      ? {
          assignmentId,
          tipo: r.tipo,
          assunto: r.assunto,
          categoria: r.categoria,
          popSite: r.popSite,
          impactoParada: r.impactoParada,
          comunicaCliente: r.comunicaCliente,
          valorInvestido: r.valorInvestido ?? null,
          statusComite: r.statusComite,
          statusExec: r.statusExec,
          rnc: r.rnc,
          dataCab: r.dataCab,
          ambienteAfetado: r.ambienteAfetado,
          ellevenEncerradoEm: r.ellevenEncerradoEm,
          ellevenEncerradoStatus: r.ellevenEncerradoStatus,
        }
      : null,
  }
}

function toAgendaItem(d: GmudDetail): GmudAgendaItem | null {
  const r = d.request
  if (!r?.dataInicio || !r.horaInicio) return null
  return {
    voalleProtocol: d.voalle.protocol,
    assignmentId: r.assignmentId ?? d.voalle.assignmentId,
    titulo: r.titulo,
    tipo: r.tipo,
    assunto: r.assunto,
    popSite: r.popSite,
    statusExec: r.statusExec,
    ellevenEncerradoEm: r.ellevenEncerradoEm,
    ellevenStatusId: d.voalle.statusId,
    ellevenStatus: d.voalle.status,
    dataInicio: r.dataInicio,
    horaInicio: r.horaInicio,
    dataFim: r.dataFim || r.dataInicio,
    horaFim: r.horaFim || r.horaInicio,
  }
}

const ACTION =
  'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ring-1 transition disabled:cursor-not-allowed disabled:opacity-40'

export function GmudDetailScreen() {
  const { protocol: raw } = useParams()
  const protocol = Number.parseInt(String(raw ?? ''), 10)
  const canApprove = useAccessAuthStore((s) => s.hasPermission('canApproveGmud'))
  // Decidir (avaliar/override) é do Comitê: quem está na lista de membros (Configurações) ou admin.
  const isCommitteeMember = useIsGmudCommitteeMember()
  const [modal, setModal] = useState<'approve' | 'links' | 'reschedule' | 'report' | null>(null)
  const [presenting, setPresenting] = useState(false)

  const query = useQuery({
    queryKey: ['gmud', 'detail', protocol],
    queryFn: () => fetchGmudDetail(protocol),
    enabled: Number.isFinite(protocol) && protocol > 0,
    refetchOnMount: 'always',
  })

  // Cancelar/concluir/aprovar/reagendar muda a GMUD em vários lugares: invalida tudo de GMUD (detalhe,
  // lista, agenda, fila e contador) para a lista não mostrar o status antigo ao voltar.
  const queryClient = useQueryClient()
  const refreshGmud = () => {
    void queryClient.invalidateQueries({ queryKey: ['gmud'] })
  }

  // Cache compartilhado com GmudFlowchartSection — sem requisição dupla
  const flowchartQuery = useQuery({
    queryKey: ['gmud', 'flowchart', protocol],
    queryFn: () => fetchGmudFlowchart(protocol),
    staleTime: 30_000,
    enabled: Number.isFinite(protocol) && protocol > 0,
  })
  const flowchart = flowchartQuery.data ?? null
  // Anexos (mesmo cache da seção de anexos e da apresentação): a apresentação abre com fluxograma OU anexo.
  const attachmentsQuery = useQuery({
    queryKey: ['gmud', 'attachments', protocol],
    queryFn: () => fetchGmudAttachments(protocol),
    staleTime: 60_000,
    enabled: Number.isFinite(protocol) && protocol > 0,
  })
  const apresentavel = podeApresentar(flowchart?.mermaidSource, attachmentsQuery.data?.length ?? 0)
  const d = query.data
  const timeline = useMemo(
    () =>
      d
        ? buildGmudTimeline({
            openedAt: d.voalle.openedAt,
            conclusionDate: d.voalle.conclusionDate,
            voalleStatus: d.voalle.status,
            events: d.events,
          })
        : [],
    [d],
  )

  const profile = useAccessAuthStore((s) => s.profile)
  const currentUser = profile?.displayName || profile?.email || ''

  // Concluir (encerra no Elleven, status 4) ou Cancelar (status 8). Ambos exigem confirmação
  // e marcam o encerramento no nosso banco — o que torna a GMUD terminal (some os botões).
  const closeMutation = useMutation({
    onError: (error) => showGmudError(error, 'Não foi possível encerrar a GMUD'),
    mutationFn: async (mode: 'concluida' | 'cancelada') => {
      const data = query.data
      if (!data) return { aborted: true }
      const assignmentId = data.request?.assignmentId ?? data.voalle.assignmentId ?? null
      const verbo = mode === 'concluida' ? 'CONCLUIR' : 'CANCELAR'
      const efeito = mode === 'concluida' ? 'ENCERRAR' : 'CANCELAR'
      // Confirmação em pop-up da plataforma (desistir = não faz nada). Com o atendimento identificado, dá para
      // escrever um relato opcional, que vai junto no encerramento do protocolo no Elleven.
      const concluir = mode === 'concluida'
      const { confirmado, texto: nota } = await gmudConfirm({
        titulo: concluir ? 'Concluir esta GMUD?' : 'Cancelar esta GMUD?',
        mensagem:
          assignmentId != null
            ? `${verbo} esta GMUD vai ${efeito} o protocolo ${protocol} no Elleven.`
            : `Não identifiquei o atendimento no Elleven (assignmentId) do protocolo ${protocol}. ` +
              `A GMUD será marcada como ${mode}, mas encerre o protocolo manualmente no Elleven.`,
        confirmar: concluir ? 'Concluir GMUD' : 'Cancelar GMUD',
        cancelar: 'Voltar',
        tom: concluir ? 'neutro' : 'destrutivo',
        campoTexto:
          assignmentId != null ? { rotulo: 'Relato (opcional)', ajuda: 'Vai junto no protocolo. Pode deixar em branco.' } : undefined,
      })
      if (!confirmado) return { aborted: true }
      if (assignmentId != null) {
        const base = buildGmudCloseDescription(mode, currentUser)
        const description = nota.trim() !== '' ? `${base}\n${nota.trim()}` : base
        await closeGmudInElleven({ assignmentId, mode, description })
      }
      await updateGmudApproval({
        voalleProtocol: protocol,
        ...(mode === 'concluida' ? { statusExec: 'concluida' as const } : {}),
        ellevenEncerrado: { status: mode },
      })
      return { aborted: false }
    },
    onSuccess: (r) => {
      if (!r?.aborted) refreshGmud()
    },
  })

  if (!Number.isFinite(protocol) || protocol <= 0) {
    return <div className={cn(CARD, 'mx-auto max-w-xl p-8 text-center text-sm')}>Protocolo inválido.</div>
  }

  const title = d ? (d.request?.titulo || gmudDisplayTitle({ title: d.voalle.title, protocol, requester: d.voalle.requester, descriptionText: htmlToPlainText(d.voalle.description) })) : `GMUD ${protocol}`
  const listItem = d ? toListItem(d) : null
  const agendaItem = d ? toAgendaItem(d) : null
  const approved = isGmudDisponivel(d?.request?.statusComite, d?.request?.statusAreas)
  const closed = Boolean(d?.request?.ellevenEncerradoEm || d?.voalle.conclusionDate)
  const statusAreas = d?.request?.statusAreas ?? 'nao_aplicavel'
  const aguardandoAreas = statusAreas === 'pendente'
  const trailSteps = d?.request
    ? buildStatusTrail({
        tipo: d.request.tipo,
        statusAreas: d.request.statusAreas,
        statusComite: d.request.statusComite,
        statusExec: d.request.statusExec,
        closed,
        encerradaStatus: d.request.ellevenEncerradoStatus,
        createdLabel: d.request.createdAt ? formatBrazilDateTimeShortDisplay(d.request.createdAt, '').slice(0, 5) : '',
        windowLabel: d.request.dataInicio
          ? `${d.request.dataInicio.split('-').reverse().slice(0, 2).join('/')}${d.request.horaInicio ? ` ${d.request.horaInicio}` : ''}`
          : '',
      })
    : null
  const trailNotice = d?.request
    ? closedPendingNotice({
        closed,
        statusComite: d.request.statusComite,
        statusAreas: d.request.statusAreas,
        encerradaStatus: d.request.ellevenEncerradoStatus,
        closedAtLabel: formatBrazilDateTimeShortDisplay(d.request.ellevenEncerradoEm ?? d.voalle.conclusionDate, '').slice(0, 10),
      })
    : null

  return (
    <div className="mx-auto min-w-0 max-w-[1480px] space-y-4">
      <AppPageHeader
        badge={`GMUD ${protocol}`}
        title={title}
        description={d ? `${d.voalle.requester || 'Solicitante não informado'} · ${d.request ? 'Aberta pela plataforma' : 'Legado (Voalle)'}` : 'Carregando…'}
        icon={ClipboardList}
        primaryAction={{ to: '/gmud', label: 'Voltar às GMUDs' }}
      />

      {query.isLoading ? (
        <div className={cn(CARD, 'p-10 text-center text-sm text-on-surface-variant')}>Carregando a GMUD…</div>
      ) : query.isError || !d || !listItem ? (
        <div className={cn(CARD, 'p-8 text-center text-sm font-semibold text-red-600 dark:text-red-300')}>
          {query.error instanceof Error ? query.error.message : 'Falha ao carregar a GMUD.'}
        </div>
      ) : (
        <div className="gmud-fade space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {isCommitteeMember && gmudPodeAvaliar(listItem) ? (
              <button
                type="button"
                onClick={() => setModal('approve')}
                title={aguardandoAreas ? 'Aprovando pelo Comitê, as áreas que ainda não responderam são aprovadas junto.' : undefined}
                className={cn(ACTION, 'bg-primary text-neutral-900 ring-primary hover:bg-primary/90 disabled:opacity-50')}
              >
                <Gavel size={14} /> Avaliar
              </button>
            ) : null}
            {(canApprove || isCommitteeMember || gmudEhAutor(d?.request, profile?.email)) && gmudPodeEditar(listItem) ? (
              <Link
                to={`/gmud/${protocol}/editar`}
                title="Ajusta os dados da GMUD enquanto o Comitê não decidiu"
                className={cn(ACTION, 'text-on-surface ring-neutral-200/70 hover:bg-surface-container-low dark:ring-white/10')}
              >
                <Pencil size={14} /> Editar
              </Link>
            ) : null}
            {canApprove && gmudPodeConcluir(listItem) ? (
              <button
                type="button"
                onClick={() => closeMutation.mutate('concluida')}
                disabled={closeMutation.isPending}
                className={cn(ACTION, 'bg-emerald-600 text-white ring-emerald-600 hover:bg-emerald-700 disabled:opacity-60')}
              >
                <CheckCircle2 size={14} /> Concluir GMUD
              </button>
            ) : null}
            {((canApprove || isCommitteeMember) && gmudPodeCancelar(listItem)) ||
            (gmudEhAutor(d?.request, profile?.email) && gmudAutorPodeCancelar(listItem)) ? (
              <button
                type="button"
                onClick={() => closeMutation.mutate('cancelada')}
                disabled={closeMutation.isPending}
                title="Cancela a mudança e encerra o protocolo no Elleven"
                className={cn(ACTION, 'text-rose-700 ring-rose-300 hover:bg-rose-50 dark:text-rose-200 dark:ring-rose-800/60 dark:hover:bg-rose-950/40 disabled:opacity-60')}
              >
                <Ban size={14} /> Cancelar GMUD
              </button>
            ) : null}
            <button type="button" onClick={() => setModal('links')} className={cn(ACTION, 'text-on-surface ring-neutral-200/70 hover:bg-surface-container-low dark:ring-white/10')}>
              <Link2 size={14} /> Massivas ({d.links.length})
            </button>
            {canApprove && agendaItem ? (
              <button
                type="button"
                onClick={() => setModal('reschedule')}
                disabled={!approved || closed}
                title={!approved ? 'Só GMUD aprovada pelo Comitê e pelas áreas pode ser reagendada' : closed ? 'GMUD encerrada' : undefined}
                className={cn(ACTION, 'text-on-surface ring-neutral-200/70 hover:bg-surface-container-low dark:ring-white/10')}
              >
                <CalendarClock size={14} /> Reagendar
              </button>
            ) : null}
            {(canApprove || isCommitteeMember || gmudEhAutor(d?.request, profile?.email)) &&
            (listItem.extra?.assignmentId ?? listItem.assignmentId) != null &&
            !gmudEncerrada(listItem) ? (
              <button
                type="button"
                onClick={() => setModal('report')}
                title="Registra um relato no protocolo do Elleven sem mudar o status"
                className={cn(ACTION, 'text-on-surface ring-neutral-200/70 hover:bg-surface-container-low dark:ring-white/10')}
              >
                <MessageSquarePlus size={14} /> Adicionar relato
              </button>
            ) : null}
            {/* Apresentação: visualizador do fluxograma e dos anexos. Sem nenhum dos dois, fica indisponível e diz por quê. */}
            <button
              type="button"
              onClick={() => setPresenting(true)}
              disabled={!apresentavel}
              title={apresentavel ? 'Abre o fluxograma e os anexos em tela cheia' : 'Adicione um fluxograma ou um anexo para apresentar'}
              aria-describedby={apresentavel ? undefined : 'gmud-apresentar-motivo'}
              className={cn(ACTION, 'bg-primary text-neutral-900 ring-primary hover:bg-primary/90')}
            >
              <Maximize2 size={14} aria-hidden /> Apresentar ao Comitê
            </button>
            {apresentavel ? null : (
              <span id="gmud-apresentar-motivo" className="text-xs text-on-surface-variant">
                Adicione um fluxograma ou um anexo para apresentar.
              </span>
            )}
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-on-surface-variant">
              <ListTree size={14} /> {d.events.length} evento{d.events.length === 1 ? '' : 's'} na trilha
            </span>
          </div>

          <GmudMyAreaApprovalBanner
            protocol={protocol}
            areas={minhasAreasPendentes(d.areaApprovals, { closed, statusAreas, statusComite: d.request?.statusComite })}
            onChanged={refreshGmud}
          />

          {trailSteps ? <GmudStatusTrail steps={trailSteps} notice={trailNotice} /> : null}

          <GmudEllevenStatusAlert
            statusComite={d.request?.statusComite}
            dataFim={d.request?.dataFim || d.request?.dataInicio}
            ellevenEncerradoEm={d.request?.ellevenEncerradoEm}
            conclusionDate={d.voalle.conclusionDate}
          />

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <GmudScopeCard request={d.request} voalleDescription={d.voalle.description} />
              {(d.request?.categoria ?? 'rede_externa') === 'rede_externa' && d.request?.categoriaData ? (
                <GmudRedeExternaImpactoCard data={d.request.categoriaData as GmudRedeExternaImpactoData} />
              ) : null}
              {d.request?.categoria === 'sistemas_internos' && d.request.categoriaData ? (
                <GmudSistemasInternosCard data={d.request.categoriaData as GmudSistemasInternosData} />
              ) : null}
              {d.request?.categoria === 'sistemas_externos' && d.request.categoriaData ? (
                <GmudSistemasExternosCard data={d.request.categoriaData as GmudSistemasExternosData} />
              ) : null}
              <GmudAttachmentsSection
                protocol={protocol}
                canUpload={!closed}
                canDelete={canApprove}
              />
              <GmudFlowchartSection
                protocol={protocol}
                closed={closed}
                description={d.request?.assunto ?? undefined}
                gmudContext={
                  d.request
                    ? [
                        d.request.tipo && `Tipo: ${d.request.tipo}`,
                        d.request.assunto && `Assunto: ${d.request.assunto}`,
                        d.request.ambienteAfetado && `Ambiente: ${d.request.ambienteAfetado}`,
                        d.request.popSite && `POP/Site: ${d.request.popSite}`,
                      ]
                        .filter(Boolean)
                        .join('\n') || undefined
                    : undefined
                }
              />
              <GmudLinkedMassivasCard links={d.links} onManage={() => setModal('links')} />
            </div>
            <div className="space-y-4">
              <GmudDetailSummary detail={d} deadline={gmudDeadline(d.voalle)} />
              <GmudAreaApprovalsCard
                protocol={protocol}
                areas={d.areaApprovals}
                statusAreas={statusAreas}
                statusComite={d.request?.statusComite}
                committee={d.request && d.request.tipo !== 'Pré-aprovada' ? { decididoEm: d.request.decididoEm, aprovadoPor: d.request.aprovadoPor } : null}
                closed={closed}
                canOverride={isCommitteeMember && !closed}
                onChanged={refreshGmud}
              />
              <GmudClientImpactCard protocol={protocol} />
              <GmudWindowHistoryCard request={d.request} events={d.events} />
              <GmudTimelineCard items={timeline} />
            </div>
          </div>

          {modal === 'approve' ? (
            <GmudApprovalModal
              gmud={listItem}
              areasPendentes={d.areaApprovals.filter((a) => a.status === 'pendente').map((a) => a.areaLabel)}
              onClose={() => setModal(null)}
              onSaved={() => {
                setModal(null)
                refreshGmud()
              }}
            />
          ) : null}
          {modal === 'links' ? (
            <GmudLinksModal
              gmud={listItem}
              onClose={() => {
                setModal(null)
                refreshGmud()
              }}
            />
          ) : null}
          {modal === 'report' ? (
            <GmudReportModal
              protocol={protocol}
              assignmentId={listItem.extra?.assignmentId ?? listItem.assignmentId}
              incidentStatusId={listItem.statusId}
              onClose={() => setModal(null)}
              onSent={() => {
                setModal(null)
                refreshGmud()
              }}
            />
          ) : null}
          {modal === 'reschedule' && agendaItem ? (
            <GmudRescheduleModal
              item={agendaItem}
              initialWindow={{
                dataInicio: agendaItem.dataInicio,
                horaInicio: agendaItem.horaInicio,
                dataFim: agendaItem.dataFim,
                horaFim: agendaItem.horaFim,
              }}
              canReschedule={canApprove}
              onClose={() => setModal(null)}
              onDone={refreshGmud}
            />
          ) : null}
        </div>
      )}

      {presenting && apresentavel ? (
        <GmudPresentationModal
          protocol={protocol}
          flowchart={flowchart}
          gmudTitle={title}
          onClose={() => setPresenting(false)}
        />
      ) : null}
    </div>
  )
}
