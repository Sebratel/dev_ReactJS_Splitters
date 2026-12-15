/**
 * Regras puras do aviso de 7 dias aos clientes corporativos (GET /api/gmud/corporate-hsm-preview, lido pelo
 * fluxo AUT_GMUD_HSM_CORPORATIVO_D7 do n8n, que dispara um WhatsApp por cliente). Sem banco e sem rede.
 */

const text = (v) => String(v ?? '').trim();

/**
 * A GMUD entra no aviso? Só GMUD de rede (categoria rede_externa, ou antiga sem categoria) e ainda aberta:
 * cancelada, negada ou concluída no Elleven não avisa ninguém, mesmo com o Comitê tendo aprovado antes.
 * Sistemas Internos/Externos não mexem na rede do cliente, mesmo que um POP/Site tenha ficado gravado.
 */
export function recebeHsmCorporativo(gmud) {
  if (!gmud || gmud.ellevenEncerradoEm) return false;
  const categoria = text(gmud.categoria);
  return categoria === '' || categoria === 'rede_externa';
}

/**
 * De onde saem os clientes: a mesma regra de `gmudClientsSource` (a lista que a tela mostra).
 * - `rotas`: a GMUD escolheu ponto de acesso, slot, PON ou splitter: só eles.
 * - `site`: sem rotas, vale o site inteiro quando a GMUD marcou "site inteiro" ou é antiga (sem o campo).
 * - `nenhum`: sem rotas e aberta pelo formulário novo sem marcar "site inteiro": escolher só o POP/Site
 *   não impacta cliente, então ninguém recebe.
 * @returns {'rotas' | 'site' | 'nenhum'}
 */
export function origemClientesHsm({ escopoRotas, escopoSiteInteiro } = {}) {
  if (Array.isArray(escopoRotas) && escopoRotas.length > 0) return 'rotas';
  return escopoSiteInteiro === false ? 'nenhum' : 'site';
}
