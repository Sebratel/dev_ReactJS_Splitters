import { describe, expect, it } from 'vitest'
import { isExpectedMassivaCatalogTitle } from '@/features/massiva/lib/massivaCatalogTitle'
import { isReleaseReasonValid, markReleasedOpening } from '@/features/massiva/lib/markReleasedOpening'
import type { MassivaOpenFinalContext } from '@/features/massiva/model/massivaOpenReadiness'

const context = {
  operatorName: 'Ana',
  operatorEmail: 'ana@exemplo.test',
  assignmentDescription: 'Descrição técnica',
  plan: { requests: [{ authenticationAccessPointCode: 'AP-1', assignmentTitle: 'Massiva AP-1' }] },
} as unknown as MassivaOpenFinalContext

describe('Liberação de abertura em splitter ocupado', () => {
  it('Dado um relato, Quando a abertura é liberada, Então a massiva fica marcada e leva o relato', () => {
    const marked = markReleasedOpening(context, { reason: ' Outro cabo rompido ', protocols: [1972324] })

    expect(marked.splitterOverride).toEqual({ justification: 'Outro cabo rompido' })
    expect(marked.plan.requests[0]?.assignmentTitle).toBe('Massiva AP-1 [LIBERADA]')
    expect(marked.assignmentDescription).toContain('massiva 1972324 já aberta no splitter')
    expect(marked.assignmentDescription).toContain('Relato de Ana: Outro cabo rompido')
    expect(marked.assignmentDescription).toMatch(/Descrição técnica$/)
  })

  it('Dado um título marcado, Quando o painel classifica, Então continua no catálogo', () => {
    expect(isExpectedMassivaCatalogTitle('Registro Incidente de Rede [LIBERADA]')).toBe(true)
    expect(isExpectedMassivaCatalogTitle('Outro assunto [LIBERADA]')).toBe(false)
  })

  it('Dado um relato curto, Quando conferido, Então não libera', () => {
    expect(isReleaseReasonValid('  curto  ')).toBe(false)
    expect(isReleaseReasonValid('queda em outro cabo')).toBe(true)
  })
})
