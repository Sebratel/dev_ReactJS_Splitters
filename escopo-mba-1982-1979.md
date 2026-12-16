# Escopo proposto — MBA-1982 e MBA-1979 (Splitters / Massivas)

> Rascunho baseado no código e no ERP. Os docs de escopo do Google (protocolos 1879356 e 1879794) não puderam ser lidos (acesso negado), então as "Decisões em aberto" precisam de confirmação com o Aldex antes de implementar.

## MBA-1982 — Cancelamento em cascata na requisição massiva e infraestrutura (protocolo 1879356)

### Situação atual
- Cancelar a massiva já cancela o protocolo de infra ligado a ela: `POST /api/massiva/finalize` (`server/index.js`, passo 2b, `cancelLinkedInfraProtocol` em `server/lib/massivaEllevenClose.js`) e o fallback do navegador (`src/features/massiva/api/cancelMassivaTicket.ts`).
- O vínculo massiva → infra é lido de `massiva_history.infra_protocol` / `infra_assignment_id` (`getInfraLinkByProtocol`).
- Falha na infra vira aviso para o operador cancelar à mão (a massiva já está cancelada).

### Lacunas
1. **Sentido contrário:** cancelar a infra diretamente não cancela a massiva vinculada.
2. **Cancelamento só no Elleven:** se alguém cancela o protocolo direto no Elleven, o histórico local continua `aberta` (a conferência com o Elleven existe — `massivaConferenciaElleven.js` — mas não cascateia).
3. **Falha parcial sem reprocesso:** infra que falhou ao cancelar vira só um aviso na tela; não há registro nem nova tentativa.
4. **Eventos ligados:** não há cascata para outros eventos que dependem da massiva (ex.: GMUD vinculada), caso o doc peça isso.

### Proposta
- Criar o cancelamento reverso: ao cancelar um protocolo de infra que tem massiva vinculada (busca por `infra_assignment_id`), cancelar a massiva com a mesma descrição padrão ("Cancelado junto com a infra …"), com guarda contra laço (um lado já cancelado não dispara o outro).
- Registrar o resultado da cascata no histórico local (campo/auditoria) para permitir nova tentativa quando a parte secundária falhar.
- Estender a conferência com o Elleven para detectar par massiva/infra com status divergente.
- Testes: unitários em `massivaEllevenClose` (ida, volta, laço, falha parcial) e no endpoint `finalize`.

### Decisões em aberto
- "Infraestrutura" no título significa só o protocolo de infra aberto junto, ou também outros eventos?
- Encerrar (não cancelar) a massiva deve mexer na infra? Hoje não mexe.
- Cancelar deve exigir confirmação mostrando o que será cancelado junto?

---

## MBA-1979 — Prevenção de duplicidade por CTO/PON e bloqueio concorrente de massivas (protocolo 1879794)

### Situação atual
- A única regra é **por cliente**: quem já está em outro evento aberto não vai junto no novo e o operador é avisado (`massivaClientConflicts.js`, `massivaClientConflictsStore.js`, `POST /api/massiva/clientes-em-evento`). A abertura nunca é bloqueada.
- Não há checagem de CTO/PON/splitter na abertura (`POST /api/massiva/history/open` → `registerOpenBatch`). `massiva_history_splitters` guarda `splitter_code` por massiva, mas nada impede dois eventos abertos no mesmo código.
- A trava concorrente (`server/rowLock.js`) é em memória, por protocolo, e só evita linha duplicada no histórico; vale para um único processo Node.
- Não encontrei índice único que proteja contra duplicidade.
- Não revisei o gateway Java; ele pode ter regra própria.

### Proposta
1. **Regra de duplicidade por CTO/PON:** antes de abrir, consultar massivas **abertas** (`massiva_history.status = aberta`) que tenham algum dos mesmos `splitter_code`/CTO/PON; listar conflitos (protocolo, título, abertura) e **bloquear** a abertura, com exceção explícita para perfil autorizado (override com justificativa registrada).
2. **Bloqueio concorrente que sobreviva a réplicas:** trava no banco (tabela de reserva por CTO/PON com chave única, ou `GET_LOCK` do MySQL), adquirida na abertura e liberada no encerramento/cancelamento, com expiração para evitar trava eterna se o processo cair.
3. **Reserva antecipada:** adquirir a trava antes de chamar o Elleven (hoje a gravação local ocorre depois), para duas pessoas não abrirem a mesma área ao mesmo tempo.
4. **Mensagem clara no front:** na tela de abertura, mostrar quem/qual protocolo já ocupa a CTO/PON.
5. **Backfill/auditoria:** consulta para listar duplicidades já existentes antes de aplicar o índice único.
6. Testes: unitários da regra pura (no estilo de `massivaClientConflicts.test.ts`), concorrência (duas aberturas simultâneas) e liberação da trava em cancelar/encerrar/erro.

### Decisões em aberto
- Qual é a chave de duplicidade: `splitter_code`, CTO, PON, ou combinação? (o histórico hoje só guarda `splitter_code` + rótulo.)
- O bloqueio é rígido ou só aviso com override? Quem pode fazer override?
- Massivas na mesma PON mas em CTOs diferentes são conflito?
- A regra vale também para GMUD com escopo de rede sobreposto?
- Onde fica a fonte da verdade: BFF Node, gateway Java ou ambos?

---

## Ordem sugerida
1. Confirmar as decisões em aberto com o Aldex (e liberar os docs de escopo para o e-mail desenvolvimento@sebratel.com.br ou para o Israel).
2. MBA-1982 (menor, mexe em pontos já existentes).
3. MBA-1979 (exige decisão de modelo de dados e provável migração).
