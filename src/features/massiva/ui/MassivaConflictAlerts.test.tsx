import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MassivaClientConflictsAlert } from '@/features/massiva/ui/MassivaClientConflictsAlert'
import { MassivaSplitterConflictsAlert } from '@/features/massiva/ui/MassivaSplitterConflictsAlert'

const clientConflicts = {
  contractIds: [1],
  events: [
    { origin: 'massiva' as const, protocol: 1963526, title: '', finishDate: null, clients: [{ contractId: 1, pppoe: 'a' }] },
  ],
}

describe('MassivaClientConflictsAlert', () => {
  it('com a abertura bloqueada por splitter, não diz que dá para abrir', () => {
    const props = { conflicts: clientConflicts, includeAnyway: false, onIncludeAnywayChange: () => {} }
    const { rerender } = render(<MassivaClientConflictsAlert {...props} />)
    expect(screen.getByText(/não impede a abertura/i)).toBeInTheDocument()
    rerender(<MassivaClientConflictsAlert {...props} openingBlocked />)
    expect(screen.queryByText(/não impede a abertura/i)).not.toBeInTheDocument()
    expect(screen.getByText(/também libera o splitter/i)).toBeInTheDocument()
  })
})

describe('Relato da liberação', () => {
  const base = { conflicts: { contractIds: [], events: [] }, onIncludeAnywayChange: () => {} }

  it('Dado splitter ocupado, Quando a caixa está marcada, Então pede o relato', () => {
    render(<MassivaClientConflictsAlert {...base} splitterBusy includeAnyway />)
    expect(screen.getByLabelText(/relato da liberação/i)).toBeInTheDocument()
    expect(screen.getByText(/pelo menos 10 caracteres/i)).toBeInTheDocument()
  })

  it('Dado splitter ocupado, Quando a caixa está desmarcada, Então oferece a caixa sem pedir relato', () => {
    render(<MassivaClientConflictsAlert {...base} splitterBusy includeAnyway={false} />)
    expect(screen.getByRole('checkbox')).toBeInTheDocument()
    expect(screen.queryByLabelText(/relato da liberação/i)).not.toBeInTheDocument()
  })
})

describe('MassivaSplitterConflictsAlert', () => {
  const massiva = { protocol: 1963526, title: 'Registro Massivas', splitterCodes: ['S1', 'S2'] }
  const labelByCode = new Map([['S1', 'NHO-C-1']])

  it('mostra a massiva e os splitters ocupados, pelo rótulo quando houver', () => {
    render(
      <MassivaSplitterConflictsAlert
        conflicts={{ massivas: [massiva], gmuds: [], canOverride: false }}
        labelByCode={labelByCode}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('1963526')
    expect(screen.getByText('NHO-C-1, S2')).toBeInTheDocument()
    expect(screen.queryByText(/administrador/i)).not.toBeInTheDocument()
  })

  it('admin vê que pode justificar; GMUD em execução também aparece', () => {
    render(
      <MassivaSplitterConflictsAlert
        conflicts={{ massivas: [], gmuds: [{ protocol: 20, title: '', popSite: 'NHOPN' }], canOverride: true }}
        labelByCode={labelByCode}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('NHOPN')
    expect(screen.getByText(/administrador/i)).toBeInTheDocument()
  })

  it('massiva e GMUD juntas: orienta sobre as duas', () => {
    render(
      <MassivaSplitterConflictsAlert
        conflicts={{ massivas: [massiva], gmuds: [{ protocol: 20, title: '', popSite: 'NHOPN' }], canOverride: false }}
        labelByCode={labelByCode}
      />,
    )
    expect(screen.getByText(/tire esses splitters.*também é preciso aguardar o fim da GMUD/i)).toBeInTheDocument()
  })

  it('sem conflito não mostra nada', () => {
    const { container } = render(
      <MassivaSplitterConflictsAlert conflicts={{ massivas: [], gmuds: [], canOverride: true }} labelByCode={labelByCode} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
