# Reorganização dos dados do sistema (issue #93)

> **Status:** proposta para discussão. Nada foi implementado.
> **Base da análise:** Ordem Paranormal 8.0.4 (commit `7a82b8d`) e DND5e 6.1.2 (commit [`00c6def`][dnd5e]).
> **Relacionada:** #91 (migração dos dados existentes e testes com mundo simulado).
>
> Caminhos sem prefixo são relativos a `system` (ex.: `PV.value` = `actor.system.PV.value`).
> Nas tabelas, **(c)** indica um valor calculado a cada preparo, que não é gravado no banco.

## Resumo

- Os dados já usam a tecnologia certa (DataModels). O problema é a **organização**: o mesmo conceito tem caminhos diferentes no agente e na ameaça (`PV` × `attributes.hp`), valores calculados ficam gravados, regras fixas ficam copiadas em cada ator e há campos sem uso.
- A proposta segue a **organização** do DND5e (`abilities`, `attributes`, `details` e `traits` no ator; `description`, `quantity` e `equipped` no item), com **caminhos iguais para agente e ameaça**. O vocabulário de Ordem continua onde não há equivalente real: NEX, PE, SAN, PD, VD e rituais.
- Os módulos **não reconhecem o DND5e sozinhos**: quase todos têm um adaptador por sistema. Alinhar com o DND5e resolve na hora o que é genérico (barras de token, Health Estimate, barra de vida das ameaças) e faz do adaptador do Ordem quase uma cópia do adaptador do DND5e. A solução alternativa da issue (configuração por módulo) continua necessária e fica mais simples.
- A migração copia as três camadas do DND5e: `migrateData` (traduz ao carregar), _shims_ (o caminho antigo continua funcionando por uma versão, com aviso) e `migrateWorld` (grava de vez, incluindo efeitos, tokens e compêndios do mundo).
- Antes de tudo há bugs na migração atual: as migrações de ator nunca foram gravadas pelo `migrateWorld`. A **Fase 0** corrige isso e monta a infraestrutura e o mundo simulado do #91 sem mudar a estrutura dos dados; ela pode sair numa 8.x.

## 1. Como funciona hoje

### 1.1 Onde os dados ficam

- O `system.json` declara os tipos (`documentTypes`): atores `agent` e `threat`; itens `armament`, `generalEquipment`, `protection`, `ability`, `ritual`, `path`, `class` e `origin`.
- `module/ordemparanormal.mjs:63` registra um DataModel por tipo em `CONFIG.Actor.dataModels` e `CONFIG.Item.dataModels` (arquivos em `module/data/actors/` e `module/data/items/`). O `defineSchema()` de cada um **é** o "banco de dados": o que não está no schema é descartado ao carregar.
- O `template.json` ainda existe, mas não é mais a fonte do schema, e os padrões dele divergem dos DataModels. Por exemplo, `proficiency` é número lá e texto no DataModel, e as marcações de carga e treino das perícias só existem lá.
- A migração roda no `ready` (`module/ordemparanormal.mjs:231`): se a versão gravada no mundo for menor que `flags.needsMigrationVersion` do `system.json` (hoje `7.3.0`), o sistema chama `migrateWorld()` (`module/migrations.mjs`).

### 1.2 Ciclo de preparo de um ator

1. **Fonte** (`actor._source.system`): o que está gravado. Ao carregar, passa por `AgentData.migrateData` ou `ThreatData.migrateData` e é validada pelo schema.
2. **`prepareBaseData`** (`agent-data.mjs:199`): progresso (NEX, nível ou estágio), PE e PD por rodada, DT de ritual.
3. **Efeitos ativos** (`actor.mjs:167`): o sistema resolve as fórmulas com `@` e o Foundry aplica as mudanças.
4. **`prepareDerivedData`**: perícias e patente no DataModel (`agent-data.mjs:219`). Depois, no documento (`actor.mjs:65`): proteções somadas na Defesa, espaços e sobrecarga, Defesa e Esquiva, e os máximos de PV, PE, PD e SAN calculados a partir do item de classe.
5. **`getRollData`** (`actor.mjs:215`): devolve `system` e os atalhos `@NEX`, `@PV`, `@PE`, `@PD`, `@SAN`, `@defense`, `@desloc`, `@attributes` e `@skills`, além de `@rollInitiative`.

### 1.3 Mesmo conceito, caminhos diferentes

| Conceito | Agente | Ameaça |
|---|---|---|
| Atributos (AGI, FOR, INT, PRE, VIG) | `attributes.dex.{value,bonus}` | `attributes.dex.value` |
| Vida | `PV.{value,max,nonLethal}` | `attributes.hp.{value,max}` |
| PE, SAN e PD | `PE`, `SAN`, `PD` | — |
| Defesa | `defense.{value,bonus,dodge}` | `defense.{value,skillResistances,damageResistances}` |
| Deslocamento | `desloc.{value,bonus}` | `attributes.movement.{walk,unit,squares}` |
| Resistência a dano | — | `resistances.<tipo>.{value,vulnerable,immune}` |
| Tamanho | — | `size` |
| Perícias | 28 + `freeSkill` | 8, com `degree.override` |
| Texto principal | `biography` | `details.description` |
| Classe, origem e trilha | texto (`class`, `origin`, `trilha`) **e** itens únicos | — |

### 1.4 Problemas encontrados

**Bugs, que independem da refatoração**

1. **O `migrateWorld` não grava as migrações de ator.** Ele chama `migrateActorData(actor, source, flags, { actorUuid })` sem `await` (`migrations.mjs:25` e `:59`), mas a função é `async` e a assinatura é `(actor, actorData, migrationData, flags, …)` (`migrations.mjs:85`). Assim, `updateData` é uma `Promise` e não um objeto de mudanças, e `flags` cai na posição de `migrationData`, então o `bypassVersionCheck` nunca chega. As migrações de nome de classe (< 6.3.1) e de grau de perícia (< 6.9.2) só funcionam nos testes do Quench, que chamam a função direto e com os argumentos certos. A normalização de imagens da 7.3.0 escapa porque grava por conta própria dentro da função.
2. **A versão é marcada como migrada mesmo com erro** (`migrations.mjs:72`), então o mundo não tenta de novo. Também ficam de fora os compêndios do mundo, as chaves dos efeitos ativos, o atributo das barras dos tokens, as flags do Bar Brawl e as macros.
3. **Agentes não têm resistência a dano.** `applyDamage` lê `this.system.resistances ?? {}` (`actor.mjs:264`), que só existe na ameaça. No agente, só o `extraRD` passado na hora reduz o dano.
4. **Bônus que não funcionam como parecem.** `_calculateMaxHP` soma `PV.bonus`, `PE.bonus`, `PD.bonus` e `SAN.bonus` (`actor.mjs:104`), e 6 efeitos dos compêndios usam `system.PV.bonus`, mas esses campos não existem no `AgentData`. Funciona porque o efeito cria o campo na hora, mas o campo não aparece nas sugestões do editor de efeitos (montadas a partir do schema em `ordemparanormal.mjs:576`). O inverso acontece com `defense.bonus` e `desloc.bonus`: estão no schema, mas nenhum código os soma, então um efeito neles não faz nada.
5. **Duas respostas para "é sobrevivente?".** `OrdemActor#isSurvivor` compara o texto `system.class === "survivor"` (`actor.mjs:39`), enquanto o `AgentData` usa o `isSurvivor` do item de classe (`agent-data.mjs:201`). O getter do documento não é usado hoje, mas é a API que macros e módulos vão procurar.
6. **Código morto.** O `_preCreateItem` de `class-data.mjs:28`, `origin-data.mjs:18` e `path-data.mjs:18` nunca é chamado (o gancho do DataModel é `_preCreate`) e usa `this.itemTypes`, que não existe ali. A regra de item único só é verificada quando o item é solto na ficha (`actor-sheet.mjs:941`).

**Organização**

7. **Caminhos diferentes entre agente e ameaça** (tabela 1.3). Um efeito concreto: `primaryTokenAttribute: "PV"` (`system.json:313`) não existe na ameaça, então a barra padrão e o Health Estimate não funcionam para ameaças. O código também precisa de `if (isThreat)` em vários lugares: `applyDamage`, o rastreador de combate e as barras do Bar Brawl (`hooks.mjs:148` e `:191`).
8. **`attributes` tem dois significados.** No agente são só os atributos (AGI, FOR…); na ameaça, também guarda vida, deslocamento e VD.
9. **Valores calculados dentro do schema.** `skills.*.degree.value`, `patent.{name,creditLimit,itemLimit1..4}`, `ritual.DT`, `PE.perRound`, `PD.perRound` e `defense.dodge` são recalculados a cada preparo, mas estão no schema. Por isso vão para o banco com valores velhos e aparecem como sugestão no editor de efeitos. Quando são calculados depois dos efeitos (patente, grau, esquiva), um efeito neles é sobrescrito sem aviso. Já `defense.value` é ao mesmo tempo a base gravada e o resultado (base + AGI + proteções − sobrecarga).
10. **Regras copiadas em cada ator, e perdidas.** O atributo de cada perícia (`attr`) e as marcações de carga e treino (`conditions.load` e `conditions.trained`) ficam gravados em cada ator. O `template.json` marcava Acrobacia, Crime e Furtividade com carga, e 7 perícias como "somente treinada", mas o `agentSkillField` cria tudo como `false` (`agent-data.mjs:69`): agentes criados depois dos DataModels não mostram `+` nem `*`. A tabela `defaultAttrs` está duplicada em `agent-data.mjs` e `threat-data.mjs`, os rótulos ficam em `config.mjs` e as referências de diário em `CONFIG.op.CompendiumEntries`.
11. **Total da perícia calculado na ficha** (`actor-sheet.mjs:415`), e não nos dados: macros e módulos não têm um `skills.<perícia>.total` para ler.
12. **Texto traduzido como valor inicial.** `biography`, `goals` e a descrição de habilidades usam `game.i18n.localize(...)` como `initial`, então o texto de exemplo fica gravado no idioma de quem criou o documento.
13. **Estado de interface no banco:** `using.class` guarda `"fas"` ou `"far"`, o ícone de estrela do inventário.
14. **Campos sem uso.** Na ameaça: `attacks`, `actions`, `abilities` (a lista antiga), `senses`, `vulnerabilities`, `defense.skillResistances`, `defense.damageResistances` e todo o `temporary.*`, exceto `temporary.abilities`. No armamento: `formulas.attack.formula` e `formulas.damage.bonus`.
15. **Qualidade dos dados dos itens.** O crítico é texto (`"19/x3"`) interpretado a cada rolagem. O alcance está gravado como rótulo em português nos compêndios ("Curto", "Médio"…), enquanto a configuração usa chaves (`short`, `medium`…). `category` é texto em vários itens. `system.id`, que é numérico, tem textos aleatórios em cerca de 10 itens dos compêndios de trilha. `ability.cost` mistura `""`, `null`, números e texto.

## 2. Como o DND5e organiza

### 2.1 Estrutura

- **Classes base e templates.** O [`SystemDataModel`][d-sdm] junta templates de schema. `CharacterData` e `NPCData` herdam de `CreatureTemplate` (perícias), que herda de `CommonTemplate` (atributos), e os dois usam os mesmos blocos: [`AttributesFields`][d-attributes], [`DetailsFields`][d-details] e [`TraitsFields`][d-traits]. Resultado: personagem e NPC têm **o mesmo caminho para o mesmo conceito**.
- **Quatro grupos no ator:**
  - `abilities.<chave>`: os atributos.
  - `attributes`: os números de jogo, como `hp.{value,max,temp,tempmax}`, `ac`, `init`, `movement`, `senses`, `encumbrance` e `spell`.
  - `details`: descrição e progressão, como `biography.{value,public}`, `level` ou `cr`, `type` e `alignment`.
  - `traits`: qualidades, como `size`, `di`/`dr`/`dv` (imunidades, resistências e vulnerabilidades), `ci` e `languages`.
- **Regras na configuração.** `skills` é gerado a partir de [`CONFIG.DND5E.skills`][d-config] (`acr: { label, ability: "dex", reference, … }`). O ator só guarda o que muda de personagem para personagem: proficiência e bônus.
- **Derivados fora do banco.** Totais como `skills.*.total` e `ac.value` são preenchidos no preparo. O `hp.max` gravado é só um valor manual (`null` significa "calcular"). O DND5e 6.x ainda marca alguns campos com `persisted: false`: eles existem no schema (e servem de alvo para efeitos), mas não são gravados.
- **Itens com templates.** [`ItemDescriptionTemplate`][d-desc] (`description.{value,chat}`, `identifier`, `source`), [`PhysicalItemTemplate`][d-physical] (`quantity`, `weight.{value,units}`, `price`, `container`) e [`EquippableItemTemplate`][d-equippable] (`equipped`, `attunement`). A [arma][d-weapon] tem `type.{value,baseItem}`, `properties` (um conjunto), `range.{value,long,reach,units}`, `damage.base` e `ammunition.type`.
- **Tokens.** `primaryTokenAttribute: "attributes.hp"` e [`CONFIG.Actor.trackableAttributes`][d-trackable] por tipo de ator.

### 2.2 Como o DND5e migra (o modelo a copiar)

1. **`migrateData` ao carregar.** Cada template tem um `static _migrateData(source)` (por exemplo [`common.mjs:158`][d-common-migrate] e [`creature.mjs:167`][d-creature-migrate]), chamado pelo [`SystemDataModel.migrateData`][d-sdm]. Isso traduz o formato antigo toda vez que um documento é carregado, inclusive de compêndios de módulos que nunca serão regravados.
2. **_Shims_ com prazo.** Quando um caminho muda, o antigo continua respondendo por uma versão inteira, com aviso no console. Exemplo real: no 6.0, `attributes.movement.walk` passou a ser `attributes.movement.speeds.walk`, e o [`MovementField._shim`][d-movement] cria _getter_ e _setter_ no caminho antigo, chamando `foundry.utils.logCompatibilityWarning(…, { since: "DnD5e 6.0", until: "DnD5e 7.0", once: true })`. O mesmo acontece com os bônus em [`shimBonusData`][d-common-shim].
3. **`migrateWorld` grava tudo.** O [`migrateWorld`][d-migrate-world] percorre atores, itens, macros, tabelas, cenas e tokens, e também os compêndios do mundo ([`migrateCompendium`][d-migrate-compendium]). Ele tem barra de progresso e contagem de erros, e migra as chaves dos efeitos ativos ([`_migrateEffectChanges`][d-migrate-effects]) e os comandos das macros ([`_migrateMacroCommands`][d-migrate-macros]).

**Lição principal:** o DND5e também muda caminhos (o 6.0 mudou o `movement`). O que dá estabilidade aos módulos não é nunca mudar, e sim mudar com migração, _shim_ e aviso com prazo.

## 3. O que os módulos realmente leem

Conferi o código atual de cada módulo; nenhum deles menciona `ordemparanormal`.

| Módulo | Como encontra os dados | Hoje no Ordem | Com a proposta |
|---|---|---|---|
| [Health Estimate][m-health] | Usa `game.system.primaryTokenAttribute`; só quando ele não existe tenta `system.attributes.hp` ou `system.hp`. | O agente funciona (`PV`); a ameaça não, porque não tem `PV`. | Agente e ameaça funcionam sem configuração. |
| [Monk's TokenBar][m-monks] | As rolagens usam um arquivo por sistema; na barra, trata `attributes.hp` de forma especial (junta `temp` e `tempmax`). | Não há arquivo do Ordem. | A barra de vida funciona como no DND5e; as rolagens continuam pedindo um adaptador. |
| [Combat Tracker Dock][m-ctd] | Tabela por sistema (no `dnd5e`: `attributes.hp.value`, `attributes.ac.value`, `attributes.movement.walk`); sistema fora da tabela não mostra nada ([`settings.js:11`][m-ctd-settings]). | Nada aparece sem configuração manual. | Ainda precisa de uma entrada do Ordem (um PR para eles), quase igual à do DND5e. |
| [Item Piles][m-itempiles] | Integração por sistema com `game.itempiles.API.addSystemIntegration(…)`. | Sem integração; os caminhos ficam vazios. | O próprio sistema pode registrar a integração (`system.quantity` etc.). |

**Conclusão:** alinhar com o DND5e resolve sozinho o que é genérico (barras do núcleo, Health Estimate). Para o resto, o sistema se registra onde há API (Item Piles) e abrimos PRs pequenos nos módulos que têm tabela por sistema. As duas soluções da issue se somam.

## 4. Estrutura proposta

### 4.1 Princípios

1. Mesmo conceito, mesmo caminho em agente e ameaça.
2. Usar o **nome do DND5e** quando há equivalente direto **e** alguém lê esse caminho (o núcleo ou algum módulo): `attributes.hp`, `attributes.movement.walk`, `details.biography.value`, `traits.size`, `description.value`, `quantity` e `equipped`.
3. Fora isso, usar o **grupo** do DND5e com o vocabulário de Ordem: `attributes.pe`, `details.nex`, `details.vd`, `attributes.ritual.dc`. Um nome de D&D com regra diferente engana: VD não é CR, e um módulo de encontros faria a conta errada.
4. Gravar só o que o jogador escolhe ou edita; todo o resto é **(c)**.
5. Regras fixas (atributo da perícia, carga, treino, referências) ficam em `CONFIG.op`, e não em cada ator.
6. Não renomear sem ganho: os tipos de documento (`agent`, `armament`…), as chaves de perícia (`acrobatics`…) e as chaves de atributo (`dex`, `str`, `int`, `pre`, `vit`) ficam como estão.

### 4.2 Ator (agente e ameaça)

| Agente hoje | Ameaça hoje | Proposta | Observação |
|---|---|---|---|
| `attributes.<atr>.{value,bonus}` | `attributes.<atr>.value` | `abilities.<atr>.{value,bonus}` | Na ameaça, a lista antiga `abilities` sai antes (ver 5.2). |
| `PV.{value,max,nonLethal}` | `attributes.hp.{value,max}` | `attributes.hp.{value,max,temp,tempmax,bonus,nonLethal}` | Como no DND5e, `max` gravado vira valor manual (`null` = calcular pela classe); `bonus` entra no schema. |
| `PE.{value,max,perRound}` | — | `attributes.pe.{value,max,bonus}`, `perRound` (c) | |
| `SAN.{value,max}` | — | `attributes.san.{value,max,bonus}` | |
| `PD.{value,max,perRound}` | — | `attributes.pd.{value,max,bonus}`, `perRound` (c) | Regra "sem sanidade". |
| `defense.{value,bonus,dodge}` | `defense.value` | `attributes.ac.{base,bonus}`, `value` e `dodge` (c) | O rótulo continua "Defesa" (decisão 1). `bonus` passa a ser somado. |
| `desloc.{value,bonus}` | `attributes.movement.{walk,unit,squares}` | `attributes.movement.{walk,units,bonus}`, `squares` (c) | `bonus` passa a ser somado. |
| `spaces.bonus.{value,max}` | — | `attributes.encumbrance.bonus.{value,max}`; `value`, `max` e `pct` (c) | |
| `ritual.DT` | — | `attributes.ritual.dc` (c) | |
| — | `disturbingPresence.*` | `attributes.disturbingPresence.*` | |
| — | `resistances.<tipo>.*` | `traits.resistances.<tipo>.{value,immune,vulnerable}` | **Agentes ganham RD.** |
| — | `size` | `traits.size` | |
| — | `traits.*` | `traits.*` | Sem mudança. |
| `NEX.value`, `nivel.value`, `stage.value` | — | `details.nex`, `details.level`, `details.stage`; `details.progress` (c) | |
| `patent.prestigePoints` e `patent.*` | — | `details.prestige`; `details.patent` (c) | O nome da patente vira chave de tradução. |
| `class`, `origin`, `trilha` (texto) | — | `details.class`, `details.origin`, `details.path` (c) | Vêm dos itens (ver 4.4). |
| `biography` | `details.description` | `details.biography.value` | |
| `appearance`, `personality`, `goals` | — | `details.appearance`, `details.personality`, `details.goals` | |
| — | `attributes.vd.value` | `details.vd` | Não usar `cr`. |
| — | `elements.{main,others}` | `details.elements.{main,others}` | |
| — | `details.creatureType`, `details.fearRiddle` | Sem mudança. | |
| — | `temporary.abilities` | `details.notes` | Recebe também o que houver nos campos sem uso. |
| — | Campos sem uso (item 14) | Removidos. | |
| `resources`, `disableCalculations` | — | Sem mudança. | |

### 4.3 Perícias

Aqui não há ganho externo em copiar o formato do DND5e: as chaves são outras e nenhum módulo lê perícias de forma genérica. Por isso a mudança é mínima.

| Hoje | Proposta |
|---|---|
| `skills.<p>.attr` (`["dex"]`) | `skills.<p>.ability` (`"dex"`) |
| `skills.<p>.degree.label` | Sem mudança. |
| `skills.<p>.degree.value` (gravado) | (c) |
| `skills.<p>.value` e `skills.<p>.mod` (bônus) | Sem mudança: já são alvo de efeitos nos compêndios. |
| `skills.<p>.conditions.{load,trained}` (gravado) | Vem de `CONFIG.op.skills`, exceto em `freeSkill`, em que o jogador continua escolhendo. |
| — | `skills.<p>.total` (c), novo. |

O `CONFIG.op.skills` passa a ter o formato do `CONFIG.DND5E.skills` e vira a única fonte do atributo, das regras, do rótulo e da referência de cada perícia:

```js
CONFIG.op.skills = {
	acrobatics: {
		label: "op.skill.acrobatics",
		ability: "dex",
		armorPenalty: true, // hoje conditions.load
		trainedOnly: false, // hoje conditions.trained
		reference: "Compendium.ordemparanormal.bookrules.JournalEntry…", // hoje CompendiumEntries
	},
	// …
};
```

A ameaça usa o mesmo campo (com `degree.override`) e as mesmas chaves. Quais perícias ela tem é a decisão 4.

### 4.4 Classe, origem e trilha

- **Fonte única: os itens** `class`, `origin` e `path`, um de cada por ator. A regra de item único vai para o `_preCreate` do DataModel do item (no DND5e, é o `metadata.singleton` verificado em `SystemDataModel#_preCreate`) e passa a valer para qualquer forma de criação, não só para a ficha.
- Cada item ganha um `identifier` (`"fighter"`, `"survivor"`…), como no DND5e; a trilha ganha `classIdentifier`.
- `details.class`, `details.origin` e `details.path` (c) guardam o `identifier` para leitura rápida, e `OrdemActor#isSurvivor` passa a ler daí.
- O que fazer com os textos antigos (`class`, `origin`, `trilha`) é a decisão 5.

### 4.5 Itens

**Mudanças com ganho direto**

| Hoje | Proposta | Tipos |
|---|---|---|
| `description` | `description.value` | Todos |
| `chatDescription` | `description.chat` | Todos |
| `using.state` | `equipped` | Físicos |
| `using.class` | Removido; o ícone sai de `equipped`. | Físicos |
| `id` (numérico) | Removido; `identifier` em classe, origem e trilha. | `ability`, `class`, `origin`, `path` |

**Normalização de valores**

| Campo | Hoje | Proposta |
|---|---|---|
| `critical` | `"19/x3"` | `critical.{threshold: 19, multiplier: 3}` |
| `range` | Rótulo ("Curto") nos compêndios | Chave da configuração (`short`) |
| `category` | Número ou texto | Número |
| `cost` (habilidade) | `""`, `null`, número ou texto | Número ou `null` |
| `formulas.attack.formula`, `formulas.damage.bonus` | Sem uso | Removidos |

Ficam como estão: `quantity`, `weight` (em Ordem é espaço, não peso, e nenhum módulo o lê), `proficiency` e os campos `defense` e `penalty` da proteção.

**Renomes de organização (opcionais, decisão 7)**

| Hoje | Formato DND5e |
|---|---|
| `types.rangeType.{name,subRangeType}` | `type.{value,subtype}` |
| `types.ammunitionType` | `ammunition.type` |
| `conditions.{agile,automatic,…}` | `properties` (conjunto: `"agile"`, `"automatic"`…) |
| `formulas.attack.{attr,skill,bonus}` | `attack.{ability,skill,bonus}` |
| `formulas.damage.{formula,type,attr,parts}` | `damage.{base.{formula,type},ability,parts}` |
| `actionType` (armamento), `execution` (ritual), `activation` (habilidade) | `activation.type` |
| `abilityType` | `type.value` |
| `preRequisite` | `requirements` |

As "atividades" do DND5e (vários ataques e efeitos por item) ficam para depois: não são necessárias para a compatibilidade.

### 4.6 Atalhos de fórmula

O `getRollData` mantém para sempre `@NEX`, `@PV`, `@PE`, `@SAN`, `@PD`, `@defense` e `@desloc` como atalhos para os caminhos novos. Fórmulas de jogadores e 6 efeitos dos compêndios usam `@NEX.value`, e esses textos não têm como ser migrados com segurança.

## 5. Estratégia de migração

### 5.1 Uma tabela de caminhos para tudo

Um módulo puro, sem depender do Foundry (por exemplo `module/migration/v9/actor-paths.mjs`), descreve o que muda. A mesma tabela serve para o `migrateData`, o `migrateWorld`, as chaves dos efeitos, as barras dos tokens, o script dos compêndios e os testes do Vitest:

```js
// A ordem importa: os atributos saem de `attributes` antes de PV entrar lá.
// Antes disso, na ameaça, a lista antiga `abilities` vai para `details.notes`.
export const ACTOR_MOVES = [
	["attributes.dex", "abilities.dex"], // … str, int, pre, vit
	["PV", "attributes.hp"],
	["PE", "attributes.pe"],
	["SAN", "attributes.san"],
	["PD", "attributes.pd"],
	["desloc.value", "attributes.movement.walk"],
	["NEX.value", "details.nex"],
	["biography", "details.biography.value"],
	// …
];

/** Move sem sobrescrever o destino. Pode rodar duas vezes e com dados parciais. */
export function moveFields(source, moves) {
	for (const [from, to] of moves) {
		const value = getPath(source, from);
		if (value === undefined) continue;
		if (getPath(source, to) === undefined) setPath(source, to, value);
		deletePath(source, from);
	}
	return source;
}
```

### 5.2 As camadas

1. **Ao carregar (`migrateData`).** Cada DataModel aplica a tabela e as normalizações: `"19/x3"` vira `{ threshold, multiplier }`, `attr: ["dex"]` vira `ability: "dex"` e a lista antiga `abilities` da ameaça vai para `details.notes`. Tem de ser idempotente e aguentar dados parciais. Cobre tudo o que é carregado, inclusive compêndios de módulos.
2. **_Shims_ até a 10.0.** No preparo, _getters_ e _setters_ nos caminhos antigos (`PV`, `desloc`, `attributes.dex`…) apontam para os novos, com `foundry.utils.logCompatibilityWarning(…, { since: "9.0", until: "10.0", once: true })`. Isso cobre macros e módulos que **leem** `actor.system.PV.value`. Escritas com `actor.update({ "system.PV.value": … })` são outro caso (ver 5.4).
3. **`migrateWorld` (grava).** Reescrito no modelo do DND5e:
   - `await` e argumentos corretos, barra de progresso, erros contados e listados no fim, e versão gravada só se não houver erro;
   - atores e itens do mundo, itens dentro de atores, tokens não vinculados (o _delta_ de cada token) e compêndios do mundo desbloqueados;
   - efeitos ativos: as chaves das mudanças (`system.PV.bonus` → `system.attributes.hp.bonus`), tanto em `changes` (v13) quanto em `system.changes` (v14, como o DND5e já trata);
   - tokens: `bar1.attribute` e `bar2.attribute` no `prototypeToken` e nas cenas, e `flags.barbrawl.resourceBars.*.attribute`;
   - macros de script: troca só de padrões conhecidos (`system.PV.` → `system.attributes.hp.`), com relatório no console;
   - remoção das chaves antigas no banco (no v13 com a sintaxe `-=`; o DND5e 6.x, que só roda no v14, usa o operador `_del`).

   No mesmo passo, o `system.json` passa a ter `primaryTokenAttribute: "attributes.hp"`, `secondaryTokenAttribute: "attributes.san"` e `needsMigrationVersion: "9.0.0"`, e o sistema registra `CONFIG.Actor.trackableAttributes` por tipo (agente: `attributes.hp`, `pe`, `san` e `pd`; ameaça: `attributes.hp`).
4. **Compêndios do sistema** (`packs/_source`): um script Node (por exemplo `utils/migrate-packs.mjs`) reaproveita a tabela, roda uma vez, o diff é revisado no PR e depois vem o `npm run build:db`. Junto vai a limpeza dos dados (alcance, categoria, `id`, custo) e das 4 macros do sistema que usam `system.PE.value` e `system.PD.value`.

### 5.3 Efeitos de compêndios de terceiros

Efeitos guardados em compêndios de módulos nunca são regravados. Para eles, um `migrateData` no efeito (uma classe ou DataModel de efeito do sistema) troca as chaves antigas ao carregar, usando a mesma tabela.

### 5.4 A testar antes de decidir

- **Escrita em caminho antigo:** verificar se o Foundry passa os dados de `update()` pelo `migrateData`, no v13 e no v14. Se não passar, um `actor.update({ "system.PV.value": 3 })` de macro antiga é descartado sem erro, e aí traduzimos as chaves em `OrdemActor._preUpdate` (ou no gancho `preUpdateActor`).
- **Tokens não vinculados:** o _delta_ só guarda diferenças, então migrar o ator base não basta.
- **`persisted: false` no v13:** o DND5e só o usa no v14. Sem essa opção, os valores calculados simplesmente ficam fora do schema.
- **Remoção do `template.json`** no v13 e no v14.

### 5.5 Tamanho do trabalho

Uma busca pelos caminhos que mudam (opção A completa) encontra cerca de 190 referências em 14 arquivos de `module/`, 280 em 22 templates e 270 nos testes (Quench e Vitest). Por isso o trabalho é dividido em fases.

## 6. Plano em fases

| Fase | Conteúdo | Muda a estrutura? | Versão |
|---|---|---|---|
| **0. Fundação** | Corrigir o `migrateWorld` (itens 1 e 2); `CONFIG.op.skills` com metadados e fim do `defaultAttrs` duplicado; carga e treino de volta; `skills.*.total` no DataModel; um só `isSurvivor`; trocar o `_preCreateItem` morto por `_preCreate`; testar a remoção do `template.json`; tabela de caminhos, utilitários e testes; **mundo simulado do #91**. | Não | 8.x |
| **1. Recursos, defesa, deslocamento e tokens** | `attributes.hp`, `pe`, `san`, `pd`, `ac`, `movement`, `encumbrance` e `ritual`; RD para agentes; `primaryTokenAttribute` e `trackableAttributes`; tokens e Bar Brawl; _shims_ e atalhos. É a fase com mais ganho para os módulos. | Sim | 9.0.0-beta.1 |
| **2. Atributos, perícias, detalhes e traços** | `abilities`, `skills.*.ability`, `details.*` e `traits.*`; limpeza da ameaça; classe, origem e trilha a partir dos itens. | Sim | 9.0.0-beta.2 |
| **3. Itens** | `description`, `equipped`, normalização dos compêndios e renomes opcionais (decisão 7). | Sim | 9.0.0-beta.3 |
| **4. Integrações e limpeza** | Integração do Item Piles registrada pelo sistema; PRs no Combat Tracker Dock e no Monk's TokenBar; guia para autores de macros e módulos; remoção dos _shims_ na 10.0. | Não | 9.x a 10.0 |

As fases 1 a 3 ficam numa branch de refatoração, com versões beta para quem quiser testar (pelo link do manifesto), e saem juntas na 9.0.0. Assim usuários e autores de módulos migram uma vez só.

### 6.1 Estado da Fase 0

Feito nesta branch:

- `migrateWorld` grava as migrações de ator (classe e grau antigos, imagens dos itens dentro do ator), percorre atores, itens, macros, cenas (barras e tokens não vinculados) e compêndios do mundo, conta os erros e só grava a versão quando não há erro.
- `module/migration/path-renames.mjs`: a tabela `PATH_RENAMES`, vazia por enquanto. **Toda mudança de caminho entra nela**, e as camadas passam a valer sozinhas: `migrateData` (via `OrdemDataModel`), _shims_ com aviso, `migrateWorld` (dados, chaves de efeitos, barras de token e Bar Brawl, macros) e compêndios do mundo. Exemplo de entrada:

  ```js
  { version: "9.0.0", documentName: "Actor", types: ["agent"], from: "PV", to: "attributes.hp" }
  ```

  O `version` também tem de subir o `needsMigrationVersion`/versão do sistema, para o `migrateWorld` rodar.
- `module/helpers/skill-definitions.mjs` e `CONFIG.op.skillDefinitions`: atributo, carga e treino de cada perícia num só lugar; agente e ameaça leem dali, as marcas `+` e `*` voltam nas fichas novas e `system.skills.*.total` fica disponível.
- `OrdemActor#isSurvivor` lê o item de classe; a trava de classe, origem e trilha únicas está em `OrdemDataModel#_preCreate`.
- Mundo simulado do #91: `tests/fixtures/legacy-world.mjs` e `tests/unit/migration/migrate-world.test.mjs` (Vitest), mais a bateria Quench `ordemparanormal.migration-foundry`, que responde à pergunta da 5.4 sobre escrita em caminho antigo.

Falta: rodar a bateria Quench num Foundry v13 e v14, e testar a remoção do `template.json` (não dá para testar fora do Foundry).

### 6.2 Estado da Fase 1

Feito nesta branch, com as sugestões das decisões 1 (`attributes.ac`), 3 (continua no v13) e 6 (_shims_ até a 10.0):

| Antes | Depois |
|---|---|
| agente `PV`, `PE`, `SAN`, `PD` | `attributes.hp`, `attributes.pe`, `attributes.san`, `attributes.pd` (com `bonus`; `hp` também com `temp` e `tempmax`) |
| agente `defense.{value,bonus,dodge}` | `attributes.ac.{value,bonus,dodge}` (`bonus` agora é somado) |
| agente `desloc.{value,bonus}` | `attributes.movement.{walk,bonus,units}` (`bonus` agora é somado) |
| agente `spaces.*` | `attributes.encumbrance.*` |
| agente `ritual.DT` | `attributes.ritual.dc` |
| ameaça `defense.value` | `attributes.ac.value` |
| ameaça `attributes.movement.unit` | `attributes.movement.units` |
| ameaça `disturbingPresence` | `attributes.disturbingPresence` |
| ameaça `resistances`, `size` | `traits.resistances`, `traits.size` |
| — | agente ganha `traits.resistances` (RD), usada pelo `applyDamage` |

Também: `primaryTokenAttribute`/`secondaryTokenAttribute` e `CONFIG.Actor.trackableAttributes`, barras do Bar Brawl criadas com os caminhos novos, `@PV`, `@PE`, `@SAN`, `@PD`, `@defense` e `@desloc` como atalhos no `getRollData`, `needsMigrationVersion: "9.0.0"`, e `utils/migrate-packs.mjs` (já rodado em `packs/_source`; um teste garante que os compêndios não têm caminhos pendentes).

Diferenças em relação à seção 4.2:

- **`attributes.ac.value` continua sendo a base gravada**, substituída pelo total no preparo, como o `defense.value` fazia. Com um `ac.base` separado, quem lê `system.defense.value` pelo _shim_ receberia a base e não o total.
- **`max` gravado continua sendo sobrescrito** quando há classe; o "`null` = calcular" fica para depois.
- **A RD do agente existe nos dados**, mas a ficha do agente ainda não tem onde editá-la.

Antes de publicar: subir a versão do `system.json` para 9.0.0 (ou um beta). Enquanto ela for 8.0.4, o `migrateWorld` roda a cada carregamento, sem efeito depois da primeira vez.

### 6.3 Estado da Fase 2

Feita nesta branch em três partes: 2a (atributos e perícias), 2b (detalhes e limpeza da ameaça), ambas com a decisão 2 na opção A, e 2c (classe, origem e trilha), com a decisão 5 resolvida como "procurar o item no compêndio e usá-lo, ou deixar vazio".

| Antes | Depois |
|---|---|
| agente e ameaça `attributes.<atr>` | `abilities.<atr>` (`dex`, `str`, `int`, `pre`, `vit`) |
| `skills.<k>.attr` (lista, ex.: `["dex"]`) | `skills.<k>.ability` (texto, ex.: `"int"`) |
| agente `NEX`, `nivel`, `stage` | `details.nex`, `details.level`, `details.stage` (cada um com `value`) |
| agente `patent.prestigePoints` | `details.prestige` |
| agente `patent.*` (nome, limites) | `details.patent.*` (calculados a partir de `details.prestige`) |
| agente `biography` | `details.biography.value` |
| agente `appearance`, `personality`, `goals` | `details.appearance`, `details.personality`, `details.goals` |
| ameaça `attributes.vd`, `elements`, `details.description` | `details.vd`, `details.elements`, `details.biography.value` |
| ameaça `abilities` (lista antiga), `senses`, `vulnerabilities`, `defense.*` (textos), `actions`, `attacks`, `temporary.*` | juntados, com um título por campo, no novo `details.notes` (HTML); depois apagados |

A tabela de caminhos ganhou quatro tipos de entrada: `merge` (junta o texto no destino em vez de mover), `when` (só se aplica quando o valor tem o formato antigo, como a lista `abilities` da ameaça, que hoje é o nome dos atributos), `transform`/`inverse` (converte o valor ao mover, e de volta no _shim_) e `to: null` (só apaga). Entradas `merge`, `transform` e `to: null` não reescrevem efeitos, macros nem barras de token, e só as entradas simples e as com `transform` têm _shim_. O valor inicial antigo `["dex"]` das perícias vira o atributo certo da perícia na própria conversão `attr` → `ability`; o laço de correção que existia nos modelos foi removido.

`@attributes.dex.value` e `@NEX` continuam funcionando nas fórmulas: o `getRollData` junta `abilities` em `attributes` e expõe `details.nex` como `NEX`.

Diferenças em relação à seção 4.2:

- **`details.nex`, `details.level`, `details.stage` e `details.vd` mantêm o `{ value }`**, em vez de virar número: assim a renomeação é um simples prefixo, e `system.NEX.value` continua respondendo pelo _shim_.
- **`details.patent` mantém os campos calculados no schema** (nome, limite de crédito e de itens), como o `perRound` e o `dodge` da Fase 1.
- **Os textos antigos da ameaça não foram descartados**: vão para `details.notes`, que a ficha mostra no lugar do antigo `temporary.abilities`.

**Parte 2c — classe, origem e trilha.**

- Os itens `class`, `origin` e `path` ganham `identifier` (ex.: `"fighter"`, `"comandante-de-campo"`) e a trilha ganha `classIdentifier`. Vazio, o `identifier` é gerado a partir do nome (nas quatro classes do livro, a chave em inglês). Os compêndios do sistema já trazem os valores.
- O agente expõe `details.class`, `details.origin` e `details.path` com o `identifier` de cada item (calculados, não gravados).
- O `migrateWorld` lê `system.class`, `system.origin` e `system.trilha`, procura o item com aquele nome nos compêndios `classes`, `origins` e `paths` do sistema (aceitando a chave antiga das listas de escolha, como `comanDeCamp`, ou o nome com ou sem acento) e o adiciona ao agente. Sem item correspondente (hoje: 4 trilhas e 11 origens das listas antigas), ou se o agente já tem um item daquele tipo, o campo só fica vazio. O item é criado antes de o texto ser apagado; o console lista o que foi trocado e o que ficou sem item. Vale para atores do mundo e de compêndios do mundo.

Diferenças em relação à seção 4.4:

- **`class`, `origin` e `trilha` continuam no schema, vazios, até a 10.0.** Sem eles, os compêndios do mundo chegariam à migração já sem o texto, porque o Foundry descarta campos fora do schema ao carregar.
- **`isSurvivor` continua vindo do item de classe** (o campo `isSurvivor` dele), que é mais preciso que comparar o `identifier`.
- **Tokens não vinculados não são tratados:** o delta herda os itens do ator base, que já foi migrado.
- **Performático** (Arquivos Secretos) não está numa pasta de classe no compêndio, então ficou sem `classIdentifier`.

Risco conhecido: uma atualização que escreve só num campo antigo juntado (ex.: `system.senses`) por macro de terceiros reescreve `details.notes` com aquele texto. Nenhum código do sistema faz isso.

### 6.4 Estado da Fase 3

Dividida em 3a (mudanças com ganho direto), 3b (normalização de valores) e 3c (renomes opcionais, que dependem da decisão 7).

**Parte 3a — feita nesta branch.**

| Antes | Depois | Tipos |
|---|---|---|
| `description` (texto) | `description.value` | Todos |
| `chatDescription` | `description.chat` | Todos |
| `using.state` | `equipped` | Armamento, equipamento geral, proteção (e munição) |
| `using.class` | Removido; o ícone (`fas`/`far`) sai de `equipped` | Os mesmos |
| `id` (numérico) | Removido | Habilidade, classe, origem, trilha |

O `getChatData` do item devolve `description: { value, chat }`, já enriquecidos.

A tabela de caminhos agora aceita um campo movido para dentro dele mesmo (`description` → `description.value`): o valor antigo é apagado antes de o novo ser gravado, a atualização grava o objeto novo inteiro em `system.description`, e a entrada não conta como renome simples, para que efeitos e macros com o caminho novo não virem `description.value.value`. Por isso, **não há _shim_ para `system.description`**: o caminho continua existindo, agora como objeto. Módulos e macros que leem a descrição como texto precisam passar a ler `description.value`; o guia da Fase 4 deve destacar isso.

**Parte 3b — feita nesta branch.**

| Campo | Antes | Depois |
|---|---|---|
| `critical` (armamento) | Texto: `"19/x3"`, `"x4"`, `"19"` | `critical.{threshold, multiplier}`; a ficha tem dois campos numéricos e `system.criticalLabel` dá o texto ("19/x3") para exibir |
| `range` (armamento e ritual) | Rótulo nos compêndios ("Curto") | Chave de `CONFIG.op.dropdownRange` (`short`); a ficha da arma passa a usar a mesma lista do ritual, e `system.rangeLabel` dá o nome traduzido |
| `category` | Número ou texto | Número |
| `cost` (habilidade) | `""`, `null`, número ou texto | Número ou `null` |
| `formulas.attack.formula`, `formulas.damage.bonus` | Sem uso | Removidos |

Como esses valores mudam de formato sem mudar de caminho, não entram na tabela de caminhos: ficam em `module/migration/item-values.mjs`, usado pelo `migrateData` dos itens, pelo `migrateWorld` e pelo `utils/migrate-packs.mjs`. "Corpo a Corpo" no alcance vira vazio (o tipo da arma já diz que é corpo a corpo); um texto livre que não corresponde a nenhuma chave fica como está e aparece como texto.

### 6.5 Estado da Fase 4

**Feito nesta branch.**

- **Guia para autores de macros e módulos:** `docs/guia-migracao-9.0.md`. Explica o que continua funcionando até a 10.0, o que muda sem compatibilidade (descrição como objeto, crítico, alcance, categoria, custo, `getChatData`, classe/origem/trilha, notas da ameaça) e traz exemplos de antes e depois.
- **Tabela completa de caminhos gerada pelo código:** `node utils/rename-table.mjs --write` reescreve a tabela do guia a partir de `PATH_RENAMES`. Um teste (`tests/unit/migration/rename-table.test.mjs`) falha se alguém mudar a tabela de caminhos sem atualizar o guia. O bloco gerado fica entre `prettier-ignore` para o Prettier não realinhar as colunas.

**Adiado.**

- **Integrações com módulos** (Item Piles, Combat Tracker Dock e Monk's TokenBar): ficaram para depois, na [#120](https://github.com/SouOWendel/ordemparanormal_fvtt/issues/120).
- **Renomes opcionais dos itens** (decisão 7, Fase 3c): pulados por enquanto.

**Para remover na 10.0.**

- Os _shims_ de `applyPathShims` (os getters dos caminhos antigos e o aviso de `logCompatibilityWarning`).
- Os campos antigos `class`, `origin` e `trilha` do `AgentData`, já esvaziados pela migração.
- As entradas da tabela de caminhos continuam no `migrateData` e no `migrateWorld` depois da 10.0, para quem pular versões; só os _shims_ saem.

## 7. Decisões em aberto

1. **`attributes.ac` ou `attributes.defense`?** Para `hp` há evidência forte (Health Estimate, Monk's TokenBar); para `ac` não há, e o ganho é só a familiaridade para quem conhece o DND5e. Sugestão: `ac`, pela consistência que a issue pede.
2. **(Decidida: opção A, na Fase 2.) Opção A ou B para os atributos?** A: `abilities.<atr>` separado, igual ao DND5e. B: manter os atributos em `attributes` e só juntar `hp`, `pe` etc. ali, como a ameaça já faz; migra menos, mas `attributes` continua misturado. Sugestão: A.
3. **Versão mínima do Foundry:** manter o v13 ou exigir o v14 (o DND5e 6.x exige o 14.367). Isso afeta o `persisted: false`, o lugar das mudanças dos efeitos e o custo de testar nas duas versões.
4. **Perícias da ameaça:** as mesmas 28 do agente ou um subconjunto (hoje são 8).
5. **(Decidida: procurar o item no compêndio e usá-lo, ou deixar vazio, na Fase 2.) Textos antigos de classe, origem e trilha:** criar o item do compêndio quando o texto corresponder a um item conhecido, ou só avisar o mestre.
6. **Prazo dos _shims_:** até a 10.0 (sugestão) ou por um tempo fixo.
7. **(Adiada: a Fase 3c foi pulada.) Itens no formato DND5e completo** (os renomes opcionais da seção 4.5), ou só as mudanças com ganho direto e a normalização.
8. **(Adiada para a [#120](https://github.com/SouOWendel/ordemparanormal_fvtt/issues/120).) Integrações:** o sistema registra integrações onde há API (Item Piles) e abre PRs nos módulos, ou isso fica para a comunidade.

## 8. Validação (#91)

- **Fixtures:** exportar em JSON atores e itens criados nas versões 6.x, 7.x e 8.x (agente com e sem item de classe, sobrevivente, ameaça com resistências, itens com efeitos, tokens não vinculados e macros com caminhos antigos) para `tests/fixtures/`.
- **Vitest:** testar cada função pura; aplicar duas vezes deve dar o mesmo resultado que aplicar uma; aceitar dados parciais; nenhuma fixture pode terminar com caminho antigo nem perder valor.
- **Comparação antes e depois (a principal garantia):** para cada ator, tirar um "instantâneo" do que o jogador vê (máximos de PV, PE, SAN e PD, Defesa e Esquiva, deslocamento, espaços, DT de ritual, total de cada perícia, fórmulas de ataque e dano de cada arma) antes e depois da migração. Os dois precisam ser idênticos, exceto nas mudanças intencionais, como a RD dos agentes.
- **Quench (mundo simulado):** importar as fixtures, rodar o `migrateWorld` e verificar que nenhum ator ficou com `system.PV`; que as barras dos tokens (vinculados ou não) apontam para os atributos novos; que os efeitos têm as chaves novas e dão o mesmo resultado; que o compêndio do mundo foi migrado; que uma segunda execução não muda nada; e que a versão só é gravada sem erro. Seguir as regras de `module/tests/README.md` (prefixo e limpeza das fixtures).
- **Estado da comparação antes e depois (feita).** `tests/unit/migration/actor-snapshot.test.mjs` compara, para cada ator do mundo simulado e dos compêndios de agentes e ameaças, o instantâneo gerado com o código do fim da Fase 0 (commit `ce47557`, caminhos antigos; arquivo `tests/fixtures/actor-snapshots.json`) com o do código atual depois da migração. O instantâneo tem PV, PE, SAN e PD (valor e máximo), PE e PD por rodada, Defesa e Esquiva, deslocamento, espaços, DT de ritual, NEX, atributos, o total de cada perícia e, para cada arma, atributo e perícia do ataque, fórmula, atributo e tipo do dano, crítico (margem e multiplicador) e se está equipada. A comparação roda por dois caminhos: só o `migrateData` (o que o Foundry faz ao carregar) e o `migrateWorld` seguido de uma nova leitura dos dados gravados. As únicas diferenças aceitas são as intencionais, escritas no teste: `defense.bonus` e `desloc.bonus` passam a ser somados (Fase 1), e os valores que dependem da classe mudam quando a migração cria o item de classe a partir do texto antigo (decisão 5). O gerador do instantâneo antigo e os passos para refazê-lo estão em `tests/helpers/generate-actor-snapshots.mjs`. Os efeitos ativos do ator e os transferidos pelos itens entram no instantâneo, nos formatos do v13 e do v14, com as fórmulas `@` resolvidas pelo `getRollData` de cada versão: assim, um efeito antigo como `system.PV.bonus` com `@NEX.value / 5` precisa dar o mesmo PV máximo antes e depois, tanto pelos _shims_ (sem `migrateWorld`) quanto pela chave já migrada.
- **Teste manual:** fichas v1 e v2, arrastar classe, origem e trilha, dano com RD, macros do sistema, Bar Brawl, Health Estimate e Item Piles.

[dnd5e]: https://github.com/foundryvtt/dnd5e/tree/00c6def8b0cc06d4691480a6f142709832713ecd
[d-sdm]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/abstract/system-data-model.mjs#L241
[d-attributes]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/actor/templates/attributes.mjs
[d-details]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/actor/templates/details.mjs
[d-traits]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/actor/templates/traits.mjs
[d-config]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/config.mjs#L167
[d-desc]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/item/templates/item-description.mjs
[d-physical]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/item/templates/physical-item.mjs
[d-equippable]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/item/templates/equippable-item.mjs
[d-weapon]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/item/weapon.mjs
[d-trackable]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/dnd5e.mjs#L351
[d-common-migrate]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/actor/templates/common.mjs#L158
[d-common-shim]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/actor/templates/common.mjs#L241
[d-creature-migrate]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/actor/templates/creature.mjs#L167
[d-movement]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/data/shared/movement-field.mjs#L76
[d-migrate-world]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/migration.mjs#L18
[d-migrate-compendium]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/migration.mjs#L254
[d-migrate-effects]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/migration.mjs#L1172
[d-migrate-macros]: https://github.com/foundryvtt/dnd5e/blob/00c6def8b0cc06d4691480a6f142709832713ecd/module/migration.mjs#L1303
[m-health]: https://github.com/mclemente/healthestimate/blob/ada9f7f49209c07a1854665eddfcc67c9e364520/src/module/providers/templates/Generic.js#L13
[m-monks]: https://github.com/ironmonk88/monks-tokenbar/blob/3757320164bf9cecb79397be101a3ea36ec9abba/apps/tokenbar.js#L510
[m-ctd]: https://github.com/theripper93/combat-tracker-dock/blob/3b216333c0f8c4f747da0e3e1fb88ea294974e82/scripts/systems.js#L24
[m-ctd-settings]: https://github.com/theripper93/combat-tracker-dock/blob/3b216333c0f8c4f747da0e3e1fb88ea294974e82/scripts/settings.js#L11
[m-itempiles]: https://github.com/fantasycalendar/foundryvtt-itempiles/blob/6336954c763f881569744755a83f69ed7853b3bc/src/API/api.js#L495
