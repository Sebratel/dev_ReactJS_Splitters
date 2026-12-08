import { describe, expect, it } from 'vitest'
import { gmudAutorPodeCancelar, gmudCancelada, gmudEhAutor, gmudEncerrada, gmudPodeAvaliar, gmudPodeEditar } from '@/features/gmud/lib/gmudLifecycle'

const extra = (statusComite: string) => ({ statusComite }) as never

describe('GMUD cancelada no Voalle', () => {
  it('status do Voalle com "cancel" conta como cancelada, mesmo com o Comitê pendente', () => {
    const g = { extra: extra('pendente'), conclusionDate: null, status: 'Cancelado' }
    expect(gmudCancelada(g)).toBe(true)
    expect(gmudEncerrada(g)).toBe(true)
    expect(gmudPodeAvaliar(g)).toBe(false)
  })

  it('GMUD aberta com Comitê pendente continua avaliável', () => {
    const g = { extra: extra('pendente'), conclusionDate: null, status: 'Em andamento' }
    expect(gmudCancelada(g)).toBe(false)
    expect(gmudPodeAvaliar(g)).toBe(true)
  })
})

describe('autor da GMUD', () => {
  const req = { createdByEmail: 'Ana@sebratel.com.br', solicitanteEmail: 'beto@sebratel.com.br' }

  it('quem abriu e o solicitante contam como autor, sem diferenciar maiúsculas', () => {
    expect(gmudEhAutor(req, 'ana@sebratel.com.br')).toBe(true)
    expect(gmudEhAutor(req, ' BETO@sebratel.com.br ')).toBe(true)
  })

  it('outra pessoa, e-mail vazio ou GMUD sem dados não são autor', () => {
    expect(gmudEhAutor(req, 'outro@sebratel.com.br')).toBe(false)
    expect(gmudEhAutor(req, '')).toBe(false)
    expect(gmudEhAutor(null, 'ana@sebratel.com.br')).toBe(false)
    expect(gmudEhAutor({ createdByEmail: null, solicitanteEmail: null }, 'ana@sebratel.com.br')).toBe(false)
  })
})

describe('editar antes da decisão do Comitê', () => {
  const aberta = { conclusionDate: null }
  it('só enquanto o Comitê está pendente e o protocolo aberto', () => {
    expect(gmudPodeEditar({ ...aberta, extra: extra('pendente') })).toBe(true)
    expect(gmudPodeEditar({ ...aberta, extra: extra('aprovada') })).toBe(false)
    expect(gmudPodeEditar({ ...aberta, extra: extra('negada') })).toBe(false)
    expect(gmudPodeEditar({ conclusionDate: '2026-12-01', extra: extra('pendente') })).toBe(false)
  })
  it('GMUD legada (sem registro na plataforma) não edita', () => {
    expect(gmudPodeEditar({ ...aberta, extra: null })).toBe(false)
  })
})

describe('autor cancelando a própria GMUD', () => {
  const aberta = { conclusionDate: null }
  it('cancela antes da execução começar', () => {
    expect(gmudAutorPodeCancelar({ ...aberta, extra: { statusComite: 'pendente', statusExec: 'pendente' } as never })).toBe(true)
    expect(gmudAutorPodeCancelar({ ...aberta, extra: { statusComite: 'aprovada', statusExec: null } as never })).toBe(true)
  })
  it('em execução ou encerrada, só o Comitê cancela', () => {
    expect(gmudAutorPodeCancelar({ ...aberta, extra: { statusComite: 'aprovada', statusExec: 'em_execucao' } as never })).toBe(false)
    expect(gmudAutorPodeCancelar({ ...aberta, extra: { statusComite: 'aprovada', statusExec: 'concluida' } as never })).toBe(false)
    expect(gmudAutorPodeCancelar({ ...aberta, extra: null })).toBe(false)
  })
})
