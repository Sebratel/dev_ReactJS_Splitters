/**
 * POP/Site só existe na Rede Externa. O formulário guarda o valor ao trocar de categoria, então ele pode
 * chegar preenchido numa GMUD de Sistemas Internos/Externos (e vazar para o aviso, a agenda e os indicadores).
 */
export function popSiteDaCategoria(categoria, popSite) {
  return String(categoria ?? '').trim() === 'rede_externa' ? String(popSite ?? '') : '';
}
