# FareverImport

Importa o mapa do Farever (Siagarta) da [API pública do MetaForge](https://metaforge.app/api-access/farever).
Com `--content`, lê criaturas, itens, receitas e ícones do jogo instalado ([seção própria](#criaturas-itens-e-ícones)).
**Não é mod**: os arquivos do jogo só são lidos. O mapa são duas requisições por execução:

- `/api/farever/map`: todos os marcadores (documentada);
- `/api/farever/map/zones/siagarta`: as fronteiras das zonas. O mapa do site usa, mas a documentação não lista, então
  pode mudar sem aviso.

Os nomes de lugar (`places.json`, 118) não estão na API: foram copiados uma vez da página do mapa.

## Regras do MetaForge

- **Crédito com link no rodapé do site é obrigatório.** Está em `src/domain/dataCredits.ts` e aparece em todas as telas
  do jogo `farever`. Se importar com outro `--game`, inclua o id lá.
- Cache do nosso lado: a resposta fica em `data\` e só é buscada de novo depois de um dia, ou com `--refresh`.
- Até 20 requisições por minuto sem chave.
- Eles pedem o nome do projeto no User-Agent. Hoje vai um genérico (`UserAgent` em `Source/MetaForgeSource.cs`).

## Uso

```powershell
# exporta para conferir (tools\FareverImport\out\farever)
dotnet run --project tools\FareverImport

# exportar e enviar; a senha é pedida sem eco, ou lida de GP_PASSWORD
dotnet run --project tools\FareverImport -- --upload --user <usuário>
```

| Opção | Padrão |
| --- | --- |
| `--refresh` | desligado; ignora o cache de menos de um dia |
| `--out <pasta>` | `tools\FareverImport\out` |
| `--game <id>` | `farever` (criado no primeiro envio, precisa de `platform_admin`) |
| `--content` | desligado; em vez do mapa, faz criaturas, itens, receitas, ícones, masmorras e conjuntos |
| `--translations` | desligado; em vez do mapa, faz os nomes e as descrições nos idiomas do jogo ([seção própria](#nomes-e-descrições-nos-idiomas-do-jogo)) |
| `--game-dir <pasta>` | achada pela Steam |
| `--upload`, `--api <url>`, `--user <usuário>` | como no ArcRaidersImport |

Reenviar é seguro, mas o documento vai inteiro: o que foi editado no site em algo importado volta ao que está aqui,
inclusive a configuração do mapa. Imagens anexadas ficam. O envio nunca apaga: marcador que mudar de lugar no
MetaForge ganha outro id, e o antigo precisa ser removido à mão. Depois de reenviar o mapa, rode o `--content` de novo: o
mapa apaga o loot e os status das criaturas e o que há dentro das masmorras.

## O que vira o quê

| MetaForge | Game Planner |
| --- | --- |
| fronteiras (`nescent-1`, `nescent-2`...) | um local `zone` por zona. Anel dentro de anel é buraco: há platôs de Azuram encravados em Nescent |
| entradas de masmorra e nomes de lugar | locais `dungeon` e `poi`, dentro da zona |
| orbes, baús e desafios de orbes | categoria Coletáveis |
| plantas e minérios | categoria Recursos |
| criaturas | uma entidade por nome, com a família como sub-categoria |
| pontos de interesse, travessia, NPCs, missões | uma entidade por tipo; o nome específico fica no ponto |

Cada marcador é um ponto de surgimento com posição, ligado à zona que o contém. Cerca de 500 ficam fora de todas as
fronteiras (ilhas, cavernas na costa) e vão para a zona mais próxima. Nomes e categorias estão em
`Mapping/MarkerCatalog.cs`; subcategoria nova no MetaForge sai como aviso.

**Y invertido:** no Farever o Y cresce para o sul. O importador troca o sinal na leitura, então `lat` 6189 vira `y` -6189. O
`worldExtent` da página deles vem na ordem lat, lng: os limites são x de -1536 a 12800 e y de -11264 a 3072.

**Fundo:** se existir `data\map.jpg`, ela vai como fundo e o mapa é `single`; sem ela, o mapa é `procedural`, só com os
contornos. A imagem tem 4096 × 4096 e cobre os
limites acima. O arquivo fica fora do git e a ferramenta não o baixa: guarde uma cópia. A permissão da API do MetaForge
cobre os dados, não a arte nem os ícones.

## Nomes e descrições nos idiomas do jogo

```powershell
# confere sem enviar (tools\FareverImport\out\translations); parte do que está no site do --api
dotnet run --project tools\FareverImport -- --translations --api <url>
dotnet run --project tools\FareverImport -- --translations --api <url> --upload --user <usuário>
```

O inglês é o próprio `data.cdb`; os outros nove idiomas (pt-BR, de, es, fr, ja, ko, pl, ru, zh) vêm de
`lang/export_<idioma>.xml` no `res.pak`, e os códigos são os que o site usa em `?lang=`. Rode **por último**, depois do
mapa e do `--content`: o que é traduzido é o que já está no site, casado pelo nome em inglês. Nome montado pelo
importador ("Formula: ...", "Infusion: ...") é montado de novo em cada idioma.

Vão também os títulos em volta do conteúdo: categorias, conjuntos e grupos, lojas, atributos com seções e valores (tipo,
classe, facção...), raridades, profissão pedida pela receita, receitas "Abrir ..." e nós do filtro do mapa. Onde o jogo tem o nome, vale o dele
(`Translations/TitleTranslations.cs`); os que são nossos estão traduzidos à mão em `Translations/SiteTitles.cs`. O resumo
lista título novo sem tradução: acrescente a linha lá. Título que no site já está em português não recebe pt-BR.

As descrições de itens e criaturas são trocadas trecho a trecho (texto, habilidades), a partir da que está no site: a que foi
reescrita lá tem trecho que não é do jogo e fica sem tradução; o resumo lista cada uma. Os números do dano e da cura não
existem no banco, e a palavra que entra no lugar deles segue as regras de cada idioma em `Items/GameWords.cs`.

O texto de "Como obter" e as descrições dos conjuntos ainda não são traduzidos. Ponto que o MetaForge batizou (baú, orbe, objetivo de missão) não tem texto no jogo e continua
em inglês; o resumo lista cada um. Renomear algo no site tira o par dele no próximo envio, mas não apaga a tradução já gravada.

## Criaturas, itens e ícones

```powershell
# confere sem enviar; parte do que está no site do --api (leitura sem senha)
dotnet run --project tools\FareverImport -- --content --api <url>
dotnet run --project tools\FareverImport -- --content --api <url> --upload --user <usuário>
```

A fonte é o `data.cdb` (CastleDB, JSON) dentro de `res.light.pak`, sem criptografia. Envie o mapa antes: as criaturas são
casadas pelo nome com as entidades do site. As que não estão no mapa mas estão em masmorra, no Códice ou são
invocadas por Soulstone entram como entidades novas.

**Não desfaz edições do site.** Tudo parte do documento que está lá:

- Entidade: só mudam o nível, os atributos daqui e os drops de itens do jogo.
- Item com mais de uma revisão: ficam o nome, a descrição, a raridade, o preço e as categorias de lá; nível e atributos
  daqui são atualizados.
- Entrada de masmorra: entram ou são atualizadas só as criaturas daqui; o resto do ponto fica.
- Ponto de invocação: entram a criatura, a condição da pedra e, se faltarem, o texto e o ícone; o resto do ponto fica.
- Conjunto: nome e textos de lá ficam. A ordem é a daqui, e membro acrescentado à mão vai para o fim do grupo.
- Ícone só vai para quem não tem. Receita, categoria, raridade e definição de atributo que já existem não são reenviadas.

Para refazer uma receita ou trocar um ícone depois de um patch, apague no site e envie de novo.

O que vem direto do banco e o que é dedução nossa, porque a conta é feita pelo código do jogo:

- **Do banco:** níveis, tabelas de loot, quantidades e a curva por nível.
- **Dedução:** vida e ataque (ordem dos multiplicadores e interpolação entre níveis), por isso "estimados" no site. Chefe de
  masmorra é para um jogador, fora do modo heroico.
- **Dedução:** tabela com a flag `Weights` sorteia uma linha pelo peso; as outras rolam cada linha à parte.
- **Dedução:** inimigo com a flag `Unique` também usa a tabela `FoeUniqueDrops`, pelo nome dela.

- **Dedução:** a tabela da família soma com as da própria criatura. O MetaForge lista assim.

Quando a chance muda com o nível, fica a maior. Loot do modo heroico ou que exige reputação vai com a condição escrita no
drop. Linha que pede um nível em que a criatura não aparece fica de fora (o MetaForge mostra essas também).

### Itens

Entram todos os itens com nome; de fora ficam os de teste (`Internal` em `Items/ItemDatasetBuilder.cs`) e os sem nome que
nenhum drop cita. As receitas são as de profissão (`craft`, com a ferramenta no papel de bancada) e as combinações
(`completable`: motes em fragmento, pacote perdido em completo).

Receita que o jogo sorteia é variante da "Random Recipe" (`WorldRecipeWithJob`), o que baús, atividades e criaturas soltam: a
página dela mostra essas fontes. Não há receita certa por baú: os 34 Recipe Chests são iguais, e a escolha é feita no servidor.

O que não vai, por não estar no banco ou não estar claro:

- preço 1, que é o que fica em quase tudo que não teve preço definido;
- custo em ouro das receitas (`craft.cost`) e a tabela extra que elas sorteiam (`craft.loot`);
- texto de habilidade com número que não se resolve: sai só o nome dela.

### Atributos dos equipamentos

`Items/GearStats.cs` refaz a conta do jogo. Com nível efetivo = nível + bônus da raridade (`iLevelBonus` / 10) e
passo = nível efetivo - 1, de 49:

| Grupo | Conta |
| --- | --- |
| principal | curva exponencial da classe × proporção geral (0,5 a 0,9, também exponencial) × proporção da peça; com duas classes, × 0,75 |
| vitalidade | média das classes, igual à de cima, ÷ 3 |
| secundários | curva × proporção da peça ÷ número de classes; qual deles, a facção decide |
| armadura | reta de 162 a 1795 × proporção da peça × r / (1 - r), com r = redução média das classes, relativo a r = 0,25 |

Uncommon de uma classe só tem vitalidade; de duas, só os principais. Isso e o peso da raridade no preço não estão no
banco: saíram dos valores publicados pelo MetaForge. Em 17 peças conferidas com ele (2026-12-28), só uma divergiu, em 1
ponto de armadura.

Os valores são para o nível em `stats_level`: o próprio, em peça sorteada ou fabricada, e o máximo do jogo nas outras.

### Ícones

São os retratos de `res.pak` (`UI/Portraits`), DDS em BC7 convertidos para PNG. Quem só tem quadro de atlas fica sem.
O arquivo tem 5,9 GB, mas só o índice e os retratos usados são lidos.

### Masmorras

As fases (`Level/POI` em `res.levels.pak`) são HBSON, o JSON binário do Heaps, lido por `Source/Hbson.cs`. A fase é casada
com os pontos Dungeon Entrance e Dungeon Boss pelo nome da atividade dela. O do chefe usa o retrato dele como ícone. Em cada
ponto:

- **Nível:** o da criatura (`unit.lvl`). O da atividade é só o recomendado. No modo heroico o jogo troca tudo pelo nível
  máximo.
- **Quantidade:** pontos de surgimento para um jogador; a máxima é para quatro (`minPlayerCount` e `countPerPlayers`).
- **Sem quantidade:** criatura que só vem em onda (`waveSpawner`), que se repete durante a luta. O que o chefe invoca por
  habilidade fica de fora.

Nó com `enabled: false` não conta: a Crabgantua, por exemplo, está duas vezes na fase. Criatura que a fase cita e o banco
não tem sai como aviso.

### Invocações

Cada Soulstone faz uma criatura aparecer na Summoning Stone dela (Baphometal, Luciferrari...). Essas criaturas não estão em
fase nenhuma e não têm a flag `Boss`, só `Unique`. O banco não liga a pedra à criatura: o par sai do nome ("Baphometal
Soulstone"), e o do ponto também. Em cada ponto:

- a criatura entra como ocupante, com o nível dela;
- a pedra entra na condição `summon_item`, e o resumo diz para usá-la ali;
- o ícone do ponto é o da pedra.

Pedra sem criatura ou sem ponto, e ponto sem pedra, saem como aviso. Reenviar o mapa apaga essas ligações, como as das
masmorras: rode o `--content` depois.

### Como obter os itens

`Items/ItemSources.cs` completa o que não vem de criatura nem de profissão:

- **Baús e atividades do mapa:** cada ponto casa com o registro do jogo pela posição (`site = jogo * 16/9 + (4096, 6144)`) e
  ganha os drops da tabela dele. Atividade de facção também dá, com 20% de chance, uma peça Rare da facção; chefe de
  masmorra no modo normal sempre dá uma, que não é arma. A regra está no código do jogo (`HItem.getFactionLootTable`).
- **Recursos:** os drops da tabela de cada minério e planta.
- **Lojas:** uma por vendedor. Sem custo próprio, o preço é o `sellPrice` do item em ouro, como no jogo. O site só aceita uma
  moeda por oferta: a segunda vai no nome da seção. Vendedor com `releaseStatus: 2` é da versão de prévia e fica de fora.
- **Caches:** receita "Abrir ...", sem chance.
- **Atributo "Como obter":** o que não é ligação com outro conteúdo (equipamento aleatório, conquista, conversa, equipamento
  inicial). Item sem nada disso diz "Nenhuma fonte encontrada nos dados do jogo".

Loja e receita que já existem no site não são reenviadas. Reenviar o mapa apaga os drops dos pontos.

### Conjuntos

- **Códice 1 a 4:** uma região por conjunto, com uma seção por tipo de criatura. O jogo não guarda essa ordem, ele a monta ao
  carregar: percorre os pontos de surgimento das fases e depois os do mundo, na ordem dos arquivos, e registra cada
  criatura na primeira vez, na zona do ponto e nas de cima. `Creatures/Spawners.cs` faz o mesmo; a regra foi lida no
  código do jogo. Ficam de fora as que têm a flag `NoCodex`. Criaturas diferentes com o mesmo nome são uma entidade só no
  site, então a contagem pode ser menor que a do jogo.
- **Equipamentos para cada classe:** uma seção por peça, por nível e raridade. Peça de duas classes está nas duas; anéis,
  colares e berloques sem classe estão em todas, porque o jogo só cobra classe.
