import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useMassivaLocalPreview } from '@/features/massiva/hooks/useMassivaLocalPreview'
import { useMassivaOpenReadiness } from '@/features/massiva/hooks/useMassivaOpenReadiness'
import { useMassivaOpenMutation } from '@/features/massiva/hooks/useMassivaOpenMutation'
import { explainMassivaPostBlocked } from '@/features/massiva/lib/explainMassivaPostBlocked'
import { buildMassivaSistemaTitle } from '@/features/massiva/lib/buildMassivaSistemaTitle'
import { MASSIVA_API_GATEWAY_DEFAULTS } from '@/features/massiva/model/massivaApiGatewayConstants'
import { env } from '@/shared/config/env'
import {
  findMassivaSubject,
  isMassivaSubjectId,
  type MassivaSubjectId,
} from '@/features/massiva/model/massivaSubject'
import {
  GMUD_SISTEMAS_INTERNOS_OPTIONS,
  GMUD_SISTEMAS_EXTERNOS_OPTIONS,
} from '@/features/gmud/model/gmudForm'
import type { MassivaOpeningPreparationView } from '@/features/massiva/model/massivaOpeningBasis'
import { useMassivaSummaryTotals } from '@/features/massiva/hooks/useMassivaSummaryTotals'
import { BottomActionBar } from '@/features/massiva/ui/BottomActionBar'
import { MassivaSubjectSelector } from '@/features/massiva/ui/MassivaSubjectSelector'
import {
  MassivaStepper,
  type MassivaStepId,
  type MassivaStepItem,
} from '@/features/massiva/ui/MassivaStepper'
import { RightPanel } from '@/features/massiva/ui/RightPanel'
import { MassivaTicketsSection } from '@/features/massiva/ui/MassivaTicketsSection'
import { StepAbertura } from '@/features/massiva/ui/StepAbertura'
import { StepRota } from '@/features/massiva/ui/StepRota'
import { StepSplitters } from '@/features/massiva/ui/StepSplitters'
import { StepValidacao } from '@/features/massiva/ui/StepValidacao'
import { useMassivaOpenDraftStore } from '@/features/massiva/store/massivaOpenDraftStore'
import type { MassivaRouteConnectionSelection } from '@/features/massiva/model/massivaLocalPreview'

const MASSIVA_SISTEMA_AP_CODE = env.massivaSistemaApCode

function countConfiguredRoutes(
  connections: ReturnType<typeof useMassivaLocalPreview>['selection']['connections'],
): number {
  return connections.filter(
    (connection) =>
      connection.apId.trim() !== '' &&
      connection.slot !== null &&
      connection.porta !== null,
  ).length
}

function countRoutesWithExplicitSplitters(
  connections: ReturnType<typeof useMassivaLocalPreview>['selection']['connections'],
): number {
  return connections.filter((connection) => connection.splitters.length > 0).length
}

type MassivaPageProps = {
  canOpenMassiva?: boolean
}

const MASSIVA_PAGE_UI_STATE_KEY = 'nexaview.massiva.page-ui.v2'

type MassivaPageUiState = {
  currentStep: MassivaStepId
  selectedSubjectId: MassivaSubjectId | null
}

function readMassivaPageUiState(): MassivaPageUiState {
  if (typeof window === 'undefined') {
    return { currentStep: 'rota', selectedSubjectId: null }
  }

  try {
    const raw = window.sessionStorage.getItem(MASSIVA_PAGE_UI_STATE_KEY)
    if (!raw) throw new Error('empty')
    const parsed = JSON.parse(raw) as Partial<MassivaPageUiState>
    return {
      currentStep:
        parsed.currentStep === 'rota' ||
        parsed.currentStep === 'splitters' ||
        parsed.currentStep === 'validacao' ||
        parsed.currentStep === 'abertura'
          ? parsed.currentStep
          : 'rota',
      selectedSubjectId: isMassivaSubjectId(parsed.selectedSubjectId)
        ? parsed.selectedSubjectId
        : null,
    }
  } catch {
    return { currentStep: 'rota', selectedSubjectId: null }
  }
}

const EMPTY_SUMMARY_TOTALS = { totalAffected: 0, totalPppoes: 0, totalCorporateAffected: 0 }

export function MassivaPage({ canOpenMassiva = true }: MassivaPageProps) {
  const location = useLocation()
  const [pageUiState, setPageUiState] = useState(readMassivaPageUiState)
  const { currentStep, selectedSubjectId } = pageUiState

  const selectedSubject = selectedSubjectId ? findMassivaSubject(selectedSubjectId) : undefined

  const setCurrentStep = (
    value: MassivaStepId | ((previous: MassivaStepId) => MassivaStepId),
  ) =>
    setPageUiState((previous) => ({
      ...previous,
      currentStep:
        typeof value === 'function'
          ? value(previous.currentStep)
          : value,
    }))

  const handleSubjectChange = (id: MassivaSubjectId) => {
    const subject = findMassivaSubject(id)
    setPageUiState({
      selectedSubjectId: id,
      currentStep: subject?.tipo === 'sistema' ? 'abertura' : 'rota',
    })
  }

  const enableImpactComputation =
    selectedSubject?.tipo !== 'sistema' &&
    (currentStep === 'validacao' || currentStep === 'abertura')

  const localPreview = useMassivaLocalPreview({
    enableImpactComputation,
    subjectLabel: selectedSubject?.tipo === 'rede' ? selectedSubject.label : undefined,
  })

  const sistemaAfetado = useMassivaOpenDraftStore((s) => s.sistemaAfetado)

  // Preparation sintética para assuntos do tipo sistema (sem rota de rede)
  const sistemaOpeningPreparation = useMemo<MassivaOpeningPreparationView>(() => {
    if (!selectedSubject || selectedSubject.tipo !== 'sistema') {
      return { status: 'unavailable', reason: 'connections-loading' }
    }
    if (MASSIVA_SISTEMA_AP_CODE.trim() === '') {
      return {
        status: 'invalid',
        issues: [
          'Código de ponto de acesso para chamados de sistema não configurado (VITE_MASSIVA_SISTEMA_AP_CODE). Contate o administrador.',
        ],
      }
    }
    return {
      status: 'prepared',
      basis: {
        topology: { routes: [] },
        collectedClientes: [],
        previewTotals: { totalAffected: 0, totalPppoes: 0, totalCorporateAffected: 0 },
        uniqueAuthenticationIdsOnRoute: [],
        flutterStyleAffectedUsersQuantity: 0,
      },
      plan: {
        apiDefaults: MASSIVA_API_GATEWAY_DEFAULTS,
        requests: [{
          authenticationAccessPointCode: MASSIVA_SISTEMA_AP_CODE,
          assignmentTitle: buildMassivaSistemaTitle(selectedSubject.label, sistemaAfetado),
        }],
        pendingBeforePost: ['personId', 'assignmentDescription', 'assignmentFinalDateLocal'],
        // O gateway rejeita affectedUsersQuantity <= 0; para chamados de sistema usamos 1 como mínimo.
        affectedUsersQuantityFlutterParity: 1,
        routeCollectedClientCount: 0,
        routeUniqueAuthenticationIdCount: 0,
      },
    }
  }, [selectedSubject, sistemaAfetado])

  const isSistema = selectedSubject?.tipo === 'sistema'

  const effectiveOpeningPreparation =
    isSistema
      ? sistemaOpeningPreparation
      : localPreview.openingPreparation

  const { readiness, draftFormEnabled, refetchPersonId } =
    useMassivaOpenReadiness(effectiveOpeningPreparation, { isSistema })
  const openMutation = useMassivaOpenMutation(readiness)

  const configuredRoutes = countConfiguredRoutes(localPreview.selection.connections)
  const routesWithExplicitSplitters = countRoutesWithExplicitSplitters(
    localPreview.selection.connections,
  )

  const steps = useMemo<MassivaStepItem[]>(() => {
    if (isSistema) {
      const aberturaStatus: MassivaStepItem['status'] =
        readiness.status === 'ready-to-open' ? 'success' : 'current'
      return [
        { id: 'abertura', title: 'Abertura direta', description: 'Formulário e envio', status: aberturaStatus },
      ]
    }

    const rotaStatus: MassivaStepItem['status'] =
      configuredRoutes > 0 ? 'success' : currentStep === 'rota' ? 'current' : 'warning'

    const splittersStatus: MassivaStepItem['status'] =
      configuredRoutes === 0
        ? 'idle'
        : routesWithExplicitSplitters > 0
          ? 'success'
          : currentStep === 'splitters'
            ? 'current'
            : 'warning'

    const validacaoStatus: MassivaStepItem['status'] =
      localPreview.view.status === 'success'
        ? 'success'
        : localPreview.view.status === 'empty-selection'
          ? 'warning'
          : localPreview.view.status === 'connections-error'
            ? 'error'
            : currentStep === 'validacao'
              ? 'current'
              : 'idle'

    const aberturaStatus: MassivaStepItem['status'] =
      readiness.status === 'ready-to-open'
        ? 'success'
        : readiness.status === 'missing-assignment' ||
            readiness.status === 'blocked-preparation'
          ? 'warning'
          : readiness.status === 'person-id-error' ||
              readiness.status === 'person-id-invalid' ||
              readiness.status === 'missing-gateway-config' ||
              readiness.status === 'no-permission'
            ? 'error'
            : currentStep === 'abertura'
              ? 'current'
              : 'idle'

    return [
      {
        id: 'rota',
        title: 'Rota',
        description: 'AP, slot e PON',
        status: currentStep === 'rota' ? 'current' : rotaStatus,
      },
      {
        id: 'splitters',
        title: 'Splitters',
        description: 'Busca e seleção',
        status: currentStep === 'splitters' ? 'current' : splittersStatus,
      },
      {
        id: 'validacao',
        title: 'Validação',
        description: 'Impacto e topologia',
        status: currentStep === 'validacao' ? 'current' : validacaoStatus,
      },
      {
        id: 'abertura',
        title: 'Abertura',
        description: 'Formulário e envio',
        status: currentStep === 'abertura' ? 'current' : aberturaStatus,
      },
    ]
  }, [configuredRoutes, currentStep, isSistema, localPreview.view.status, readiness.status, routesWithExplicitSplitters])

  // Depois de aberta, os próprios clientes apareceriam como "em outro evento": volta à prévia.
  const summaryTotals = useMassivaSummaryTotals(
    !isSistema && localPreview.openingPreparation.status === 'prepared'
      ? localPreview.openingPreparation.basis
      : null,
    localPreview.view.status === 'success' ? localPreview.view.totals : EMPTY_SUMMARY_TOTALS,
    !isSistema && !openMutation.isPending && !openMutation.isSuccess,
  )
  const excludedNote =
    summaryTotals.excludedCount === 0
      ? ''
      : summaryTotals.excludedCount === 1
        ? ' (1 já em outro evento fica de fora)'
        : ` (${summaryTotals.excludedCount} já em outro evento ficam de fora)`

  const summary = isSistema
    ? (selectedSubject?.label ?? 'Sistemas')
    : localPreview.view.status === 'success'
      ? `${summaryTotals.totals.totalAffected} clientes afetados - ${summaryTotals.totals.totalPppoes} PPPoEs - ${summaryTotals.totals.totalCorporateAffected} corporativos${excludedNote}`
      : configuredRoutes > 0
        ? `${configuredRoutes} rota(s) configurada(s)`
        : 'Nenhuma rota pronta para abertura'

  const openPermissionReason = canOpenMassiva
    ? null
    : 'Seu perfil tem acesso de leitura em massivas, mas não pode abrir novos chamados.'

  const apTitleByCode = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {}

    if (!isSistema && localPreview.openingPreparation.status === 'prepared') {
      for (const route of localPreview.openingPreparation.basis.topology.routes) {
        if (map[route.apCode] == null) {
          map[route.apCode] = route.apDisplayTitle.trim() !== '' ? route.apDisplayTitle : route.apCode
        }
      }
    }

    if (readiness.status === 'ready-to-open') {
      for (const request of readiness.context.plan.requests) {
        if (map[request.authenticationAccessPointCode] == null) {
          map[request.authenticationAccessPointCode] = request.assignmentTitle
        }
      }
    }

    return map
  }, [isSistema, localPreview.openingPreparation, readiness])

  const didApplyPrefillRef = useRef(false)
  useEffect(() => {
    if (typeof window === 'undefined') return
    window.sessionStorage.setItem(
      MASSIVA_PAGE_UI_STATE_KEY,
      JSON.stringify(pageUiState),
    )
  }, [pageUiState])

  // Início/identificação do evento partem da data e hora ATUAIS a cada abertura:
  // ao chegar no passo "Abertura" preenche com "agora" (1x por fluxo, preservando
  // ajuste manual ao reentrar); ao voltar à "Rota" (novo fluxo) rearma.
  const autofillEventDatesToNowOnce = useMassivaOpenDraftStore(
    (s) => s.autofillEventDatesToNowOnce,
  )
  const resetEventDatesAutofill = useMassivaOpenDraftStore(
    (s) => s.resetEventDatesAutofill,
  )
  useEffect(() => {
    if (currentStep === 'abertura') autofillEventDatesToNowOnce()
    else if (currentStep === 'rota') resetEventDatesAutofill()
  }, [currentStep, autofillEventDatesToNowOnce, resetEventDatesAutofill])

  useEffect(() => {
    if (didApplyPrefillRef.current) return
    const raw = (location.state as { massivaPrefill?: { splitterCode?: string; splitterLabel?: string } } | null)?.massivaPrefill
    const splitterCode = String(raw?.splitterCode ?? '').trim()
    if (splitterCode === '') {
      didApplyPrefillRef.current = true
      return
    }
    if (localPreview.isRoutesCatalogPending) return
    const candidates = localPreview.findRoutesBySplitterCode(splitterCode, 1)
    if (candidates.length === 0) {
      didApplyPrefillRef.current = true
      return
    }
    const first = candidates[0]
    localPreview.setConnections([{
      apId: first.apCode,
      apLabel: first.apLabel,
      slot: first.slot,
      porta: first.port,
      splitters: [{
        id: splitterCode,
        label: String(raw?.splitterLabel ?? '').trim() || splitterCode,
      }],
    }])
    setCurrentStep('splitters')
    didApplyPrefillRef.current = true
  }, [
    location.state,
    localPreview.findRoutesBySplitterCode,
    localPreview.isRoutesCatalogPending,
    localPreview.setConnections,
  ])

  const activeStep = (() => {
    const applyMultiplePairsAtRoute = (
      routeIndex: number,
      pairs: Array<{ slot: number; port: number }>,
    ) => {
      const current = localPreview.selection.connections
      if (routeIndex < 0 || routeIndex >= current.length) return

      const base = current[routeIndex]
      if (pairs.length === 0) {
        localPreview.setConnections([
          ...current.slice(0, routeIndex),
          { ...base, slot: null, porta: null, selectedPairs: undefined },
          ...current.slice(routeIndex + 1),
        ])
        return
      }
      const normalizedPairs = [...new Map(
        pairs.map((pair) => [`${pair.slot}|${pair.port}`, { slot: pair.slot, port: pair.port }]),
      ).values()]
      if (normalizedPairs.length === 0) return

      const primary = normalizedPairs[0]
      const groupedAtRoute: MassivaRouteConnectionSelection = {
        ...base,
        slot: primary.slot,
        porta: primary.port,
        selectedPairs: normalizedPairs,
      }

      const replaced = [
        ...current.slice(0, routeIndex),
        groupedAtRoute,
        ...current.slice(routeIndex + 1),
      ]

      const oneRoutePerAp = new Map<string, MassivaRouteConnectionSelection>()
      for (const connection of replaced) {
        const apKey = connection.apId.trim()
        if (apKey === '') continue
        const slotPortKey =
          connection.selectedPairs != null && connection.selectedPairs.length > 0
            ? connection.selectedPairs
                .map((pair) => `${pair.slot}/${pair.port}`)
                .sort((a, b) => a.localeCompare(b, 'pt-BR'))
                .join(';')
            : connection.slot !== null && connection.porta !== null
              ? `${connection.slot}/${connection.porta}`
              : 'sem-rota'
        const splittersKey = connection.splitters
          .map((splitter) => splitter.id.trim())
          .filter((id) => id !== '')
          .sort((a, b) => a.localeCompare(b, 'pt-BR'))
          .join(',')
        // Nao colapsa rotas distintas da mesma AP (ex.: AP igual, slot/porta diferentes).
        const key = `${apKey}|${slotPortKey}|${splittersKey}`
        if (!oneRoutePerAp.has(key)) oneRoutePerAp.set(key, connection)
      }

      localPreview.setConnections(
        oneRoutePerAp.size > 0 ? [...oneRoutePerAp.values()] : replaced,
      )
    }

    if (currentStep === 'rota') {
      return (
        <StepRota
          connections={localPreview.selection.connections}
          apDisplayLabel={localPreview.apDisplayLabel}
          apOptionsForConnection={localPreview.apOptionsForConnection}
          slotOptionsForConnection={localPreview.slotOptionsForConnection}
          portOptionsForConnection={localPreview.portOptionsForConnection}
          slotPortOptionsForConnection={localPreview.slotPortOptionsForConnection}
          isRoutesCatalogPending={localPreview.isRoutesCatalogPending}
          isRoutesCatalogError={localPreview.isRoutesCatalogError}
          onRefetchRoutesCatalog={localPreview.refetchRoutesCatalog}
          onAddConnection={localPreview.addConnection}
          onRemoveConnection={localPreview.removeConnection}
          onSetConnectionAp={localPreview.setConnectionAp}
          onApplyMultiplePairsAtRoute={applyMultiplePairsAtRoute}
          onClearRoute={localPreview.clearRoute}
        />
      )
    }

    if (currentStep === 'splitters') {
      return (
        <StepSplitters
          connections={localPreview.selection.connections}
          onToggleConnectionSplitter={localPreview.toggleConnectionSplitter}
          searchSplitterOptionsForConnection={
            localPreview.searchSplitterOptionsForConnection
          }
        />
      )
    }

    if (currentStep === 'validacao') {
      return (
        <StepValidacao
          view={localPreview.view}
          openingPreparation={localPreview.openingPreparation}
          onRetryConnections={localPreview.refetchConnections}
          totalConnectionsCount={localPreview.totalConnectionsCount}
        />
      )
    }

    return (
      <StepAbertura
        readiness={readiness}
        openingPreparation={isSistema ? sistemaOpeningPreparation : localPreview.openingPreparation}
        draftFormEnabled={draftFormEnabled}
        onRetryPersonId={refetchPersonId}
        solicitationTypeLabel={isSistema ? undefined : selectedSubject?.label}
        hideNetworkFields={isSistema}
        opening={openMutation.isPending}
        justOpenedProtocols={openMutation.data?.results.flatMap((r) => (r.protocol != null ? [r.protocol] : []))}
        sistemaOptions={
          selectedSubjectId === 'sistemas-internos'
            ? GMUD_SISTEMAS_INTERNOS_OPTIONS
            : selectedSubjectId === 'sistemas-externos'
              ? GMUD_SISTEMAS_EXTERNOS_OPTIONS
              : undefined
        }
        sistemaTipo={
          selectedSubjectId === 'sistemas-internos'
            ? 'interno'
            : selectedSubjectId === 'sistemas-externos'
              ? 'externo'
              : undefined
        }
      />
    )
  })()

  return (
    <div className="space-y-4 lg:space-y-5 xl:space-y-6">
      <div className="grid min-h-0 gap-4 lg:gap-5 xl:gap-6 min-[1700px]:grid-cols-[minmax(0,7fr)_minmax(380px,3fr)]">
        <section className="flex min-h-0 min-w-0 flex-col rounded-xl bg-surface-container-lowest shadow-[0_2px_12px_-6px_rgba(15,23,42,0.08)] ring-1 ring-neutral-200/70 dark:ring-white/10">
          <div className="space-y-5 px-3 py-4 sm:px-4 sm:py-5 lg:px-5">
            <div>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-on-surface-variant">
                Qual é o assunto?
              </p>
              <MassivaSubjectSelector
                value={selectedSubjectId}
                onChange={handleSubjectChange}
              />
            </div>

            {selectedSubjectId && (
              <MassivaStepper
                currentStep={currentStep}
                steps={steps}
                onStepChange={isSistema ? () => {} : setCurrentStep}
              />
            )}

            {!isSistema && (localPreview.isConnectionsLoading || localPreview.isApplyingFilters) && (
              <div
                className="flex items-center gap-2 rounded-lg border border-sky-200 dark:border-sky-800/50 bg-sky-50 dark:bg-sky-950/40 px-3 py-2 text-sm text-sky-900 dark:text-sky-200"
                role="status"
                aria-live="polite"
              >
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-sky-500" />
                {localPreview.isConnectionsLoading
                  ? (enableImpactComputation
                    ? 'Carregando conexões e clientes afetados...'
                    : 'Carregando catálogo de rotas/splitters...')
                  : 'Aplicando filtros da rota e atualizando clientes...'}
              </div>
            )}
            {selectedSubjectId && (
              <div className="min-h-[360px] sm:min-h-[420px]">{activeStep}</div>
            )}
          </div>

          {selectedSubjectId && (
            <BottomActionBar
              summary={summary}
              disabledReason={openPermissionReason ?? explainMassivaPostBlocked(readiness)}
              canSubmit={canOpenMassiva && openMutation.canSubmitOpen}
              isPending={openMutation.isPending}
              isSuccess={openMutation.isSuccess}
              isError={openMutation.isError}
              error={openMutation.error}
              successPayload={openMutation.data}
              apTitleByCode={apTitleByCode}
              onSubmit={canOpenMassiva ? () => openMutation.submitOpen() : () => {}}
              onSubmitOverride={
                canOpenMassiva ? (justification) => openMutation.submitOpen({ justification }) : undefined
              }
              onDismiss={openMutation.dismissMutation}
            />
          )}
        </section>

        <RightPanel showProtocolsTab={false} />
      </div>

      <section className="rounded-xl bg-surface-container-lowest shadow-[0_2px_12px_-6px_rgba(15,23,42,0.08)] ring-1 ring-neutral-200/70 dark:ring-white/10">
        <div className="border-b border-neutral-200/80 dark:border-white/10 px-4 py-3 sm:px-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-on-surface-variant">
            Monitoramento de impacto
          </p>
          <h2 className="mt-1 text-base font-semibold text-on-surface sm:text-lg">
            Protocolos de massiva
          </h2>
          <p className="mt-1 text-sm text-on-surface-variant">
            Acompanhamento completo com indicadores, série de afetados por período e lista paginada para operação.
          </p>
        </div>
        <MassivaTicketsSection />
      </section>
    </div>
  )
}
