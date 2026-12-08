import { describe, expect, it } from 'vitest'
import { corpoGmud } from '@/features/gmud/api/createGmud'

describe('corpoGmud', () => {
  it('Rede Externa mantém o POP/Site', () => {
    const form = { categoria: 'rede_externa', popSite: 'CANIG' }
    expect(corpoGmud(form).popSite).toBe('CANIG')
  })

  it('Sistemas Internos e Externos não levam o POP/Site que sobrou ao trocar de categoria', () => {
    expect(corpoGmud({ categoria: 'sistemas_internos', popSite: 'CANIG' }).popSite).toBe('')
    expect(corpoGmud({ categoria: 'sistemas_externos', popSite: 'CANIG' }).popSite).toBe('')
  })

  it('não altera o formulário original', () => {
    const form = { categoria: 'sistemas_internos', popSite: 'CANIG' }
    corpoGmud(form)
    expect(form.popSite).toBe('CANIG')
  })
})
