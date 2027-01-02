# HytaleOffline

Minerador do Hytale. **Não é mod e não roda o jogo:** lê o `Assets.zip` da instalação, que é quase todo JSON
(itens, NPCs, drops, receitas, gerador de mundo e prefabs), e monta o dataset no formato da API.

O arquivo fica em `%APPDATA%\Hytale\install\release\package\game\latest\Assets.zip` (~4 GB). A leitura inteira
leva uns 10 s.

## Uso

```powershell
# exporta para conferir (tools\HytaleOffline\out\hytale, com o dump bruto em raw\)
dotnet run --project tools\HytaleOffline

# exportar e enviar; a senha é pedida sem eco, ou lida de GP_PASSWORD
dotnet run --project tools\HytaleOffline -- --upload --user <usuário>
```

Com **duplo clique** no `HytaleOffline.exe` (em `bin\...\net9.0`), o modo interativo pergunta se envia.

| Opção | Padrão |
| --- | --- |
| `--assets <zip>` | o `Assets.zip` da instalação do launcher |
| `--out <pasta>` | `tools\HytaleOffline\out` (fora do git); grava em `<out>\<jogo>` |
| `--locale <id>` | `pt-BR`; o texto que falta cai para `en-US` |
| `--no-raw` | grava só o dataset, sem `raw\` |
| `--parallel <n>` | núcleos da máquina (leitura dos prefabs) |
| `--game <id>` | `hytale` |
| `--upload`, `--api <url>`, `--user <usuário>`, `--no-images` | como no ArcRaidersImport |

## O que sai

O mapa é um só, procedural: `orbis`. A hierarquia de locais segue a do jogo (`map.zone.*` e `map.region.*`):

| `locationType` | extId | De onde vem |
| --- | --- | --- |
| `zone` | `zone.Emerald_Wilds` | `Discovery.ZoneName` dos arquivos de `WorldGen/Zones` |
| `region` | `region.Zone1_Tier1` | cada arquivo de `WorldGen/Zones` usado pelo mundo `Default` |
| `biome` | `biome.Tile_Forest_Birch` | `WorldGen/Biomes`; filho da primeira região onde aparece |
| `structure` | `structure.Monuments.Encounter.Zone1.Tier1.Outpost` | referência de `WorldGen/PrefabPatterns` ou `UniquePrefabs` (todas as variantes juntas) |
| `cave` / `dungeon` | `cave.Dungeons_Tier1` | `WorldGen/CaveTypes`; é `dungeon` quando os nós encaixam salas `Dungeon.*` ou `Mineshaft*` |

Estrutura, caverna e masmorra ficam sob a região que contém todos os lugares onde aparecem. Se forem várias,
ficam sob a zona comum; se não houver, sob o mapa.

O que se **encontra** em cada local vai num ponto de surgimento sem posição, que vale para o local inteiro.
Quando houver um visualizador por semente, ele só preenche `position` em cada ocorrência:

| Ponto | Conteúdo |
| --- | --- |
| `resources.biome.<bioma>` | blocos das coberturas e camadas, mais os de árvores, pedras e plantas do bioma |
| `resources.ores.<região>` | veios de minério (`CaveTypes/**/Ores`: o minério é o `Filling` dos nós) |
| `contents.<estrutura>` | blocos (quantidade mínima e máxima entre as variantes; `chance` é a fração de variantes que têm o bloco) e NPCs dos marcadores (o esperado pelo peso de cada marcador) |
| `contents.cave.<caverna>` | blocos e NPCs de todas as salas e nós, só presença |

Bloco vira item pelo id. `*Base_State_Definitions_X` e `Base|Pitch=180` contam como `Base`. `Empty` e os
blocos de spawner ficam de fora; o bloco que o spawner sorteia (quase sempre um baú) entra no lugar.

**Loot de baús:** o prefab põe um `Block_Spawner_Block` com `BlockSpawnerId`, e `Item/Block/Spawners/<id>` diz o
bloco sorteado e a tabela (`ItemContainerBlock.Droplist`). Baú com a tabela escrita nele também conta. Na
estrutura, o loot vai em `drops` do ponto de conteúdo: com k baús de uma tabela, a chance de um item é a de vir em
ao menos um. Na caverna e na masmorra, a chance é a de um baú só, porque cada geração monta salas diferentes.

### Itens, NPCs, receitas e spawns

| Documento | De onde vem |
| --- | --- |
| item | `Item/Items` com a herança por `Parent`. `Quality` vira raridade (cor e nome de `Item/Qualities`), `ItemLevel` vira nível e a primeira pasta vira a categoria principal (`item.Weapon`, `item.Rock`...). Atributos: pilha, durabilidade, combustível, dano (o maior `BaseDamage` de cada tipo entre os ataques), encaixe, resistências (%) e bônus (`stat_*`) da armadura. Ícone em `Common/Icons/ItemsGenerated`. Ficam de fora os de editor, depuração e modelo, a não ser que algo os cite. |
| categoria `resource.*` | `ResourceTypes` dos itens: ingrediente "qualquer madeira" das receitas |
| entidade NPC | `NPC/Roles` Generic/Variant, resolvendo `Reference`, `Modify` e `{"Compute": ...}`. Traz vida, atitude, domesticável, drops (`DropList`) e ícone `ModelsGenerated/<Appearance>`. A categoria é a pasta (`npc.Creature`...). |
| entidade bancada | item com `BlockType.Bench`, pelo `Bench.Id`. Cada `TierLevels` vira a receita `upgrade.<bancada>.<nível>`. |
| receita `craft.<item>` | campo `Recipe` do item: `BenchRequirement` (com `RequiredTierLevel`), `KnowledgeRequired` |
| receita `recipe.<id>` | `Item/Recipes` (desmontagem, processamento) |
| receita `gather.<modo>.<bloco>` | bloco que larga outra coisa ao ser quebrado ou colhido (`BlockType.Gathering`), na bancada `gathering` ("Coleta no mundo"). É assim que o minério leva ao bloco que aparece nos locais. |
| ponto `spawn.<regra>.<local>` | `NPC/Spawn/World`: a regra cita ambientes (`Env_Zone1_Forests`), e o bioma (`Environment`) ou o nó de caverna diz em quais está. Um ponto por local, com o NPC pelo peso, `time_of_day` (de `DayTimeRange`) e `max_alive`. |

### Lojas, pesca, criação e plantio

| Documento | De onde vem |
| --- | --- |
| loja `shop.<id>` | `BarterShops`. O NPC é o papel com a interação `OpenBarterShop`. As ofertas fixas vão na categoria "Sempre à venda" e cada sorteio (`Pool`) numa "Oferta rotativa", com a regra na descrição. Estoque sorteado (`[10, 20]`) sai pelo mínimo. |
| atributo `capturable` do NPC | grupos que a Caixa de Captura aceita (`AcceptedNpcGroups` em `NPC/Groups`, com `*` de curinga) |
| receita `produce.<npc>.<item>` | `ProduceItem` a cada `ProduceTimeout`: ovo, esterco. O bicho é a estação. |
| receita `harvest.<npc>.<ferramenta>` | `IsHarvestable` e `HarvestDropList` do papel domesticado. A tesoura entra como ingrediente não gasto; o balde vira o balde com leite. |
| receita `coop.<abrigo>.<npc>` | `Farming/Coops`: o que cada morador do galinheiro produz |
| receita `fishing.<armadilha>` | a armadilha de pesca é um bloco de `Farming` cujo produto é o peixe. Com isca, outro conjunto de estágios e outra tabela (`fishing.<armadilha>.<isca>`). |
| receita `grow.<semente>` e `regrow.<bloco>` | `BlockType.Farming`: soma da duração dos estágios até o pronto, com a colheita de produto. Em muda de árvore, o produto é a madeira média da árvore adulta. `regrow` é a planta que volta a crescer depois de colhida. |
| atributos `growth_*`, `regrowth_days` | os mesmos tempos na semente e no bloco. `growth_boosts` lista adubo, água e luz com o fator de `Farming/Modifiers`. |

**Tempo:** plantas e bichos contam segundos de jogo. 86400 são um dia, que dura 48 min reais
(`DaytimeDurationSeconds` + `NighttimeDurationSeconds` de `GameplayConfigs/Default`). O `craftTimeSeconds` dessas
receitas é em segundos reais, pela média do dia.

**Estado de item:** `"State": {"Rare": {"Variant": true}}` é outro item no inventário (peixe raro, balde com leite),
citado como `*Base_State_Rare`. Vira um item próprio, `Base_State_Rare`, variante do base.

**NPC repetido:** o jogo tem um papel por comportamento (`Tamed_X`, `X_Patrol`, `X_Wander`). Com mesmo nome, visual, vida e
drops, entram como um só; os que diferem viram variante, com o contexto no nome. A lista fica em
`raw\npc-aliases.txt`. O envio não apaga os que já estavam no servidor: `node scripts/clean-hytale-npcs.js`, na raiz do
repositório, lista os que sobraram (`--apply --user <usuário>` apaga).

**Tabelas de drop** (`Drops/**`, ou embutidas): `Single` (QuantityMin..Max), `Multiple` (todos; o `Weight` do filho
é a chance em %), `Choice` (sorteia pelo peso, `RollsMin..RollsMax` vezes), `Droplist` (outra tabela). Um id que
não é tabela mas é item vale como "um desse item".

### `raw\`

O que foi lido, antes de virar documento, para explorar e decidir os próximos mapeamentos:
`inventory.txt` (quantos assets há em cada pasta), `items.json` (com a herança por `Parent` aplicada),
`worldgen.json`, `prefabs.json` e `report.md`. O `report.md` traz o resumo e tudo que não se ligou: bloco sem
item, referência sem prefab, marcador sem asset.

## Como o jogo guarda as coisas

- **Ids:** o id é o nome do arquivo (`Weapon_Axe_Bone`), e o prefab é o caminho com pontos
  (`Trees.Ash.Stage_2.X`). Numa referência a prefab, `A.B.*` pega tudo que está sob a pasta.
- **Herança:** `Parent` existe em itens e modelos. O filho herda o que não redefine, e objetos se mesclam campo
  a campo. Exceções, conferidas nos codecs do `HytaleServer.jar`: `Quality` e `Recipe` não são herdados, e
  `Armor`, `InteractionVars`, `State`, `BlockType.Gathering`, `.Farming` e `.State` são trocados inteiros quando o
  filho os define. Nas coberturas do gerador, `Parent` é outra coisa: a máscara de blocos.
- **Ligação com o bioma:** os padrões de prefab e as coberturas apontam o bioma, e o bioma aponta a região.
  O bioma não lista o que tem.
- **Traduções:** `Server/Languages/<idioma>/server.lang`, com linhas `chave = valor` e `\` no fim para continuar
  na linha seguinte. Nos assets a chave vem como `server.items.X.name`.
- **Dois geradores:** `Server/HytaleGenerator` é o gerador novo, usado nos mundos de portal e de região avulsa.
  Ainda não é lido.

## Próximos passos

Instâncias (`Instances`: Forgotten Temple, Deepworks) e os mundos de portal do `HytaleGenerator`, onde caem as
regras de spawn que hoje ficam sem local (`Spawns_Portals_*`). Também os marcadores de spawn fora de prefab
(`NPC/Spawn/Beacons`), efeitos de consumíveis e poções (`Entity/Effects`) e o poder das
ferramentas por tipo de coleta (`Tool.Specs`).
