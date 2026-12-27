import { ApiError } from '@/shared/api/apiError'
import { bffClient } from '@/shared/api/bffClient'
import { env } from '@/shared/config/env'

/**
 * Gravações de massiva no splitters-service: uma única chamada grava no Elleven e no MariaDB do Splitters,
 * ou em nenhum dos dois. O navegador não precisa mais chamar os dois lados nem depender de sincronização.
 */
const BASE_PATH = '/api/v1/splitters/massivas'

/**
 * O serviço pode esperar o Elleven, conferir o status no ERP e desfazer a operação antes de responder.
 * Desistir antes disso deixaria o operador sem saber o resultado. Igual ao limite do nginx.
 */
const TIMEOUT_MS = 120_000

/** Falha explicada pelo serviço. A mensagem já diz em que estado ficaram o Elleven e o Splitters. */
export class MassivaServiceError extends Error {
  override readonly name = 'MassivaServiceError'
  readonly code: string
  /** Conflito de splitter que um administrador pode liberar com justificativa. */
  readonly canOverride: boolean

  constructor(code: string, message: string, canOverride = false) {
    super(message)
    this.code = code
    this.canOverride = canOverride
  }
}

export function usesMassivaSplittersService(): boolean {
  return env.massivaSplittersService
}

/** Sem `code` a resposta não veio do serviço (proxy, gateway fora, tempo esgotado): mantém o erro original. */
function explainFailure(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error
  try {
    const { code, message, data } = JSON.parse(error.body) as {
      code?: unknown
      message?: unknown
      data?: { canOverride?: unknown } | null
    }
    if (typeof code === 'string' && typeof message === 'string' && message.trim() !== '') {
      return new MassivaServiceError(code, message.trim(), data?.canOverride === true)
    }
  } catch {
    // corpo não era JSON
  }
  return error
}

export async function requestMassivaSplittersService<T>(input: {
  path: string
  method: 'GET' | 'POST' | 'PATCH'
  body?: unknown
  idempotencyKey?: string
  signal?: AbortSignal
  timeoutMs?: number
}): Promise<T> {
  try {
    return await bffClient.request<T>({
      path: `${BASE_PATH}${input.path}`,
      method: input.method,
      body: input.body,
      headers: input.idempotencyKey ? { 'Idempotency-Key': input.idempotencyKey } : undefined,
      signal: input.signal,
      timeoutMs: input.timeoutMs ?? TIMEOUT_MS,
    })
  } catch (error) {
    throw explainFailure(error)
  }
}
