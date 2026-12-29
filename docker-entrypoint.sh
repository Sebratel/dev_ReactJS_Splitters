#!/bin/sh
# Entrypoint do container nginx do frontend.
# Gera snippets condicionais e substitui variáveis no template antes de iniciar o nginx.
set -e

# ── 0. Segredos no Vault (opcional — ver docs/VAULT.md) ───────────────────────
# Sem VAULT_ROLE_ID valem as variáveis da stack. Com ele, lê só as chaves que o nginx usa.
if [ -n "$VAULT_ROLE_ID" ]; then
  if [ -z "$VAULT_SECRET_ID" ] || [ -z "$VAULT_ADDR" ] || [ -z "$VAULT_SECRET_PATH" ]; then
    echo "[entrypoint] ERRO: com VAULT_ROLE_ID, defina VAULT_SECRET_ID, VAULT_ADDR e VAULT_SECRET_PATH." >&2
    exit 1
  fi
  # Credenciais vão por stdin (`@-`), nunca como argumento visível na lista de processos.
  VAULT_LOGIN=$(jq -n '{role_id: env.VAULT_ROLE_ID, secret_id: env.VAULT_SECRET_ID}' \
    | curl -fsS --max-time 10 -H 'Content-Type: application/json' --data @- "${VAULT_ADDR%/}/v1/auth/approle/login") \
    || { echo "[entrypoint] ERRO: login no Vault falhou. Container não iniciado." >&2; exit 1; }
  VAULT_DATA=$(printf '%s' "$VAULT_LOGIN" | jq -r '"X-Vault-Token: " + .auth.client_token' \
    | curl -fsS --max-time 10 -H @- "${VAULT_ADDR%/}/v1/secret/data/$VAULT_SECRET_PATH") \
    || { echo "[entrypoint] ERRO: leitura de secret/$VAULT_SECRET_PATH falhou. Container não iniciado." >&2; exit 1; }
  for VAULT_KEY in GATEWAY_ORIGIN GATEWAY_BASIC_AUTH_USER GATEWAY_BASIC_AUTH_PASSWORD AUTOISP_ORIGIN; do
    VAULT_VALUE=$(printf '%s' "$VAULT_DATA" | jq -r --arg k "$VAULT_KEY" '.data.data[$k] // empty')
    [ -z "$VAULT_VALUE" ] || export "$VAULT_KEY=$VAULT_VALUE"
  done
  unset VAULT_ROLE_ID VAULT_SECRET_ID VAULT_LOGIN VAULT_DATA VAULT_VALUE VAULT_KEY
  echo "[entrypoint] Credenciais do gateway lidas do Vault"
fi

# ── 1. Basic Auth para o gateway (server-side, sem popup no browser) ──────────
GATEWAY_AUTH_CONF=/etc/nginx/conf.d/gateway-auth.conf

if [ -n "$GATEWAY_BASIC_AUTH_USER" ] && [ -n "$GATEWAY_BASIC_AUTH_PASSWORD" ]; then
  B64=$(printf '%s:%s' "$GATEWAY_BASIC_AUTH_USER" "$GATEWAY_BASIC_AUTH_PASSWORD" \
        | base64 | tr -d '\n')
  # Substitui Authorization pelo Basic e preserva o Bearer do usuário em X-Forwarded-Authorization.
  cat > "$GATEWAY_AUTH_CONF" <<EOF
proxy_set_header Authorization              "Basic $B64";
proxy_set_header X-Forwarded-Authorization \$http_authorization;
EOF
  echo "[entrypoint] Gateway Basic Auth configurado (usuario: $GATEWAY_BASIC_AUTH_USER)"
else
  # Sem credenciais: repassa Authorization original sem alteração.
  cat > "$GATEWAY_AUTH_CONF" <<'EOF'
proxy_set_header Authorization $http_authorization;
EOF
  echo "[entrypoint] Gateway sem Basic Auth"
fi

# ── 2. Proxy AutoISP (opcional) ───────────────────────────────────────────────
AUTOISP_CONF=/etc/nginx/conf.d/autoisp.conf

if [ -n "$AUTOISP_ORIGIN" ]; then
  AUTOISP_STRIPPED=$(echo "$AUTOISP_ORIGIN" | sed 's|/$||')
  cat > "$AUTOISP_CONF" <<EOF
location /__autoisp/ {
    proxy_pass            $AUTOISP_STRIPPED/;
    proxy_http_version    1.1;
    proxy_set_header      Host              \$proxy_host;
    proxy_set_header      X-Real-IP         \$remote_addr;
    proxy_set_header      X-Forwarded-For   \$proxy_add_x_forwarded_for;
    proxy_set_header      traceparent              "";
    proxy_set_header      tracestate               "";
    proxy_set_header      elastic-apm-traceparent  "";
    proxy_read_timeout    60s;
    proxy_connect_timeout 10s;
}
EOF
  echo "[entrypoint] Proxy AutoISP configurado: $AUTOISP_ORIGIN"
else
  # Arquivo vazio — include não falha com arquivo em branco.
  > "$AUTOISP_CONF"
fi

# ── 3. Exigir GATEWAY_ORIGIN (sem ele o nginx.conf gerado é inválido) ────────
if [ -z "$GATEWAY_ORIGIN" ]; then
  echo "[entrypoint] ERRO: GATEWAY_ORIGIN não definido (ex.: https://host-do-gateway). Container não iniciado." >&2
  exit 1
fi

# ── 4. Substituir variáveis no template principal ─────────────────────────────
envsubst '${BACKEND_ORIGIN} ${GATEWAY_ORIGIN}' \
  < /etc/nginx/nginx.conf.template > /etc/nginx/nginx.conf

echo "[entrypoint] nginx.conf gerado — BACKEND: ${BACKEND_ORIGIN:-n/a} | GATEWAY: ${GATEWAY_ORIGIN:-n/a}"

# ── 5. Validar config e iniciar nginx ─────────────────────────────────────────
nginx -t
unset GATEWAY_BASIC_AUTH_PASSWORD B64
exec nginx -g 'daemon off;'
