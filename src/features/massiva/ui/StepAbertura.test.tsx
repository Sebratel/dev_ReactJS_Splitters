import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import type { MassivaSplitterConflicts } from '@/features/massiva/api/massivaSplitterGuard'
import { StepAbertura } from '@/features/massiva/ui/StepAbertura'

const NONE: MassivaSplitterConflicts = { massivas: [], gmuds: [], canOverride: false }
const mocks = vi.hoisted(() => ({ conflicts: { massivas: [], gmuds: [], canOverride: false } as unknown }))

vi.mock('@/features/massiva/hooks/useMassivaSplitterConflicts', () => ({
  useMassivaSplitterConflicts: () => ({ conflicts: mocks.conflicts, labelByCode: new Map() }),
}))
vi.mock('@/features/massiva/hooks/useMassivaClientConflicts', () => ({
  useMassivaClientConflicts: () => ({ conflicts: { contractIds: [], events: [] } }),
}))
// O Lottie exige canvas ao ser importado, e o jsdom não tem.
vi.mock('@/shared/ui/states/LoadingState', () => ({ LoadingState: () => null }))
vi.mock('@/shared/ui/states/ErrorState', () => ({ ErrorState: () => null }))
vi.mock('@/features/massiva/ui/MassivaOpenDraftFields', () => ({ MassivaOpenDraftFields: () => null }))
vi.mock('@/features/massiva/lib/buildMassivaAssignmentDescriptionForRequest', () => ({
  buildMassivaAssignmentDescriptionForRequest: () => '',
}))

type Props = ComponentProps<typeof StepAbertura>

// Só o que a etapa lê: pronta para abrir, com um protocolo previsto.
const readiness = {
  status: 'ready-to-open',
  context: {
    basis: { collectedClientes: [] },
    plan: { requests: [{ authenticationAccessPointCode: '21565', assignmentTitle: 'OLT 07 - CANIG' }] },
  },
} as unknown as Props['readiness']

function renderStep(props: Partial<Props> = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StepAbertura
        readiness={readiness}
        openingPreparation={{ status: 'idle' } as unknown as Props['openingPreparation']}
        draftFormEnabled
        onRetryPersonId={() => {}}
        {...props}
      />
    </QueryClientProvider>,
  )
}

const massiva = { protocol: 1964514, title: 'Registro Massivas', splitterCodes: ['S1'] }
const gmud = { protocol: 20, title: '', popSite: 'NHOPN' }

describe('StepAbertura: quadro "Fluxo pronto"', () => {
  beforeEach(() => {
    mocks.conflicts = NONE
  })

  it('aparece quando nada bloqueia a abertura', () => {
    renderStep()
    expect(screen.getByText('Fluxo pronto')).toBeInTheDocument()
  })

  it.each([
    ['massiva aberta no splitter', { ...NONE, massivas: [massiva] }],
    ['GMUD em execução no site', { ...NONE, gmuds: [gmud] }],
    ['admin que pode justificar', { ...NONE, massivas: [massiva], canOverride: true }],
  ])('some quando há bloqueio: %s', (_nome, conflicts) => {
    mocks.conflicts = conflicts
    renderStep()
    expect(screen.getByRole('alert')).toHaveTextContent(/será bloqueada/i)
    expect(screen.queryByText('Fluxo pronto')).not.toBeInTheDocument()
    // Os protocolos previstos continuam visíveis para conferência.
    expect(screen.getByText(/Protocolos previstos: 1/)).toBeInTheDocument()
  })

  it('assunto de sistema não usa a trava de splitter e continua pronto', () => {
    mocks.conflicts = { ...NONE, massivas: [massiva] }
    renderStep({ hideNetworkFields: true })
    expect(screen.getByText('Fluxo pronto')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
