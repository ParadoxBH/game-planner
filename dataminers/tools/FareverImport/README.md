# FareverImport

Importa o mapa do Farever (Siagarta) da [API pública do MetaForge](https://metaforge.app/api-access/farever).
**Não é mod e não lê o jogo.** São duas requisições por execução:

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
| `--upload`, `--api <url>`, `--user <usuário>` | como no ArcRaidersImport |

Reenviar é seguro, mas o documento vai inteiro: o que foi editado no site em algo importado volta ao que está aqui,
inclusive a configuração do mapa. Imagens anexadas ficam. O envio nunca apaga: marcador que mudar de lugar no
MetaForge ganha outro id, e o antigo precisa ser removido à mão.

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