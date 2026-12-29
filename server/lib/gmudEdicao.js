/**
 * Edição da GMUD antes da decisão do Comitê (regras puras, sem banco nem rede).
 * Editar reabre o formulário e regrava os campos; aprovações, protocolo, tipo e categoria não mudam.
 */
import { parseValorInvestido } from './gmudMoney.js';

const norm = (v) => String(v ?? '').trim();
const json = (v) => JSON.stringify(v ?? null);

/** Campos comparados e o rótulo mostrado na linha do tempo e no relato do protocolo. */
const CAMPOS_TEXTO = [
  ['titulo', 'Título'],
  ['assunto', 'Assunto'],
  ['descricao', 'Descrição'],
  ['popSite', 'POP/Site'],
  ['solicitanteNome', 'Solicitante'],
  ['solicitanteEmail', 'E-mail do solicitante'],
  ['areaSolicitante', 'Área solicitante'],
  ['riscoNaoImplementacao', 'Risco da não implementação'],
  ['comunicaCliente', 'Comunica cliente'],
  ['impactoParada', 'Impacto de parada'],
  ['planoExecucao', 'Plano de execução'],
  ['riscoExecucao', 'Risco na execução'],
  ['planoRollback', 'Plano de rollback'],
  ['dataInicio', 'Data de início'],
  ['horaInicio', 'Hora de início'],
  ['dataFim', 'Data de fim'],
  ['horaFim', 'Hora de fim'],
  ['listaClientesCor', 'Lista de clientes ao COR'],
];

const CAMPOS_JSON = [
  ['ambienteAfetado', 'Ambiente afetado'],
  ['recursosAdministrativos', 'Recursos administrativos'],
  ['categoriaData', 'Abrangência e dados da categoria'],
];

const hora = (v) => norm(v).slice(0, 5);
const data = (v) => norm(v).slice(0, 10);

/** Rótulos dos campos que mudaram entre a GMUD gravada (`antes`) e o que veio do formulário (`depois`). */
export function camposAlterados(antes, depois) {
  const a = antes ?? {};
  const d = depois ?? {};
  const mudou = [];
  for (const [key, label] of CAMPOS_TEXTO) {
    const fn = key.startsWith('hora') ? hora : key.startsWith('data') ? data : norm;
    if (fn(a[key]) !== fn(d[key])) mudou.push(label);
  }
  for (const [key, label] of CAMPOS_JSON) {
    if (json(a[key]) !== json(d[key])) mudou.push(label);
  }
  const va = a.valorInvestido === null || a.valorInvestido === undefined ? null : Number(a.valorInvestido);
  const vd = parseValorInvestido(d.valorInvestido);
  if ((va ?? null) !== (vd ?? null)) mudou.push('Valor investido');
  return mudou;
}

/**
 * Formulário de criação enviado para um protocolo que já tem linha gravada. Só passa quando a linha ainda não veio
 * do formulário: nasceu da decisão do Comitê sobre uma GMUD aberta direto no Voalle (sem tipo, título nem autor).
 * GMUD já registrada muda pela edição, que tem as travas dela (Comitê, datas e áreas) e fica como "editada" na
 * linha do tempo. Sem isso, um reenvio regravava POP/Site e janela de uma GMUD já aprovada. Devolve o motivo ou null.
 */
export function motivoSemReenvio(existing) {
  if (!existing) return null;
  const registrada = [existing.createdByEmail, existing.tipo, existing.titulo].some((v) => norm(v) !== '');
  if (!registrada) return null;
  return 'Esta GMUD já está registrada. Para mudar os dados, use Editar (só enquanto o Comitê não decide).';
}

/** Só enquanto o Comitê não decidiu e o protocolo está aberto. Devolve o motivo do bloqueio ou null. */
export function motivoSemEdicao(existing) {
  if (!existing) return 'GMUD não encontrada.';
  if (existing.ellevenEncerradoEm) return 'A GMUD já foi encerrada e não pode mais ser editada.';
  if (norm(existing.statusComite) !== 'pendente') return 'O Comitê já decidiu esta GMUD, então ela não pode mais ser editada.';
  return null;
}
