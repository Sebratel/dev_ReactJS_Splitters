/**
 * O container do backend só recebe o que o compose lista em `environment`. Sem a linha, a variável
 * preenchida no Portainer não chega à aplicação e a conferência com o Elleven fica desativada.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const compose = read('../docker-compose.portainer.yml');
const backend = compose.slice(compose.indexOf('\n  backend:\n'), compose.indexOf('\n  frontend:\n'));
const moduleSource = read('./lib/massivaConferenciaElleven.js');
const used = [...new Set(moduleSource.match(/env\.MASSIVA_CONFERENCIA_[A-Z_]+/g).map((m) => m.slice(4)))];

const passthrough = (name) => backend.match(new RegExp(`^ {6}${name}: \\$\\{${name}:-([^}]*)\\}$`, 'm'));

describe('compose: conferência de massivas com o Elleven', () => {
  it('Dado as variáveis que o módulo lê, Quando a stack sobe, Então o backend recebe todas', () => {
    assert.ok(used.length >= 8, 'o módulo deveria ler ao menos 8 variáveis');
    assert.deepEqual(used.filter((name) => !passthrough(name)), []);
  });

  it('Dado uma stack sem essas variáveis, Quando sobe, Então fica desligada e em simulação', () => {
    assert.equal(passthrough('MASSIVA_CONFERENCIA_ENABLED')?.[1], 'false');
    assert.equal(passthrough('MASSIVA_CONFERENCIA_DRY_RUN')?.[1], 'true');
  });
});
