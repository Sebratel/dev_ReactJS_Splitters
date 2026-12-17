import { describe, expect, it } from 'vitest'
import { collectSplitterCodes } from '@/features/massiva/api/massivaSplitterGuard'

describe('collectSplitterCodes', () => {
  it('junta os códigos das rotas sem repetir nem vazios', () => {
    const codes = collectSplitterCodes([
      { effectiveSplitterDisplay: [{ code: 'S1' }, { code: ' S2 ' }] },
      { effectiveSplitterDisplay: [{ code: 'S1' }, { code: '' }] },
    ])
    expect(codes).toEqual(['S1', 'S2'])
  })

  it('sem rotas devolve lista vazia', () => {
    expect(collectSplitterCodes([])).toEqual([])
  })
})
