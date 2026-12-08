import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { GmudAreaApproval } from '@/features/gmud/api/gmudAreaApprovals'

const decideAreaApproval = vi.fn()
vi.mock('@/features/gmud/api/gmudAreaApprovals', () => ({
  decideAreaApproval: (...args: unknown[]) => decideAreaApproval(...args),
  overrideAreaApproval: vi.fn(),
}))

const { GmudAreaApprovalsCard } = await import('@/features/gmud/ui/detail/GmudAreaApprovalsCard')

function area(overrides: Partial<GmudAreaApproval> = {}): GmudAreaApproval {
  return {
    id: 1,
    areaId: 10,
    areaLabel: 'Financeiro',
    status: 'pendente',
    decidedByEmail: null,
    decidedByName: null,
    decidedAt: null,
    motivo: null,
    pessoas: [{ email: 'ana@x.com', nome: 'Ana' }],
    podeDecidir: false,
    ...overrides,
  }
}

function renderCard(props: Partial<Parameters<typeof GmudAreaApprovalsCard>[0]> = {}) {
  const onChanged = vi.fn()
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <GmudAreaApprovalsCard
        protocol={123}
        areas={[area()]}
        statusAreas="pendente"
        statusComite="pendente"
        canOverride={false}
        onChanged={onChanged}
        {...props}
      />
    </QueryClientProvider>,
  )
  return { onChanged }
}

afterEach(() => {
  decideAreaApproval.mockReset()
  document.body.innerHTML = ''
})

describe('GmudAreaApprovalsCard — aprovação dentro da GMUD', () => {
  it('quem não responde pela área não vê Aprovar/Reprovar', () => {
    renderCard()
    expect(screen.queryByRole('button', { name: /^Aprovar$/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Reprovar/ })).toBeNull()
  })

  it('responsável aprova em um clique', async () => {
    decideAreaApproval.mockResolvedValue({ decision: 'aprovada', area: 'Financeiro', areasStatus: 'aprovada', canceladoNoElleven: null })
    const { onChanged } = renderCard({ areas: [area({ podeDecidir: true })] })
    expect(screen.getByText(/Você responde por esta área/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: /^Aprovar$/ }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(decideAreaApproval).toHaveBeenCalledWith(123, 10, { decision: 'aprovada', motivo: undefined })
  })

  it('reprovar pede o motivo antes de enviar', async () => {
    decideAreaApproval.mockResolvedValue({ decision: 'negada', area: 'Financeiro', areasStatus: 'negada', canceladoNoElleven: true })
    renderCard({ areas: [area({ podeDecidir: true })] })
    await userEvent.click(screen.getByRole('button', { name: /Reprovar/ }))
    const dialogo = await screen.findByRole('alertdialog')
    const confirmar = within(dialogo).getByRole('button', { name: 'Reprovar' })
    expect((confirmar as HTMLButtonElement).disabled).toBe(true)
    await userEvent.type(within(dialogo).getByLabelText('Motivo da reprovação'), 'Janela conflita com o fechamento')
    await userEvent.click(confirmar)
    await waitFor(() =>
      expect(decideAreaApproval).toHaveBeenCalledWith(123, 10, { decision: 'negada', motivo: 'Janela conflita com o fechamento' }),
    )
  })

  it('GMUD encerrada ou já negada não aceita decisão', () => {
    renderCard({ areas: [area({ podeDecidir: true })], closed: true })
    expect(screen.queryByRole('button', { name: /^Aprovar$/ })).toBeNull()
  })

  it('área decidida mostra quem decidiu e o motivo', () => {
    renderCard({
      statusAreas: 'aprovada',
      areas: [
        area({
          status: 'aprovada',
          decidedByName: 'Comitê Teste',
          decidedAt: '2026-12-02T12:00:00.000Z',
          motivo: 'Aprovada junto com a aprovação do Comitê',
        }),
      ],
    })
    expect(screen.getByText(/Comitê Teste/)).toBeTruthy()
    expect(screen.getByText(/Aprovada junto com a aprovação do Comitê/)).toBeTruthy()
  })
})
