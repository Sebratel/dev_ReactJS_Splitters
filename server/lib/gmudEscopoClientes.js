/**
 * Entrada, cache e limite de uso das consultas de clientes impactados feitas ENQUANTO o formulário é
 * preenchido (estimativa e lista do popup). O escopo vem do navegador, então é validado e normalizado
 * antes de chegar ao gateway, e as respostas repetidas saem de um cache curto.
 */
import { normalizeEscopoRede } from './gmudEscopoRede.js';
import { normalizeClientesSemSplitter } from './gmudClientesSemSplitter.js';

export const ESCOPO_MAX_ROTAS = 100;
export const ESCOPO_MAX_CLIENTES_SEM_SPLITTER = 500;
const POP_SITE_MAX = 200;

const text = (v) => String(v ?? '').trim();

/**
 * Valida e normaliza o escopo enviado pelo formulário. Devolve `{ ok: true, escopo }` ou `{ ok: false, message }`.
 * `escopo.escopoSiteInteiro` só é true quando o formulário manda `true` (sem o campo, escolher só o POP/Site não
 * impacta ninguém — a mesma regra da estimativa).
 */
export function validarEscopoClientes(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (b.popSite !== undefined && typeof b.popSite !== 'string') return { ok: false, message: 'POP/Site inválido.' };
  const popSite = text(b.popSite);
  if (popSite.length > POP_SITE_MAX) return { ok: false, message: 'POP/Site inválido.' };

  if (b.escopoRotas !== undefined && !Array.isArray(b.escopoRotas)) return { ok: false, message: 'Rotas inválidas.' };
  if (b.clientesSemSplitter !== undefined && !Array.isArray(b.clientesSemSplitter)) {
    return { ok: false, message: 'Clientes escolhidos inválidos.' };
  }
  const rotasBrutas = b.escopoRotas ?? [];
  const clientesBrutos = b.clientesSemSplitter ?? [];
  if (rotasBrutas.length > ESCOPO_MAX_ROTAS) return { ok: false, message: `Informe no máximo ${ESCOPO_MAX_ROTAS} rotas.` };
  if (clientesBrutos.length > ESCOPO_MAX_CLIENTES_SEM_SPLITTER) {
    return { ok: false, message: `Informe no máximo ${ESCOPO_MAX_CLIENTES_SEM_SPLITTER} clientes escolhidos à mão.` };
  }

  const escopoRotas = rotasBrutas.map(normalizeEscopoRede).filter(Boolean);
  if (escopoRotas.length !== rotasBrutas.length) return { ok: false, message: 'Há rotas sem ponto de acesso.' };
  const clientesSemSplitter = normalizeClientesSemSplitter({ clientesSemSplitter: clientesBrutos });
  return {
    ok: true,
    escopo: { popSite, escopoRotas, escopoSiteInteiro: b.escopoSiteInteiro === true, clientesSemSplitter },
  };
}

/** Chave estável do escopo normalizado (cache). */
export function chaveEscopoClientes(escopo) {
  return JSON.stringify([escopo.popSite, escopo.escopoSiteInteiro, escopo.escopoRotas, escopo.clientesSemSplitter]);
}

/** Cache em memória com validade curta e teto de entradas (descarta a mais antiga). */
export function createCacheCurto({ ttlMs = 60_000, maxEntradas = 20, agora = Date.now } = {}) {
  const mapa = new Map();
  return {
    get(chave) {
      const e = mapa.get(chave);
      if (!e) return undefined;
      if (agora() - e.em >= ttlMs) {
        mapa.delete(chave);
        return undefined;
      }
      return e.valor;
    },
    set(chave, valor) {
      mapa.delete(chave);
      mapa.set(chave, { valor, em: agora() });
      while (mapa.size > maxEntradas) mapa.delete(mapa.keys().next().value);
    },
    get size() {
      return mapa.size;
    },
  };
}

/** Limite de chamadas por chave (usuário) numa janela fixa. `tentar` devolve false quando estourou. */
export function createLimitador({ max = 30, janelaMs = 60_000, agora = Date.now } = {}) {
  const mapa = new Map();
  return {
    tentar(chave) {
      const t = agora();
      const atual = mapa.get(chave);
      if (!atual || t - atual.inicio >= janelaMs) {
        mapa.set(chave, { inicio: t, n: 1 });
        if (mapa.size > 1000) {
          for (const [k, v] of mapa) if (t - v.inicio >= janelaMs) mapa.delete(k);
        }
        return true;
      }
      atual.n += 1;
      return atual.n <= max;
    },
  };
}
