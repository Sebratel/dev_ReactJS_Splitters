# Segredos no HashiCorp Vault

Os dois containers podem ler as suas variáveis do Vault ao iniciar, em vez do Portainer.

## Como funciona

- Liga sozinho quando `VAULT_ROLE_ID` está na stack. Sem ele, valem as variáveis do Portainer, como antes.
- **Backend:** `server/vaultEnv.js` corre antes do `index.js` e coloca todas as chaves em `process.env`.
- **Frontend (nginx):** `docker-entrypoint.sh` lê só `GATEWAY_ORIGIN`, `GATEWAY_BASIC_AUTH_USER`,
  `GATEWAY_BASIC_AUTH_PASSWORD` e `AUTOISP_ORIGIN`.
- O valor do Vault vence a variável da stack de mesmo nome. Chave vazia no Vault é ignorada.
- Vault bloqueado, inacessível ou IDs errados: os containers **não sobem**. Depois de reiniciar o host, desbloqueie
  o Vault primeiro. Se ele cair com a aplicação no ar, nada acontece: a leitura é feita só ao iniciar.

## O que fica no Portainer

| Variável | Motivo |
|---|---|
| `VAULT_ROLE_ID`, `VAULT_SECRET_ID`, `VAULT_SECRET_PATH` | Acesso ao Vault. O caminho é por ambiente (`splitters/staging`). |
| `VITE_*` | Entram no JavaScript quando a imagem é construída. São públicas: qualquer visitante as vê no navegador. |
| `BACKEND_PORT`, `FRONTEND_PORT`, `SPLITTERS_NETWORK_NAME` | Lidas pelo Docker Compose, antes de os containers existirem. |
| `ELASTIC_APM_*` | O agente APM inicia antes da leitura do Vault. |

## Configuração (uma vez por ambiente)

No console do container do Vault (`/bin/ash`), com um token de administrador. Troque `staging` pelo ambiente:

```sh
vault policy write splitters-staging - <<'POLICY'
path "secret/data/splitters/staging" {
  capabilities = ["read"]
}
POLICY
vault write auth/approle/role/splitters-staging token_policies=splitters-staging token_ttl=1h token_max_ttl=4h
read -rs J; printf %s "$J" | vault kv put -mount=secret splitters/staging -    # cole o JSON com Ctrl+Shift+V
vault read -field=role_id auth/approle/role/splitters-staging/role-id
vault write -f -field=secret_id auth/approle/role/splitters-staging/secret-id
```

Coloque os dois IDs e `VAULT_SECRET_PATH` na stack, **mantendo as outras variáveis**, e atualize. O log do backend mostra
`[vault] N variáveis carregadas do Vault.` Só depois de conferir as telas remova as antigas.

**Voltar atrás:** remova `VAULT_ROLE_ID` da stack. Depois da limpeza, recoloque antes as variáveis antigas.
