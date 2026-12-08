import { lazy, Suspense } from 'react'
import { GmudRoute } from '@/features/gmud/ui/GmudTransitions'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { ProtectedAppLayout } from '@/app/auth/ProtectedAppLayout'
import { ProtectedRoute } from '@/app/auth/ProtectedRoute'
import { PermissionGuard } from '@/app/auth/PermissionGuard'
import { RouteErrorBoundary } from '@/app/RouteErrorBoundary'
import { RootLayout } from '@/app/layouts/RootLayout'
import { HomePage } from '@/pages/HomePage'
import { OidcCallbackPage } from '@/pages/OidcCallbackPage'
import { LoginPage } from '@/pages/LoginPage'

const SplittersPage = lazy(() =>
  import('@/pages/SplittersPage').then((m) => ({ default: m.SplittersPage })),
)
const SplitterDetailPage = lazy(() =>
  import('@/pages/SplitterDetailPage').then((m) => ({ default: m.SplitterDetailPage })),
)
const ClienteDetailPage = lazy(() =>
  import('@/pages/ClienteDetailPage').then((m) => ({ default: m.ClienteDetailPage })),
)
const MassivaLayoutPage = lazy(() =>
  import('@/pages/MassivaLayoutPage').then((m) => ({ default: m.MassivaLayoutPage })),
)
const MassivaPage = lazy(() =>
  import('@/pages/MassivaPage').then((m) => ({ default: m.MassivaPage })),
)
const MassivaDashboardPage = lazy(() =>
  import('@/pages/MassivaDashboardPage').then((m) => ({ default: m.MassivaDashboardPage })),
)
const MassivaMonitorPage = lazy(() =>
  import('@/pages/MassivaMonitorPage').then((m) => ({ default: m.MassivaMonitorPage })),
)
const NetworkIntelligencePage = lazy(() =>
  import('@/pages/NetworkIntelligencePage').then((m) => ({ default: m.NetworkIntelligencePage })),
)
const UsersManagementPage = lazy(() =>
  import('@/pages/UsersManagementPage').then((m) => ({ default: m.UsersManagementPage })),
)
const IsaSettingsPage = lazy(() =>
  import('@/pages/IsaSettingsPage').then((m) => ({ default: m.IsaSettingsPage })),
)
const PlatformSuggestionsPage = lazy(() =>
  import('@/pages/PlatformSuggestionsPage').then((m) => ({ default: m.PlatformSuggestionsPage })),
)
const CondoRedistributionPage = lazy(() =>
  import('@/pages/CondoRedistributionPage').then((m) => ({ default: m.CondoRedistributionPage })),
)
const UsageRadarPage = lazy(() =>
  import('@/pages/UsageRadarPage').then((m) => ({ default: m.UsageRadarPage })),
)
const GmudPage = lazy(() =>
  import('@/pages/GmudPage').then((m) => ({ default: m.GmudPage })),
)
const GmudNewPage = lazy(() =>
  import('@/pages/GmudNewPage').then((m) => ({ default: m.GmudNewPage })),
)
const GmudEditPage = lazy(() =>
  import('@/pages/GmudEditPage').then((m) => ({ default: m.GmudEditPage })),
)
const GmudIndicatorsPage = lazy(() =>
  import('@/pages/GmudIndicatorsPage').then((m) => ({ default: m.GmudIndicatorsPage })),
)
const GmudDetailPage = lazy(() =>
  import('@/pages/GmudDetailPage').then((m) => ({ default: m.GmudDetailPage })),
)
const GmudConfigPage = lazy(() =>
  import('@/pages/GmudConfigPage').then((m) => ({ default: m.GmudConfigPage })),
)

// As telas de GMUD usam GmudRoute (esqueleto no carregamento + transição de página).
function Page({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>
}

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/callback',
    element: <OidcCallbackPage />,
  },
  {
    // Painel de parede (CGR/COR) — rota isolada, fora do RootLayout/Sidebar de
    // propósito: precisa ocupar a tela inteira num monitor físico, sem chrome do app.
    path: '/massiva/monitor',
    element: (
      <ProtectedRoute>
        <PermissionGuard
          permission="canViewMassiva"
          description="Seu perfil não possui acesso ao módulo de massivas."
        >
          <Page><MassivaMonitorPage /></Page>
        </PermissionGuard>
      </ProtectedRoute>
    ),
  },
  {
    path: '/',
    element: <RootLayout />,
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        element: <ProtectedAppLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'splitters', element: <Page><SplittersPage /></Page> },
          { path: 'sugestoes', element: <Page><PlatformSuggestionsPage /></Page> },
          {
            path: 'splitters/:code',
            element: <Page><SplitterDetailPage /></Page>,
          },
          { path: 'clientes/:id', element: <Page><ClienteDetailPage /></Page> },
          {
            path: 'redistribuicao-condominios',
            element: (
              <PermissionGuard
                permission="canViewRedistribution"
                allowAdmin
                description="Seu perfil não possui acesso à tela de redistribuição."
              >
                <Page><CondoRedistributionPage /></Page>
              </PermissionGuard>
            ),
          },
          {
            path: 'massiva',
            element: (
              <PermissionGuard
                permission="canViewMassiva"
                description="Seu perfil não possui acesso ao módulo de massivas."
              >
                <Page><MassivaLayoutPage /></Page>
              </PermissionGuard>
            ),
            children: [
              { index: true, element: <Page><MassivaPage /></Page> },
              { path: 'dashboard', element: <Page><MassivaDashboardPage /></Page> },
            ],
          },
          {
            path: 'intelligence',
            element: (
              <PermissionGuard
                permission="canViewIntelligence"
                description="Seu perfil não possui acesso ao painel de inteligência."
              >
                <Page><NetworkIntelligencePage /></Page>
              </PermissionGuard>
            ),
          },
          {
            path: 'gmud',
            element: (
              <PermissionGuard
                permission="canViewGmud"
                allowAdmin
                description="Seu perfil não possui acesso ao módulo de GMUD."
              >
                <GmudRoute><GmudPage /></GmudRoute>
              </PermissionGuard>
            ),
          },
          {
            path: 'gmud/nova',
            element: (
              <PermissionGuard
                permission="canViewGmud"
                allowAdmin
                description="Seu perfil não possui acesso ao módulo de GMUD."
              >
                <GmudRoute animate={false}><GmudNewPage /></GmudRoute>
              </PermissionGuard>
            ),
          },
          {
            path: 'gmud/indicadores',
            element: (
              <PermissionGuard
                permission="canViewGmud"
                allowAdmin
                description="Seu perfil não possui acesso ao módulo de GMUD."
              >
                <GmudRoute><GmudIndicatorsPage /></GmudRoute>
              </PermissionGuard>
            ),
          },
          {
            path: 'gmud/configuracoes',
            element: (
              <PermissionGuard
                permission="canConfigureGmud"
                allowAdmin
                description="Seu perfil não possui permissão para configurar o módulo de GMUD."
              >
                <GmudRoute><GmudConfigPage /></GmudRoute>
              </PermissionGuard>
            ),
          },
          {
            // Link antigo do e-mail (aprovação pública por código, desligada em 12/2026): a área
            // agora aprova dentro da GMUD. Cai na lista, com login.
            path: 'gmud/aprovar-area',
            element: <Navigate to="/gmud" replace />,
          },
          {
            path: 'gmud/:protocol/editar',
            element: (
              <PermissionGuard
                permission="canViewGmud"
                allowAdmin
                description="Seu perfil não possui acesso ao módulo de GMUD."
              >
                <GmudRoute animate={false}><GmudEditPage /></GmudRoute>
              </PermissionGuard>
            ),
          },
          {
            path: 'gmud/:protocol',
            element: (
              <PermissionGuard
                permission="canViewGmud"
                allowAdmin
                description="Seu perfil não possui acesso ao módulo de GMUD."
              >
                <GmudRoute><GmudDetailPage /></GmudRoute>
              </PermissionGuard>
            ),
          },
          {
            path: 'usuarios',
            element: (
              <PermissionGuard
                permission="isAdmin"
                description="Somente administradores podem acessar a gestão de usuários."
              >
                <Page><UsersManagementPage /></Page>
              </PermissionGuard>
            ),
          },
          {
            path: 'isa-config',
            element: (
              <PermissionGuard
                permission="isAdmin"
                description="Somente administradores podem acessar a configuração da ISA."
              >
                <Page><IsaSettingsPage /></Page>
              </PermissionGuard>
            ),
          },
          {
            path: 'radar-uso',
            element: (
              <PermissionGuard
                permission="isAdmin"
                description="Somente administradores podem ver o radar de uso da plataforma."
              >
                <Page><UsageRadarPage /></Page>
              </PermissionGuard>
            ),
          },
        ],
      },
    ],
  },
  // Qualquer rota não encontrada → tela amigável (em vez do erro cru do React Router)
  { path: '*', element: <RouteErrorBoundary /> },
])
