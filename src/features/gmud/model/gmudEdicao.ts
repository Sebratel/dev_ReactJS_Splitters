import type { GmudDetailRequest } from '@/features/gmud/api/gmudDetail'
import {
  emptyGmudForm,
  emptyGmudSistemasExternosData,
  emptyGmudSistemasInternosData,
  GMUD_AMBIENTE_OPTIONS,
  type GmudCategoria,
  type GmudFormState,
  type GmudSistemasExternosData,
  type GmudSistemasInternosData,
} from '@/features/gmud/model/gmudForm'
import { rotasFromCategoriaData } from '@/features/gmud/model/gmudEscopoRede'
import { normalizeClientesSemSplitter } from '@/features/gmud/model/gmudClientesSemSplitter'

/**
 * Edição da GMUD antes da decisão do Comitê: reabre o formulário com o que foi gravado.
 * O que não é gravado (observações livres do relato) volta vazio; o texto original do protocolo
 * no Elleven não é reescrito (as mudanças vão como relato).
 */

const AMBIENTES = new Set<string>(GMUD_AMBIENTE_OPTIONS)
const PREFIXO_OUTRO = 'Outro: '

const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const data10 = (v: string | null | undefined): string => (v ?? '').slice(0, 10)
const hora5 = (v: string | null | undefined): string => (v ?? '').slice(0, 5)

/** 1234.5 -> "1.234,50" (mesmo formato do campo "Valor investido"). */
function valorParaCampo(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return ''
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(valor)
}

function categoriaDe(valor: string | null): GmudCategoria {
  return valor === 'sistemas_internos' || valor === 'sistemas_externos' ? valor : 'rede_externa'
}

export type GmudEdicaoInicial = {
  form: GmudFormState
  si: GmudSistemasInternosData
  se: GmudSistemasExternosData
  /** Série da Pré-aprovada repetida: preservada ao gravar a edição. */
  serie: unknown
}

export function formFromGmudRequest(r: GmudDetailRequest): GmudEdicaoInicial {
  const categoria = categoriaDe(r.categoria)
  const cd = (r.categoriaData ?? {}) as unknown as Record<string, unknown>
  const ambientes = r.ambienteAfetado ?? []
  const outro = ambientes.find((a) => a.startsWith(PREFIXO_OUTRO))
  const rotas = rotasFromCategoriaData(cd as Parameters<typeof rotasFromCategoriaData>[0])

  const base = emptyGmudForm(text(r.solicitanteEmail), text(r.solicitanteNome))
  const form: GmudFormState = {
    ...base,
    categoria,
    voalleProtocol: String(r.voalleProtocol ?? ''),
    tipo: text(r.tipo),
    assunto: text(r.assunto),
    titulo: text(r.titulo),
    descricao: text(r.descricao),
    popSite: text(r.popSite),
    escopoRotas: categoria === 'rede_externa' ? rotas : [],
    // GMUD antiga (sem a marca) valia para o site inteiro quando não havia rota.
    escopoSiteInteiro: typeof cd.escopoSiteInteiro === 'boolean' ? cd.escopoSiteInteiro : rotas.length === 0,
    areaSolicitante: text(r.areaSolicitante),
    riscoNaoImplementacao: text(r.riscoNaoImplementacao),
    ambienteAfetado: ambientes.filter((a) => AMBIENTES.has(a)),
    ambienteOutro: outro ? outro.slice(PREFIXO_OUTRO.length) : '',
    comunicaCliente: text(r.comunicaCliente),
    clientesSemSplitter: normalizeClientesSemSplitter(Array.isArray(cd.clientesSemSplitter) ? (cd.clientesSemSplitter as never) : []),
    clientesManuais: text(cd.clientesManuais),
    impactoParada: text(r.impactoParada),
    tipoIndisponibilidade: categoria === 'rede_externa' ? text(cd.tipoIndisponibilidade) : '',
    duracaoEstimada: categoria === 'rede_externa' ? text(cd.duracaoEstimada) : '',
    planoExecucao: text(r.planoExecucao),
    riscoExecucao: text(r.riscoExecucao),
    recursosAdministrativos: r.recursosAdministrativos ?? {},
    planoRollback: text(r.planoRollback),
    dataInicio: data10(r.dataInicio),
    horaInicio: hora5(r.horaInicio),
    dataFim: data10(r.dataFim),
    horaFim: hora5(r.horaFim),
    listaClientesCor: text(r.listaClientesCor),
    valorInvestido: valorParaCampo(r.valorInvestido),
  }
  return {
    form,
    si: categoria === 'sistemas_internos' ? { ...emptyGmudSistemasInternosData(), ...(cd as Partial<GmudSistemasInternosData>) } : emptyGmudSistemasInternosData(),
    se: categoria === 'sistemas_externos' ? { ...emptyGmudSistemasExternosData(), ...(cd as Partial<GmudSistemasExternosData>) } : emptyGmudSistemasExternosData(),
    serie: cd.serie ?? null,
  }
}
