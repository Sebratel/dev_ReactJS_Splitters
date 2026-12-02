import { useQuery } from '@tanstack/react-query'
import { useAccessAuthStore } from '@/features/access/store/accessAuthStore'
import { listPendingSplittersAccessRequests } from '@/features/access/api/firestoreAccessRequests'
import { useHomeDashboardMassivaOpen } from '@/features/massiva/hooks/useHomeDashboardMassivaOpen'
import { fetchMyPendingAreaApprovals, type MyPendingAreaApproval } from '@/features/gmud/api/gmudAreaApprovals'

/** Até quantas GMUDs aparecem uma a uma no sino; o resto vai num item só. */
const MAX_GMUD_ITEMS = 5

/** Agrupa por GMUD: a pessoa pode responder por mais de uma área na mesma GMUD. */
export function groupAreaApprovalsByGmud(items: MyPendingAreaApproval[]): Array<{ protocol: number; titulo: string; areas: string[] }> {
  const byProtocol = new Map<number, { protocol: number; titulo: string; areas: string[] }>()
  for (const item of items) {
    const current = byProtocol.get(item.protocol) ?? { protocol: item.protocol, titulo: item.titulo, areas: [] }
    current.areas.push(item.areaLabel)
    byProtocol.set(item.protocol, current)
  }
  return [...byProtocol.values()]
}

export type AppNotificationTone = 'danger' | 'warning' | 'info'

export type AppNotification = {
  id: string
  title: string
  description: string
  count: number
  to: string
  tone: AppNotificationTone
}

/**
 * Centro de notificações do topbar. Agrega dados que JÁ existem no app, cada um
 * respeitando a permissão do usuário:
 * - Massivas abertas agora (quem tem acesso a Massivas).
 * - Solicitações de acesso aguardando aprovação (somente admin).
 * - GMUDs esperando a aprovação de uma área pela qual o usuário responde (quem vê GMUD).
 *
 * Retorna a lista de itens acionáveis e o total (para o contador do sino).
 */
export function useAppNotifications(): {
  items: AppNotification[]
  total: number
  isLoading: boolean
} {
  const canViewMassiva = useAccessAuthStore((s) => s.hasPermission('canViewMassiva'))
  const isAdmin = useAccessAuthStore((s) => s.hasPermission('isAdmin'))
  const canViewGmud = useAccessAuthStore((s) => s.hasPermission('canViewGmud') || s.hasPermission('isAdmin'))

  // Já usado no dashboard; seguro chamar para qualquer usuário.
  const { openCount } = useHomeDashboardMassivaOpen()

  const pendingRequests = useQuery({
    queryKey: ['app-notifications', 'pending-access-requests'],
    queryFn: listPendingSplittersAccessRequests,
    enabled: isAdmin,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
  const pendingCount = pendingRequests.data?.length ?? 0

  // A aprovação da área é feita dentro da GMUD: o sino leva a pessoa direto até ela.
  const myAreaApprovals = useQuery({
    queryKey: ['gmud', 'area-approvals', 'mine'],
    queryFn: fetchMyPendingAreaApprovals,
    enabled: canViewGmud,
    staleTime: 60_000,
    refetchInterval: 120_000,
    refetchOnWindowFocus: true,
    retry: false,
  })
  const gmudsToApprove = groupAreaApprovalsByGmud(myAreaApprovals.data ?? [])

  const items: AppNotification[] = []

  for (const g of gmudsToApprove.slice(0, MAX_GMUD_ITEMS)) {
    items.push({
      id: `gmud-aprovar-${g.protocol}`,
      title: `Aprovar GMUD ${g.protocol}`,
      description: `${g.areas.join(', ')}${g.titulo ? ` · ${g.titulo}` : ''}`,
      count: 1,
      to: `/gmud/${g.protocol}`,
      tone: 'warning',
    })
  }
  if (gmudsToApprove.length > MAX_GMUD_ITEMS) {
    const rest = gmudsToApprove.length - MAX_GMUD_ITEMS
    items.push({
      id: 'gmud-aprovar-mais',
      title: 'Outras GMUDs para aprovar',
      description: `Mais ${rest} aguardando sua área`,
      count: rest,
      to: '/gmud',
      tone: 'warning',
    })
  }

  if (canViewMassiva && openCount > 0) {
    items.push({
      id: 'massivas-abertas',
      title: 'Massivas abertas',
      description: `${openCount} em andamento agora`,
      count: openCount,
      to: '/massiva',
      tone: 'danger',
    })
  }

  if (isAdmin && pendingCount > 0) {
    items.push({
      id: 'solicitacoes-acesso',
      title: 'Solicitações de acesso',
      description: `${pendingCount} aguardando aprovação`,
      count: pendingCount,
      to: '/usuarios',
      tone: 'info',
    })
  }

  const total = items.reduce((sum, item) => sum + item.count, 0)

  return { items, total, isLoading: isAdmin && pendingRequests.isLoading }
}
