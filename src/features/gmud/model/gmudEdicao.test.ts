import { describe, expect, it } from 'vitest'
import { formFromGmudRequest } from '@/features/gmud/model/gmudEdicao'
import type { GmudDetailRequest } from '@/features/gmud/api/gmudDetail'

const base = {
  voalleProtocol: 1911668,
  assignmentId: 55,
  tipo: 'Programada',
  assunto: 'Manutenção preventiva',
  categoria: 'rede_externa',
  categoriaData: null,
  titulo: 'Troca de OLT',
  descricao: 'Trocar a placa',
  popSite: 'NHOPN',
  solicitanteNome: 'Ana',
  solicitanteEmail: 'ana@sebratel.com.br',
  areaSolicitante: 'T&TI/COR',
  riscoNaoImplementacao: 'Falha',
  ambienteAfetado: ['Rede de acesso/OLTs', 'Outro: Cliente X'],
  comunicaCliente: 'Sim',
  impactoParada: 'Sim',
  planoExecucao: 'Passo 1',
  riscoExecucao: 'Baixo',
  recursosAdministrativos: { 'T&TI/COR': 'executor' },
  planoRollback: 'Voltar',
  dataInicio: '2026-12-10',
  horaInicio: '22:00:00',
  dataFim: '2026-12-11',
  horaFim: '01:00:00',
  listaClientesCor: null,
  valorInvestido: 1234.5,
} as unknown as GmudDetailRequest

const com = (extra: Record<string, unknown>) => ({ ...base, ...extra }) as unknown as GmudDetailRequest

describe('formFromGmudRequest (editar antes da decisão do Comitê)', () => {
  it('reabre o formulário com o que foi gravado', () => {
    const { form } = formFromGmudRequest(base)
    expect(form).toMatchObject({
      categoria: 'rede_externa',
      voalleProtocol: '1911668',
      tipo: 'Programada',
      titulo: 'Troca de OLT',
      popSite: 'NHOPN',
      dataInicio: '2026-12-10',
      horaInicio: '22:00',
      horaFim: '01:00',
      valorInvestido: '1.234,50',
      ambienteAfetado: ['Rede de acesso/OLTs'],
      ambienteOutro: 'Cliente X',
      recursosAdministrativos: { 'T&TI/COR': 'executor' },
    })
  })

  it('Rede Externa: rotas, site inteiro, indisponibilidade e clientes escolhidos voltam; a série é guardada', () => {
    const categoriaData = {
      tipoIndisponibilidade: 'Parcial',
      duracaoEstimada: '2 horas',
      escopoSiteInteiro: false,
      escopoRotas: [{ apCode: 'AP-1', apTitle: 'OLT 01', slot: null, ports: [], splitters: [] }],
      clientesSemSplitter: [{ contractId: 77, nome: 'Empresa X', pppoe: '', tipo: 'ponto_a_ponto' }],
      clientesManuais: 'Obs',
      serie: { id: 's1', indice: 1, total: 2, intervaloDias: 15 },
    }
    const out = formFromGmudRequest(com({ categoriaData }))
    expect(out.form.tipoIndisponibilidade).toBe('Parcial')
    expect(out.form.escopoSiteInteiro).toBe(false)
    expect(out.form.escopoRotas).toHaveLength(1)
    expect(out.form.clientesSemSplitter.map((c) => c.contractId)).toEqual([77])
    expect(out.form.clientesManuais).toBe('Obs')
    expect(out.serie).toEqual({ id: 's1', indice: 1, total: 2, intervaloDias: 15 })
  })

  it('GMUD antiga sem a marca e sem rota continua valendo para o site inteiro', () => {
    expect(formFromGmudRequest(base).form.escopoSiteInteiro).toBe(true)
  })

  it('Sistemas Internos: os dados da categoria voltam para o formulário próprio', () => {
    const out = formFromGmudRequest(
      com({ categoria: 'sistemas_internos', categoriaData: { sistemaAfetado: 'ERP', areasImpactadas: ['T&TI/COR'] } }),
    )
    expect(out.form.categoria).toBe('sistemas_internos')
    expect(out.si.sistemaAfetado).toBe('ERP')
    expect(out.si.areasImpactadas).toEqual(['T&TI/COR'])
    expect(out.form.escopoRotas).toEqual([])
  })
})
