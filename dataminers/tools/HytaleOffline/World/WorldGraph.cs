using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using GamePlanner.Hytale.Source;

namespace GamePlanner.Hytale.World
{
    /// <summary>
    /// O gerador de mundo do Hytale (Server/WorldGen, o "HytaleAssets" que o mundo padrão usa), lido como grafo:
    ///
    ///   zona (Emerald_Wilds) -> região (Zone1_Tier1, um arquivo em Zones/) -> bioma (Biomes/, aponta as regiões)
    ///
    /// e o que cada bioma tem, lido ao contrário: coberturas (Covers/) e camadas (Layers/) listam os biomas onde
    /// põem blocos; padrões de prefab (PrefabPatterns/) listam os biomas onde põem prefabs. As cavernas pendem
    /// da região: o tipo de caverna (CaveTypes/) diz para quais CaveConfig vale, e os nós (CaveNodes/) formam uma
    /// árvore a partir do Entry, cada um com blocos de cobertura e prefabs. UniquePrefabs/ é o que aparece uma
    /// vez por região (sala de surgimento, portal do templo).
    ///
    /// O HytaleGenerator (Server/HytaleGenerator) é o gerador novo, usado nos mundos de portal e de região
    /// avulsa; fica para depois.
    /// </summary>
    public sealed class WorldGraph
    {
        public const string DefaultWorld = "Default";

        public readonly Dictionary<string, RegionNode> Regions = new Dictionary<string, RegionNode>(StringComparer.Ordinal);
        public readonly Dictionary<string, BiomeNode> Biomes = new Dictionary<string, BiomeNode>(StringComparer.Ordinal);
        public readonly Dictionary<string, CaveNode> Caves = new Dictionary<string, CaveNode>(StringComparer.Ordinal);
        public readonly List<PlacedPrefab> Uniques = new List<PlacedPrefab>();

        /// <summary>Biomas citados por coberturas e padrões que não existem ou não estão no mundo padrão.</summary>
        public readonly SortedSet<string> UnknownBiomes = new SortedSet<string>(StringComparer.Ordinal);

        public static WorldGraph Build(HytaleAssets assets)
        {
            var graph = new WorldGraph();
            graph.ReadRegions(assets);
            graph.ReadBiomes(assets);
            graph.ReadBlockSources(assets, assets.Covers, "cover");
            graph.ReadBlockSources(assets, assets.Layers, "layer");
            graph.ReadPrefabPatterns(assets);
            graph.ReadCaves(assets);
            graph.ReadUniques(assets);
            return graph;
        }

        private void ReadRegions(HytaleAssets assets)
        {
            foreach (string id in assets.Zones.Ids)
            {
                JsonObject zone = assets.Zones.Get(id);
                bool inDefault = Json.Arr(zone, "Worlds").Any(w => Json.Str(w, "World") == DefaultWorld);
                if (!inDefault) continue;
                JsonObject discovery = Json.Obj(zone, "Discovery");
                Regions[id] = new RegionNode
                {
                    Id = id,
                    Zone = Json.Str(discovery, "ZoneName"),
                    CaveConfig = Json.Str(zone, "CaveConfig"),
                    Folder = assets.Zones.SubFolder(id),
                };
            }

            // Região sem Discovery (o Templo) fica na zona das irmãs de mesmo prefixo ("Zone1_Temple" -> a zona
            // das outras "Zone1_*"); sem irmã, o próprio prefixo.
            foreach (RegionNode region in Regions.Values.Where(r => r.Zone == null))
            {
                string prefix = Prefix(region.Id);
                region.Zone = Regions.Values.Where(r => r.Zone != null && Prefix(r.Id) == prefix)
                    .GroupBy(r => r.Zone).OrderByDescending(g => g.Count()).Select(g => g.Key).FirstOrDefault() ?? prefix;
            }
        }

        private static string Prefix(string regionId)
        {
            int cut = regionId.IndexOf('_');
            return cut > 0 ? regionId[..cut] : regionId;
        }

        private void ReadBiomes(HytaleAssets assets)
        {
            foreach (string id in assets.Biomes.Ids)
            {
                JsonObject biome = assets.Biomes.Get(id);
                List<string> regions = Json.Arr(biome, "Zones").Select(z => Json.Str(z, "Zone"))
                    .Where(z => z != null && Regions.ContainsKey(z)).Distinct().ToList();
                if (regions.Count == 0) continue;
                var node = new BiomeNode
                {
                    Id = id,
                    Kind = Json.Str(biome, "Type"),
                    MapColor = Json.Str(biome, "MapColor"),
                    Regions = regions,
                };
                // Ambientes (Server/Environments): o padrão e os que entram por máscara de ruído. É por eles que os
                // spawns de NPC (NPC/Spawn/World) chegam ao bioma.
                Json.Collect(Json.Obj(biome, "Environment"), "Name", node.Environments);
                Biomes[id] = node;
                foreach (string region in regions) Regions[region].Biomes.Add(id);
            }
        }

        /// <summary>Coberturas e camadas: cada objeto com "Biome" põe os blocos que tem dentro naquele bioma.</summary>
        private void ReadBlockSources(HytaleAssets assets, AssetCatalog catalog, string kind)
        {
            foreach (string id in catalog.Ids)
            {
                JsonObject asset = catalog.Get(id);
                foreach (JsonObject entry in Json.ObjectsWith(asset, "Biome"))
                {
                    string biomeId = Json.Str(entry, "Biome");
                    if (!Biomes.TryGetValue(biomeId, out BiomeNode biome))
                    {
                        UnknownBiomes.Add(biomeId);
                        continue;
                    }
                    var blocks = new HashSet<string>(StringComparer.Ordinal);
                    Json.Collect(entry, "Block", blocks);
                    foreach (string block in blocks) biome.AddBlock(block, kind + ":" + id);
                }
            }
        }

        private void ReadPrefabPatterns(HytaleAssets assets)
        {
            foreach (string id in assets.PrefabPatterns.Ids)
            {
                JsonObject pattern = assets.PrefabPatterns.Get(id);
                foreach (JsonObject entry in Json.ObjectsWith(pattern, "Biome"))
                {
                    string biomeId = Json.Str(entry, "Biome");
                    if (!Biomes.TryGetValue(biomeId, out BiomeNode biome))
                    {
                        UnknownBiomes.Add(biomeId);
                        continue;
                    }
                    var refs = new List<string>();
                    Json.Collect(entry, "Prefab", refs);
                    foreach (string reference in refs.Distinct())
                        biome.Prefabs.Add(new PlacedPrefab { Reference = reference, Source = "pattern:" + id });
                }
            }
        }

        private void ReadCaves(HytaleAssets assets)
        {
            var regionsByCaveConfig = Regions.Values.Where(r => r.CaveConfig != null)
                .GroupBy(r => r.CaveConfig).ToDictionary(g => g.Key, g => g.Select(r => r.Id).ToList());

            foreach (string id in assets.CaveTypes.Ids)
            {
                JsonObject type = assets.CaveTypes.Get(id);
                List<string> regions = Json.Arr(type, "CaveConfigs").Select(c => Json.Str(c, "CaveConfig"))
                    .Where(c => c != null && regionsByCaveConfig.ContainsKey(c))
                    .SelectMany(c => regionsByCaveConfig[c]).Distinct().ToList();
                if (regions.Count == 0) continue;

                string folder = assets.CaveTypes.SubFolder(id);
                var cave = new CaveNode
                {
                    Id = id,
                    Name = Json.Str(type, "Name") ?? id,
                    Regions = regions,
                    IsOreVein = folder.EndsWith("Ores", StringComparison.OrdinalIgnoreCase) ||
                                folder.Contains("/Ores", StringComparison.OrdinalIgnoreCase),
                };
                var queue = new Queue<string>(Json.Strings(type, "Entry"));
                while (queue.Count > 0)
                {
                    string nodeId = queue.Dequeue();
                    if (!cave.Nodes.Add(nodeId)) continue;
                    JsonObject node = assets.CaveNodes.Get(nodeId);
                    if (node == null)
                    {
                        cave.MissingNodes.Add(nodeId);
                        continue;
                    }
                    var children = new List<string>();
                    Json.Collect(node, "Node", children);
                    foreach (string child in children) queue.Enqueue(child);

                    // Blocos de cobertura ("Block") e o que preenche o nó ("Filling": é assim que os veios de
                    // minério entram, em nós embutidos como Shared/Ores/Zone1_CopperPlacement).
                    var blocks = new HashSet<string>(StringComparer.Ordinal);
                    Json.Collect(node, "Block", blocks);
                    Json.Collect(node, "Filling", blocks);
                    cave.Blocks.UnionWith(blocks);
                    Json.Collect(node, "Environment", cave.Environments);

                    var prefabs = new List<string>();
                    Json.Collect(node, "Prefab", prefabs);
                    foreach (string reference in prefabs.Distinct())
                        cave.Prefabs.Add(new PlacedPrefab { Reference = reference, Source = "cave:" + id + "/" + nodeId });
                }
                Caves[id] = cave;
                foreach (string region in regions) Regions[region].Caves.Add(id);
            }
        }

        private void ReadUniques(HytaleAssets assets)
        {
            foreach (string id in assets.UniquePrefabs.Ids)
            {
                JsonObject asset = assets.UniquePrefabs.Get(id);
                foreach (JsonObject entry in Json.ObjectsWith(asset, "Zone"))
                {
                    string region = Json.Str(entry, "Zone");
                    if (!Regions.ContainsKey(region)) continue;
                    var refs = new List<string>();
                    Json.Collect(entry, "Prefab", refs);
                    foreach (string reference in refs.Distinct())
                        Uniques.Add(new PlacedPrefab
                        {
                            Reference = reference,
                            Source = "unique:" + id,
                            Region = region,
                            Label = Json.Str(entry, "Name") ?? id,
                        });
                }
            }
        }
    }

    /// <summary>Uma "região" do jogo (map.region.*): um arquivo em WorldGen/Zones, como Zone1_Tier1.</summary>
    public sealed class RegionNode
    {
        public string Id;

        /// <summary>A "zona" do jogo (map.zone.*), como Emerald_Wilds.</summary>
        public string Zone;
        public string CaveConfig;
        public string Folder;
        public readonly List<string> Biomes = new List<string>();
        public readonly List<string> Caves = new List<string>();
    }

    public sealed class BiomeNode
    {
        public string Id;

        /// <summary>"Tile" (bioma de base) ou "Custom" (recorte sobre outro: rio, montanha, floresta).</summary>
        public string Kind;
        public string MapColor;
        public List<string> Regions;

        /// <summary>Bloco -> de onde veio (cobertura ou camada), para o relatório.</summary>
        public readonly Dictionary<string, SortedSet<string>> Blocks = new Dictionary<string, SortedSet<string>>(StringComparer.Ordinal);
        public readonly List<PlacedPrefab> Prefabs = new List<PlacedPrefab>();
        public readonly SortedSet<string> Environments = new SortedSet<string>(StringComparer.Ordinal);

        public void AddBlock(string block, string source)
        {
            if (!Blocks.TryGetValue(block, out SortedSet<string> sources))
                Blocks[block] = sources = new SortedSet<string>(StringComparer.Ordinal);
            sources.Add(source);
        }
    }

    public sealed class CaveNode
    {
        public string Id;
        public string Name;
        public List<string> Regions;

        /// <summary>Tipo de caverna de CaveTypes/**/Ores: não é caverna, é o veio de minério da região.</summary>
        public bool IsOreVein;
        public readonly HashSet<string> Nodes = new HashSet<string>(StringComparer.Ordinal);
        public readonly SortedSet<string> MissingNodes = new SortedSet<string>(StringComparer.Ordinal);
        public readonly HashSet<string> Blocks = new HashSet<string>(StringComparer.Ordinal);
        public readonly List<PlacedPrefab> Prefabs = new List<PlacedPrefab>();
        public readonly SortedSet<string> Environments = new SortedSet<string>(StringComparer.Ordinal);
    }

    /// <summary>Uma referência do gerador a prefabs ("Monuments.Encounter.Zone1.Tier1.Outpost.*") e de onde veio.</summary>
    public sealed class PlacedPrefab
    {
        public string Reference;
        public string Source;
        public string Region;
        public string Label;
    }
}
