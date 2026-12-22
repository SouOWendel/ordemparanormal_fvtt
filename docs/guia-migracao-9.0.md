# Guia de migração para a 9.0 (macros e módulos)

A 9.0 reorganiza os dados do sistema no formato que o DND5e usa e que muitos módulos já reconhecem (issue #93). Mundos, compêndios, efeitos ativos, barras de token e macros de script são migrados automaticamente ao abrir o mundo. Este guia é para quem escreve **macros, módulos ou fórmulas** que leem ou gravam `actor.system` ou `item.system`.

## O que continua funcionando até a 10.0

- **Caminhos antigos simples** (marcados com "sim" na tabela abaixo): `actor.system.PV.value`, `actor.update({ "system.PV.value": 5 })` e equivalentes continuam respondendo, com um aviso de compatibilidade no console (uma vez por caminho). Eles param de funcionar na 10.0.
- **Atalhos de fórmula**: `@PV`, `@PE`, `@SAN`, `@PD`, `@defense`, `@desloc` e `@NEX` continuam valendo para sempre, assim como `@attributes.dex.value` e os demais atributos.
- **Ficha com os dois caminhos:** se o caminho novo já tem valor, ele é mantido. O antigo só preenche chaves que faltam no novo e depois é apagado. Os textos antigos da ameaça são acrescentados ao fim de `details.notes`, sem apagar o que já está lá. Isso vale ao carregar, no `migrateWorld` e no script dos compêndios (testado em `tests/unit/migration/conflicts.test.mjs`).
- **Macros de script do mundo** são reescritas pela migração. Macros fora do mundo (em módulos, compêndios de terceiros ou copiadas de fóruns) precisam ser atualizadas à mão.

## O que muda sem compatibilidade

Estes campos mudaram de formato no mesmo caminho, então o caminho antigo não tem como continuar respondendo:

| Caminho                                  | Antes                             | Depois                                                                                            |
| ---------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------- |
| `item.system.description`                | Texto                             | Objeto: `description.value` (ficha) e `description.chat` (chat)                                   |
| `item.system.critical` (armamento)       | Texto, como `"19/x3"`             | `{ threshold: 19, multiplier: 3 }`; o texto está em `item.system.criticalLabel`                   |
| `item.system.range` (armamento e ritual) | Rótulo, como `"Curto"`            | Chave de `CONFIG.op.dropdownRange` (`"short"`); o nome traduzido está em `item.system.rangeLabel` |
| `item.system.category`                   | Número ou texto                   | Número                                                                                            |
| `item.system.cost` (habilidade)          | Texto ou número                   | Número ou `null`                                                                                  |
| `item.getChatData()`                     | `description` e `chatDescription` | `description: { value, chat }`, `criticalLabel`, `rangeLabel`                                     |

E estes deixaram de existir:

- `actor.system.class`, `actor.system.origin` e `actor.system.trilha` (agente): classe, origem e trilha vêm dos itens. Use `actor.itemTypes.class[0]` ou o identificador em `actor.system.details.class` (ex.: `"fighter"`), `details.origin` e `details.path`. A migração troca o texto antigo pelo item do compêndio com o mesmo nome; sem correspondente, o campo fica vazio. Os três campos seguem no schema, vazios, até a 10.0.
- Os textos sem uso da ameaça (lista antiga de habilidades, sentidos, vulnerabilidades, textos de defesa, ações, ataques e `temporary.*`) foram juntados em `actor.system.details.notes` (HTML).

## Caminhos novos mais usados

| O que                           | Agente                                                            | Ameaça                            |
| ------------------------------- | ----------------------------------------------------------------- | --------------------------------- |
| Pontos de vida                  | `attributes.hp.value`, `.max`, `.temp`                            | `attributes.hp.value`, `.max`     |
| Esforço, sanidade, determinação | `attributes.pe`, `attributes.san`, `attributes.pd`                | —                                 |
| Defesa                          | `attributes.ac.value` (total)                                     | `attributes.ac.value`             |
| Deslocamento                    | `attributes.movement.walk` (`units`: `"m"`)                       | `attributes.movement.walk`        |
| Atributos                       | `abilities.<dex\|str\|int\|pre\|vit>.value`                       | `abilities.<atr>.value`           |
| Perícias                        | `skills.<chave>.total`; atributo em `skills.<chave>.ability`      | o mesmo                           |
| NEX, nível, estágio             | `details.nex.value`, `details.level.value`, `details.stage.value` | —                                 |
| Resistências a dano             | `traits.resistances.<tipo>.value`                                 | `traits.resistances.<tipo>.value` |
| Item equipado                   | `item.system.equipped`                                            | `item.system.equipped`            |

O sistema também declara `primaryTokenAttribute` (`attributes.hp`), `secondaryTokenAttribute` (`attributes.san`) e `CONFIG.Actor.trackableAttributes`, que os módulos de barras e de estimativa de vida usam sem configuração.

## Tabela completa de caminhos

Gerada a partir de `module/migration/path-renames.mjs`; para atualizar, rode `node utils/rename-table.mjs --write`.

<!-- tabela-de-caminhos:inicio (gerada por utils/rename-table.mjs) -->
<!-- prettier-ignore-start -->

| Documento | Tipos | Antes (`system.`) | Depois (`system.`) | Antigo ainda responde até a 10.0 | Observação |
|---|---|---|---|---|---|
| Ator | agente | `PV` | `attributes.hp` | sim |  |
| Ator | agente | `PE` | `attributes.pe` | sim |  |
| Ator | agente | `SAN` | `attributes.san` | sim |  |
| Ator | agente | `PD` | `attributes.pd` | sim |  |
| Ator | agente | `defense` | `attributes.ac` | sim |  |
| Ator | agente | `desloc` | `attributes.movement` | sim |  |
| Ator | agente | `attributes.movement.value` | `attributes.movement.walk` | sim |  |
| Ator | agente | `spaces` | `attributes.encumbrance` | sim |  |
| Ator | agente | `ritual` | `attributes.ritual` | sim |  |
| Ator | agente | `attributes.ritual.DT` | `attributes.ritual.dc` | sim |  |
| Ator | ameaça | `defense.value` | `attributes.ac.value` | sim |  |
| Ator | ameaça | `attributes.movement.unit` | `attributes.movement.units` | sim |  |
| Ator | ameaça | `disturbingPresence` | `attributes.disturbingPresence` | sim |  |
| Ator | ameaça | `resistances` | `traits.resistances` | sim |  |
| Ator | ameaça | `size` | `traits.size` | sim |  |
| Ator | ameaça | `abilities` | `details.notes` | não | Texto juntado às anotações (título "Habilidades (lista antiga)"). |
| Ator | agente, ameaça | `attributes.dex` | `abilities.dex` | sim |  |
| Ator | agente, ameaça | `attributes.str` | `abilities.str` | sim |  |
| Ator | agente, ameaça | `attributes.int` | `abilities.int` | sim |  |
| Ator | agente, ameaça | `attributes.pre` | `abilities.pre` | sim |  |
| Ator | agente, ameaça | `attributes.vit` | `abilities.vit` | sim |  |
| Ator | agente | `NEX` | `details.nex` | sim |  |
| Ator | agente | `nivel` | `details.level` | sim |  |
| Ator | agente | `stage` | `details.stage` | sim |  |
| Ator | agente | `patent` | `details.patent` | sim |  |
| Ator | agente | `details.patent.prestigePoints` | `details.prestige` | sim |  |
| Ator | agente | `biography` | `details.biography.value` | sim |  |
| Ator | agente | `appearance` | `details.appearance` | sim |  |
| Ator | agente | `personality` | `details.personality` | sim |  |
| Ator | agente | `goals` | `details.goals` | sim |  |
| Ator | ameaça | `attributes.vd` | `details.vd` | sim |  |
| Ator | ameaça | `elements` | `details.elements` | sim |  |
| Ator | ameaça | `details.description` | `details.biography.value` | sim |  |
| Ator | ameaça | `temporary.abilities` | `details.notes` | não | Texto juntado às anotações. |
| Ator | ameaça | `temporary.characteristics` | `details.notes` | não | Texto juntado às anotações (título "Características"). |
| Ator | ameaça | `temporary.senses` | `details.notes` | não | Texto juntado às anotações (título "Sentidos"). |
| Ator | ameaça | `senses` | `details.notes` | não | Texto juntado às anotações (título "Sentidos"). |
| Ator | ameaça | `temporary.vulnerabilities` | `details.notes` | não | Texto juntado às anotações (título "Vulnerabilidades"). |
| Ator | ameaça | `vulnerabilities` | `details.notes` | não | Texto juntado às anotações (título "Vulnerabilidades"). |
| Ator | ameaça | `temporary.defense` | `details.notes` | não | Texto juntado às anotações (título "Resistências"). |
| Ator | ameaça | `defense` | `details.notes` | não | Texto juntado às anotações (título "Resistências"). |
| Ator | ameaça | `temporary.actions` | `details.notes` | não | Texto juntado às anotações (título "Ações"). |
| Ator | ameaça | `actions` | `details.notes` | não | Texto juntado às anotações (título "Ações"). |
| Ator | ameaça | `attacks` | `details.notes` | não | Texto juntado às anotações (título "Ataques"). |
| Ator | ameaça | `temporary` | — | não | Removido. |
| Ator | agente | `skills.<perícia>.attr` | `skills.<perícia>.ability` | sim | Lista `["dex"]` vira texto `"dex"`; o valor inicial antigo vira o atributo certo da perícia. |
| Ator | agente, ameaça | `skills.<perícia>.attr` | `skills.<perícia>.ability` | sim | Lista `["dex"]` vira texto `"dex"`; o valor inicial antigo vira o atributo certo da perícia. |
| Item | habilidade, munição, armamento, classe, equipamento, origem, trilha, proteção, ritual | `description` | `description.value` | não | O caminho antigo agora é um objeto. |
| Item | habilidade, munição, armamento, classe, equipamento, origem, trilha, proteção, ritual | `chatDescription` | `description.chat` | sim |  |
| Item | munição, armamento, equipamento, proteção | `using.state` | `equipped` | sim |  |
| Item | munição, armamento, equipamento, proteção | `using` | — | não | Removido. |
| Item | habilidade, classe, origem, trilha | `id` | — | não | Removido. |
| Item | armamento | `formulas.attack.formula` | — | não | Removido. |
| Item | armamento | `formulas.damage.bonus` | — | não | Removido. |

<!-- prettier-ignore-end -->
<!-- tabela-de-caminhos:fim -->

## Exemplos

```js
// Antes
const pv = actor.system.PV.value;
await actor.update({ "system.PV.value": pv - 5 });
const dex = actor.system.attributes.dex.value;
const texto = item.system.description;

// Depois
const pv = actor.system.attributes.hp.value;
await actor.update({ "system.attributes.hp.value": pv - 5 });
const dex = actor.system.abilities.dex.value;
const texto = item.system.description.value;
```
