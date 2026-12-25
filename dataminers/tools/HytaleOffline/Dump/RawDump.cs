using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using GamePlanner.Core.Mining;
using GamePlanner.Hytale.Mapping;
using GamePlanner.Hytale.Source;
using GamePlanner.Hytale.World;

namespace GamePlanner.Hytale.Dump
{
    /// <summary>
    /// O que foi lido, antes de virar documento da API, para explorar e decidir o mapeamento: em out\&lt;jogo&gt;\raw.
    ///   inventory.txt  quantos assets há em cada pasta do zip
    ///   items.json     todos os itens com a herança aplicada
    ///   worldgen.json  regiões, biomas (blocos e prefabs de cada um) e cavernas
    ///   prefabs.json   conteúdo de cada prefab lido (blocos, marcadores de NPC, baús, encaixes)
    ///   report.md      resumo e tudo que não se ligou (bloco sem item, referência sem prefab...)
    /// </summary>
    public static class RawDump
    {
        private static readonly JsonWriterOptions WriterOptions = new JsonWriterOptions
        {
            Indented = true,
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        };

        public static string Write(string directory, HytaleDatasetBuilder builder)
        {
            HytaleContext context = builder.Context;
            WorldGraph graph = builder.Graph;
            PrefabComposer composer = builder.Composer;
            WorldMapper mapper = builder.World;
            Directory.CreateDirectory(directory);
            WriteInventory(Path.Combine(directory, "inventory.txt"), context.Assets.Archive);
            WriteItems(Path.Combine(directory, "items.json"), context.Assets);
            WriteWorld(Path.Combine(directory, "worldgen.json"), graph);
            WritePrefabs(Path.Combine(directory, "prefabs.json"), composer);
            WriteReport(Path.Combine(directory, "report.md"), builder);
            // Papéis fundidos no base: quem já enviou uma versão anterior pode apagar estes no site.
            File.WriteAllLines(Path.Combine(directory, "npc-aliases.txt"),
                context.NpcAliases.OrderBy(a => a.Key, StringComparer.Ordinal).Select(a => a.Key + " -> " + a.Value));
            return directory;
        }

        private static void WriteInventory(string path, AssetArchive archive)
        {
            var groups = archive.AllPaths
                .Select(p => (Folder: FolderOf(p), Ext: Path.GetExtension(p).ToLowerInvariant()))
                .GroupBy(x => x)
                .OrderBy(g => g.Key.Folder, StringComparer.Ordinal).ThenBy(g => g.Key.Ext, StringComparer.Ordinal);
            var text = new StringBuilder();
            foreach (var group in groups) text.Append($"{group.Count(),7}  {group.Key.Folder}  {group.Key.Ext}\n");
            File.WriteAllText(path, text.ToString());
        }

        /// <summary>Até três níveis de pasta: "Server/Item/Items".</summary>
        private static string FolderOf(string path)
        {
            string[] parts = path.Split('/');
            return string.Join("/", parts.Take(Math.Min(parts.Length - 1, 3)));
        }

        private static void WriteItems(string path, HytaleAssets assets)
        {
            using FileStream file = File.Create(path);
            using var w = new Utf8JsonWriter(file, WriterOptions);
            w.WriteStartObject();
            foreach (string id in assets.Items.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                w.WritePropertyName(id);
                w.WriteStartObject();
                w.WriteString("$path", assets.Items.Paths[id]);
                w.WriteString("$name", assets.ItemName(id));
                foreach (var field in assets.Items.Get(id))
                {
                    w.WritePropertyName(field.Key);
                    if (field.Value == null) w.WriteNullValue();
                    else field.Value.WriteTo(w);
                }
                w.WriteEndObject();
            }
            w.WriteEndObject();
        }

        private static void WriteWorld(string path, WorldGraph graph)
        {
            using FileStream file = File.Create(path);
            using var w = new Utf8JsonWriter(file, WriterOptions);
            w.WriteStartObject();

            w.WriteStartObject("regions");
            foreach (RegionNode region in graph.Regions.Values.OrderBy(r => r.Id, StringComparer.Ordinal))
            {
                w.WriteStartObject(region.Id);
                w.WriteString("zone", region.Zone);
                w.WriteString("caveConfig", region.CaveConfig);
                Strings(w, "biomes", region.Biomes);
                Strings(w, "caves", region.Caves);
                w.WriteEndObject();
            }
            w.WriteEndObject();

            w.WriteStartObject("biomes");
            foreach (BiomeNode biome in graph.Biomes.Values.OrderBy(b => b.Id, StringComparer.Ordinal))
            {
                w.WriteStartObject(biome.Id);
                w.WriteString("type", biome.Kind);
                w.WriteString("mapColor", biome.MapColor);
                Strings(w, "regions", biome.Regions);
                w.WriteStartObject("blocks");
                foreach (var block in biome.Blocks.OrderBy(b => b.Key, StringComparer.Ordinal)) Strings(w, block.Key, block.Value);
                w.WriteEndObject();
                Placed(w, "prefabs", biome.Prefabs);
                w.WriteEndObject();
            }
            w.WriteEndObject();

            w.WriteStartObject("caves");
            foreach (CaveNode cave in graph.Caves.Values.OrderBy(c => c.Id, StringComparer.Ordinal))
            {
                w.WriteStartObject(cave.Id);
                w.WriteString("name", cave.Name);
                Strings(w, "regions", cave.Regions);
                w.WriteNumber("nodes", cave.Nodes.Count);
                Strings(w, "missingNodes", cave.MissingNodes);
                Strings(w, "blocks", cave.Blocks.OrderBy(b => b, StringComparer.Ordinal));
                Placed(w, "prefabs", cave.Prefabs);
                w.WriteEndObject();
            }
            w.WriteEndObject();

            Placed(w, "uniques", graph.Uniques);
            w.WriteEndObject();
        }

        private static void WritePrefabs(string path, PrefabComposer composer)
        {
            using FileStream file = File.Create(path);
            using var w = new Utf8JsonWriter(file, WriterOptions);
            w.WriteStartObject();
            foreach (PrefabInfo info in composer.Scanned.Values.OrderBy(p => p.Id, StringComparer.OrdinalIgnoreCase))
            {
                w.WriteStartObject(info.Id);
                if (info.Error != null) w.WriteString("error", info.Error);
                w.WriteString("size", $"{info.SizeX}x{info.SizeY}x{info.SizeZ}");
                Counts(w, "blocks", info.Blocks);
                Counts(w, "spawnMarkers", info.SpawnMarkers);
                Counts(w, "containers", info.Containers);
                Counts(w, "blockSpawners", info.BlockSpawners);
                Counts(w, "fluids", info.Fluids);
                Strings(w, "children", info.Children);
                w.WriteEndObject();
            }
            w.WriteEndObject();
        }

        private static void WriteReport(string path, HytaleDatasetBuilder builder)
        {
            HytaleContext context = builder.Context;
            WorldGraph graph = builder.Graph;
            PrefabComposer composer = builder.Composer;
            WorldMapper mapper = builder.World;
            ItemMapper items = builder.Items;
            HytaleAssets assets = context.Assets;
            MinedDataset dataset = context.Dataset;
            var r = new StringBuilder();
            r.Append("# Hytale — relatório da leitura\n\n");
            r.Append($"Arquivo: `{assets.Archive.Path}` ({assets.Archive.Count} entradas)\n\n");

            r.Append("## Lido\n\n");
            r.Append($"- Itens: {assets.Items.Count} ({items.Untranslated} enviados sem tradução, {items.Hidden} de editor/depuração fora)\n");
            r.Append($"- NPCs: {assets.NpcRoles.Count} papéis ({builder.Npcs.Unnamed} sem nome fora, {builder.Npcs.Merged} comportamentos fundidos no papel base)\n");
            r.Append($"- Regras de spawn no mundo: {builder.Spawns.Rules}\n");
            r.Append($"- Blocos que crescem: {builder.Farming.Plants}; NPCs capturáveis: {builder.Livestock.Capturable}; lojas: {assets.BarterShops.Count}\n");
            r.Append($"- Traduções ({assets.Lang.Locale}): {assets.Lang.Count}\n");
            r.Append($"- Regiões no mundo padrão: {graph.Regions.Count}, em {graph.Regions.Values.Select(x => x.Zone).Distinct().Count()} zonas\n");
            r.Append($"- Biomas: {graph.Biomes.Count} (de {assets.Biomes.Count} arquivos)\n");
            r.Append($"- Cavernas: {graph.Caves.Count} tipos (de {assets.CaveTypes.Count})\n");
            r.Append($"- Prefabs: {assets.Prefabs.Count} no zip, {composer.Scanned.Count} lidos " +
                     $"({composer.Scanned.Values.Sum(p => p.FileSize) / (1024 * 1024)} MB)\n");
            r.Append($"- Estruturas (grupos de prefab que são lugar): {mapper.Structures.Count}\n\n");

            r.Append("## Dataset\n\n");
            r.Append($"- Mapas {dataset.Maps.Count}, locais {dataset.Locations.Count}, pontos {dataset.SpawnPoints.Count}, itens {dataset.Items.Count}, " +
                     $"entidades {dataset.Entities.Count}, receitas {dataset.Recipes.Count}, categorias {dataset.Categories.Count}, " +
                     $"raridades {dataset.Rarities.Count}, imagens {dataset.Images.Count}\n");
            foreach (var type in dataset.Locations.GroupBy(l => l.LocationType).OrderBy(g => g.Key))
                r.Append($"  - {type.Key}: {type.Count()}\n");
            r.Append('\n');

            Section(r, "Prefabs com erro de leitura", composer.Scanned.Values.Where(p => p.Error != null).Select(p => p.Id + ": " + p.Error));
            Section(r, "Blocos sem item (nome: vezes)", context.Blocks.Unknown.OrderByDescending(p => p.Value).Select(p => $"{p.Key}: {p.Value}"));
            Section(r, "Referências a prefab sem nenhum arquivo", composer.Unmatched);
            Section(r, "Marcadores de NPC sem asset", context.MissingMarkers);
            Section(r, "Spawners de bloco sem asset", context.MissingSpawners);
            Section(r, "Tabelas de drop sem arquivo", context.Drops.Missing);
            Section(r, "Regras de spawn sem local (ambiente que nenhum bioma ou caverna usa)", builder.Spawns.UnplacedRules);
            Section(r, "Plantas sem produto mapeado", builder.Farming.WithoutProduct);
            Section(r, "Itens citados sem asset", context.ReferencedItems.Where(i => !assets.Items.Contains(i)).OrderBy(i => i));
            Section(r, "Nós de caverna sem asset", graph.Caves.Values.SelectMany(c => c.MissingNodes).Distinct());
            Section(r, "Biomas citados fora do mundo padrão", graph.UnknownBiomes);

            r.Append("## Estruturas de superfície\n\n| Grupo | Variantes | Regiões | Biomas |\n|---|---|---|---|\n");
            foreach (StructureGroup group in mapper.Structures.OrderBy(g => g.Key, StringComparer.OrdinalIgnoreCase))
                r.Append(CultureInfo.InvariantCulture,
                    $"| `{group.Key}` | {group.Variants} | {string.Join(", ", group.Regions)} | {group.Biomes.Count} |\n");

            r.Append("\n## Cavernas\n\n| Tipo | Regiões | Nós | Prefabs (sem natureza) |\n|---|---|---|---|\n");
            foreach (CaveNode cave in graph.Caves.Values.OrderBy(c => c.Id, StringComparer.Ordinal))
                r.Append(CultureInfo.InvariantCulture,
                    $"| `{cave.Id}` | {string.Join(", ", cave.Regions)} | {cave.Nodes.Count} | {cave.Prefabs.Count(p => !WorldMapper.IsNature(p.Reference))} |\n");

            r.Append("\n## Avisos\n\n");
            foreach (string warning in assets.Warnings.Concat(dataset.Warnings)) r.Append("- ").Append(warning).Append('\n');
            File.WriteAllText(path, r.ToString());
        }

        private static void Section(StringBuilder r, string title, IEnumerable<string> lines)
        {
            List<string> list = lines.ToList();
            r.Append($"## {title} ({list.Count})\n\n");
            foreach (string line in list.Take(200)) r.Append("- `").Append(line).Append("`\n");
            if (list.Count > 200) r.Append($"- ... e mais {list.Count - 200}\n");
            r.Append('\n');
        }

        private static void Strings(Utf8JsonWriter w, string name, IEnumerable<string> values)
        {
            w.WriteStartArray(name);
            foreach (string value in values) w.WriteStringValue(value);
            w.WriteEndArray();
        }

        private static void Counts(Utf8JsonWriter w, string name, Dictionary<string, int> counts)
        {
            if (counts.Count == 0) return;
            w.WriteStartObject(name);
            foreach (var pair in counts.OrderByDescending(p => p.Value).ThenBy(p => p.Key, StringComparer.Ordinal))
                w.WriteNumber(pair.Key, pair.Value);
            w.WriteEndObject();
        }

        private static void Placed(Utf8JsonWriter w, string name, IEnumerable<PlacedPrefab> placed)
        {
            w.WriteStartArray(name);
            foreach (PlacedPrefab p in placed)
            {
                w.WriteStartObject();
                w.WriteString("prefab", p.Reference);
                w.WriteString("source", p.Source);
                if (p.Region != null) w.WriteString("region", p.Region);
                if (p.Label != null) w.WriteString("label", p.Label);
                w.WriteBoolean("nature", WorldMapper.IsNature(p.Reference));
                w.WriteEndObject();
            }
            w.WriteEndArray();
        }
    }
}
