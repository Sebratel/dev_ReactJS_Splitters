import { beforeAll, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GmudNewScreen } from '@/features/gmud/ui/GmudNewScreen'
import { emptyGmudForm, emptyGmudSistemasExternosData, emptyGmudSistemasInternosData } from '@/features/gmud/model/gmudForm'

// Sem Firebase real: carregar o módulo de verdade entra na cobertura do núcleo (limiar de 100%) sem ser testado ali.
vi.mock('@/shared/config/firebase', () => ({ firebaseApp: null, firebaseAuth: null, firestoreDb: null }))

vi.mock('@/shared/api/fetchWithSessionAuth', () => ({
  fetchWithSessionAuth: async () =>
    new Response(JSON.stringify({ success: true, data: { items: [], pronto: false, applicable: true } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
}))

// O jsdom não implementa scrollIntoView; a tela o chama (com atraso) ao trocar de etapa.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn()
})

function renderEdicao(dataInicio: string) {
  const form = {
    ...emptyGmudForm('ana@sebratel.com.br', 'Ana'),
    categoria: 'rede_externa' as const,
    tipo: 'Programada',
    assunto: 'Manutenção programada',
    titulo: 'OLT 01 - NHOCE',
    popSite: 'NHOCE',
    areaSolicitante: 'T&TI/CGR',
    dataInicio,
    horaInicio: '05:00',
    dataFim: dataInicio,
    horaFim: '08:00',
  }
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <GmudNewScreen
          edicao={{
            protocol: 1,
            inicial: { form, si: emptyGmudSistemasInternosData(), se: emptyGmudSistemasExternosData(), serie: null },
            assignmentId: null,
            incidentStatusId: null,
          }}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('editar GMUD Programada com data anterior à data mínima de hoje', () => {
  it('o Próximo avança: a data mínima não vale enquanto a data de início não for mexida', async () => {
    renderEdicao('2020-01-06')
    await userEvent.click(screen.getByRole('button', { name: 'Próximo' }))
    expect(screen.getByText('Descrição da atividade *')).toBeInTheDocument()
  })

  it('o formulário não depende da validação nativa do navegador (campo oculto inválido travava o envio)', () => {
    renderEdicao('2020-01-06')
    expect(document.querySelector('form')?.noValidate).toBe(true)
  })
})
