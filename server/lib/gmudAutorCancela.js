/**
 * Autor da GMUD cancelando a própria: quem abriu (created_by_email) ou o solicitante
 * (solicitante_email) pode CANCELAR sem ter a permissão do Comitê (canApproveGmud).
 * Vale só para o cancelamento: aprovar, concluir, CAB/RNC e demais ações seguem com o Comitê.
 */

const norm = (v) => String(v ?? '').trim().toLowerCase();

/** O e-mail é o do autor (quem abriu) ou do solicitante da GMUD. */
export function ehAutorDaGmud(request, email) {
  const quem = norm(email);
  if (quem === '' || !request) return false;
  return norm(request.createdByEmail) === quem || norm(request.solicitanteEmail) === quem;
}

/** O corpo pede SÓ o cancelamento (nada de decisão, execução, CAB ou RNC junto). */
export function ehSomenteCancelamento(body) {
  const b = body ?? {};
  if (String(b.ellevenEncerrado?.status ?? '') !== 'cancelada') return false;
  const vazio = (v) => v === undefined || v === null || v === '';
  return vazio(b.statusComite) && vazio(b.statusExec) && vazio(b.dataCab) && vazio(b.rnc);
}

/**
 * Estado em que o AUTOR ainda pode cancelar sozinho: protocolo aberto e execução não iniciada.
 * Encerrada, em execução ou concluída: só o Comitê (ou quem aprova) cancela. Devolve o motivo ou null.
 */
export function motivoAutorNaoPodeCancelar(request) {
  if (!request) return 'GMUD não encontrada.';
  if (request.ellevenEncerradoEm) return 'A GMUD já foi encerrada e não pode mais ser cancelada.';
  const exec = String(request.statusExec ?? '').trim();
  if (exec === 'em_execucao' || exec === 'concluida') {
    return 'A GMUD já está em execução ou concluída: somente o Comitê pode cancelá-la.';
  }
  return null;
}
