using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.Json.Nodes;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Hytale.Source;
using GamePlanner.Hytale.World;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>
    /// Do grafo do gerador aos documentos da API, num mapa procedural (Orbis):
    ///
    ///   local "zone"      zone.Emerald_Wilds
    ///   local "region"    region.Zone1_Tier1          (filho da zona)
    ///   local "biome"     biome.Tile_Forest_Birch     (filho da primeira região onde aparece)
    ///   local "structure" structure.Monuments.Encounter.Zone1.Tier1.Outpost
    ///                     (filho da região, ou da zona, que contém todos os lugares onde aparece)
    ///   local "cave" ou "dungeon"  cave.Grasslands_Deep_Tier1 (um por tipo de caverna, com as salas dentro)
    ///
    /// Os veios de minério são tipos de caverna também (CaveTypes/**/Ores), mas viram recurso da região.
    ///
    /// e o que se encontra em cada um como ponto de surgimento sem posição (vale para o local inteiro):
    /// recursos do bioma (blocos das coberturas e camadas, mais os de árvores, pedras e plantas), conteúdo de
    /// cada caverna, e o de cada estrutura de superfície (blocos e NPCs dos marcadores). Quando houver um
    /// visualizador por semente, ele só preenche Position de cada ocorrência.
    /// </summary>
    public sealed class WorldMapper
    {
        public const string MapId = "orbis";

        /// <summary>Raízes de prefab que são natureza (vão para os recursos do bioma), não lugar no mapa.</summary>
        private static readonly string[] NatureRoots =
        {
            "Trees.", "Plants.", "Rock_Formations.", "Cave.", "Orbis.Trees.", "Orbis.Plants.", "Orbis.Rocks.",
            "Orbis.Rock_Formations.", "Orbis.Mushrooms.", "Orbis.Mangroves.",
        };

        private readonly HytaleContext _context;
        private readonly WorldGraph _graph;
        private readonly PrefabComposer _composer;
        private readonly BlockNames _blocks;
        private readonly Dictionary<string, StructureGroup> _structures = new Dictionary<string, StructureGroup>(StringComparer.OrdinalIgnoreCase);

        public WorldMapper(HytaleContext context, WorldGraph graph, PrefabComposer composer)
        {
            _context = context;
            _graph = graph;
            _composer = composer;
            _blocks = context.Blocks;
        }

        public IReadOnlyCollection<StructureGroup> Structures => _structures.Values;

        public static bool IsNature(string reference) =>
            NatureRoots.Any(root => reference.StartsWith(root, StringComparison.OrdinalIgnoreCase));

        /// <summary>Toda referência a prefab do grafo, para o compositor ler antes de mapear.</summary>
        public static IEnumerable<string> References(WorldGraph graph) =>
            graph.Biomes.Values.SelectMany(b => b.Prefabs)
                .Concat(graph.Caves.Values.SelectMany(c => c.Prefabs))
                .Concat(graph.Uniques)
                .Select(p => p.Reference).Distinct(StringComparer.OrdinalIgnoreCase);

        public void Map()
        {
            MinedDataset dataset = _context.Dataset;
            dataset.Add(new MapDoc
            {
                ExtId = MapId,
                Name = "Orbis",
                Summary = "Mundo gerado por semente. Locais e recursos vêm do gerador do jogo (WorldGen).",
            });

            GroupStructures();
            AddZonesAndRegions();
            AddBiomes();
            AddCaves();
            AddOreVeins();
            AddStructures();
        }

        private void AddZonesAndRegions()
        {
            foreach (IGrouping<string, RegionNode> zone in _graph.Regions.Values.GroupBy(r => r.Zone).OrderBy(g => g.Key))
            {
                _context.Dataset.Add(new LocationDoc
                {
                    ExtId = ZoneId(zone.Key),
                    Name = _context.Lang.Get("map.zone." + zone.Key) ?? Names.Humanize(zone.Key),
                    LocationType = "zone",
                    Map = MapId,
                });
                foreach (RegionNode region in zone.OrderBy(r => r.Id, StringComparer.Ordinal))
                {
                    _context.Dataset.Add(new LocationDoc
                    {
                        ExtId = RegionId(region.Id),
                        Name = RegionName(region.Id),
                        Summary = region.Id,
                        LocationType = "region",
                        Parent = ZoneId(zone.Key),
                        Map = MapId,
                    });
                }
            }
        }

        private void AddBiomes()
        {
            foreach (BiomeNode biome in _graph.Biomes.Values.OrderBy(b => b.Id, StringComparer.Ordinal))
            {
                var description = new StringBuilder();
                if (biome.Regions.Count > 1)
                    description.Append("Aparece em: ").Append(string.Join(", ", biome.Regions.Select(RegionName))).Append('\n');
                if (biome.Kind == "Custom") description.Append("Recorte sobre outro bioma (rio, montanha, floresta...).\n");

                _context.Dataset.Add(new LocationDoc
                {
                    ExtId = BiomeId(biome.Id),
                    Name = Names.Humanize(biome.Id),
                    Summary = biome.Id,
                    Description = description.Length > 0 ? description.ToString().TrimEnd() : null,
                    LocationType = "biome",
                    Parent = RegionId(biome.Regions[0]),
                    Map = MapId,
                });

                // Recursos: blocos de cobertura e camada, mais tudo que árvores, pedras e plantas do bioma têm.
                var items = new SortedSet<string>(StringComparer.Ordinal);
                foreach (string block in biome.Blocks.Keys) AddItem(items, block);
                foreach (PlacedPrefab placed in biome.Prefabs.Where(p => IsNature(p.Reference)))
                    foreach (string variant in _composer.Match(placed.Reference))
                        foreach (string block in _composer.Compose(variant).Blocks.Keys) AddItem(items, block);
                AddResourcePoint("resources.biome." + biome.Id, "Recursos: " + Names.Humanize(biome.Id), BiomeId(biome.Id), items);
            }
        }

        /// <summary>
        /// Cada tipo de caverna vira um local "cave", filho da região (ou da zona, se vale para várias). Masmorras
        /// e minas são cavernas cujos nós encaixam salas (Dungeon.*, Mineshaft.*): a sala sozinha não é lugar, por
        /// isso o conteúdo é o de todas as salas, só presença (cada geração monta um número diferente delas).
        /// </summary>
        private void AddCaves()
        {
            foreach (CaveNode cave in _graph.Caves.Values.Where(c => !c.IsOreVein).OrderBy(c => c.Id, StringComparer.Ordinal))
            {
                string id = CaveId(cave.Id);
                List<string> rooms = cave.Prefabs.Where(p => !IsNature(p.Reference))
                    .Select(p => RootOf(p.Reference)).Distinct().OrderBy(r => r, StringComparer.Ordinal).ToList();
                var description = new StringBuilder();
                description.Append("Regiões: ").Append(string.Join(", ", cave.Regions.Select(RegionName))).Append('\n');
                if (rooms.Count > 0) description.Append("Salas: ").Append(string.Join(", ", rooms.Select(Names.Humanize))).Append('\n');

                _context.Dataset.Add(new LocationDoc
                {
                    ExtId = id,
                    Name = Names.Humanize(cave.Id),
                    Summary = cave.Id,
                    Description = description.ToString().TrimEnd(),
                    LocationType = cave.Prefabs.Any(p => p.Reference.StartsWith("Dungeon.", StringComparison.OrdinalIgnoreCase) ||
                                                         p.Reference.StartsWith("Mineshaft", StringComparison.OrdinalIgnoreCase))
                        ? "dungeon" : "cave",
                    Parent = CommonParent(cave.Regions),
                    Map = MapId,
                });

                var items = new SortedSet<string>(StringComparer.Ordinal);
                var npcs = new SortedSet<string>(StringComparer.Ordinal);
                var caveLoot = new Dictionary<string, double>(StringComparer.Ordinal);
                foreach (string block in cave.Blocks) AddItem(items, block);
                foreach (PlacedPrefab placed in cave.Prefabs)
                    foreach (string variant in _composer.Match(placed.Reference))
                    {
                        Composition composition = _composer.Compose(variant);
                        foreach (string block in composition.Blocks.Keys) AddItem(items, block);
                        items.UnionWith(SpawnedBlocks(composition).Keys);
                        npcs.UnionWith(NpcsOf(composition).Keys);
                        foreach (string table in LootOf(composition).Keys) caveLoot[table] = 1;
                    }
                var point = new SpawnPointDoc
                {
                    ExtId = ExtId.Sanitize("contents.cave." + cave.Id),
                    Name = "Conteúdo: " + Names.Humanize(cave.Id),
                    Map = MapId,
                    Location = id,
                };
                foreach (string item in items) point.Occupants.Add(new Occupant(_context.Item(item)));
                foreach (string npc in npcs) point.Occupants.Add(new Occupant(_context.Npc(npc)));
                // Cada geração monta salas diferentes: o loot sai como "pode ter", com a chance de um baú só.
                point.Drops.AddRange(LootDrops(caveLoot));
                if (point.Occupants.Count > 0) _context.Dataset.Add(point);
            }
        }

        /// <summary>Veios de minério (CaveTypes/**/Ores) somados por região, como recursos da região inteira.</summary>
        private void AddOreVeins()
        {
            foreach (RegionNode region in _graph.Regions.Values.OrderBy(r => r.Id, StringComparer.Ordinal))
            {
                var items = new SortedSet<string>(StringComparer.Ordinal);
                foreach (CaveNode vein in region.Caves.Select(c => _graph.Caves[c]).Where(c => c.IsOreVein))
                    foreach (string block in vein.Blocks) AddItem(items, block);
                AddResourcePoint("resources.ores." + region.Id, "Minérios: " + RegionName(region.Id), RegionId(region.Id), items);
            }
        }

        /// <summary>"Dungeon.Cursed_Crypt.Cursed.C_Large.*" -> "Cursed_Crypt"; "Mineshaft.Dry.*" -> "Mineshaft".</summary>
        private static string RootOf(string reference)
        {
            string[] parts = reference.Split('.');
            return parts[0] == "Dungeon" && parts.Length > 1 ? parts[1] : parts[0];
        }

        private void AddResourcePoint(string id, string name, string location, IEnumerable<string> items)
        {
            var point = new SpawnPointDoc
            {
                ExtId = ExtId.Sanitize(id),
                Name = name,
                Map = MapId,
                Location = location,
            };
            foreach (string item in items) point.Occupants.Add(new Occupant(_context.Item(item)));
            if (point.Occupants.Count > 0) _context.Dataset.Add(point);
        }

        private void AddItem(ISet<string> items, string block)
        {
            string item = _blocks.ItemOf(block);
            if (item != null) items.Add(item);
        }

        // ---------------------------------------------------------------- estruturas

        private void GroupStructures()
        {
            void Place(PlacedPrefab placed, string biome, IEnumerable<string> regions)
            {
                if (IsNature(placed.Reference)) return;
                string key = placed.Reference.Trim();
                if (key.EndsWith(".*")) key = key[..^2];
                if (!_structures.TryGetValue(key, out StructureGroup group))
                    _structures[key] = group = new StructureGroup { Key = key, Reference = placed.Reference };
                if (biome != null) group.Biomes.Add(biome);
                if (placed.Label != null) group.Labels.Add(placed.Label);
                group.Regions.UnionWith(regions);
                group.Sources.Add(placed.Source);
            }

            foreach (BiomeNode biome in _graph.Biomes.Values)
                foreach (PlacedPrefab placed in biome.Prefabs) Place(placed, biome.Id, biome.Regions);
            foreach (PlacedPrefab placed in _graph.Uniques) Place(placed, null, new[] { placed.Region });
        }

        private void AddStructures()
        {
            foreach (StructureGroup group in _structures.Values.OrderBy(g => g.Key, StringComparer.OrdinalIgnoreCase))
            {
                List<string> variants = _composer.Match(group.Reference).Where(v => _composer.Scanned.ContainsKey(v)).ToList();
                group.Variants = variants.Count;
                if (variants.Count == 0) continue; // vai para o relatório como referência sem prefab

                List<Composition> compositions = variants.Select(_composer.Compose).ToList();
                string id = ExtId.Sanitize("structure." + group.Key);
                _context.Dataset.Add(new LocationDoc
                {
                    ExtId = id,
                    Name = group.Labels.Count == 1 ? Names.Humanize(group.Labels.First()) : Names.PrefabGroup(group.Reference),
                    Summary = group.Reference,
                    Description = Describe(group, compositions),
                    LocationType = "structure",
                    Parent = StructureParent(group),
                    Map = MapId,
                });

                var point = new SpawnPointDoc
                {
                    ExtId = ExtId.Sanitize("contents." + group.Key),
                    Name = "Conteúdo: " + Names.PrefabGroup(group.Reference),
                    Map = MapId,
                    Location = id,
                };
                AddVariantRows(point, compositions.Select(ItemsOf).ToList(), _context.Item, true);
                AddVariantRows(point, compositions.Select(NpcsOf).ToList(), _context.Npc, false);

                // Loot dos baús: quantas vezes cada tabela aparece, na média das variantes.
                var loot = new Dictionary<string, double>(StringComparer.Ordinal);
                foreach (Composition composition in compositions)
                    Composition.AddAll(loot, LootOf(composition), 1.0 / compositions.Count);
                point.Drops.AddRange(LootDrops(loot));
                if (point.Occupants.Count > 0) _context.Dataset.Add(point);
            }
        }

        /// <summary>
        /// Uma linha por alvo: Amount/MaxAmount é a menor e a maior quantidade entre as variantes que o têm;
        /// Chance, a fração das variantes que o têm (só quando nem todas).
        /// </summary>
        private void AddVariantRows(SpawnPointDoc point, List<Dictionary<string, double>> perVariant,
                                           Func<string, Reference> reference, bool whole)
        {
            int total = perVariant.Count;
            foreach (string target in perVariant.SelectMany(v => v.Keys).Distinct().OrderBy(k => k, StringComparer.Ordinal))
            {
                List<double> values = perVariant.Where(v => v.ContainsKey(target)).Select(v => v[target]).ToList();
                double min = Round(values.Min(), whole), max = Round(values.Max(), whole);
                if (max <= 0) continue;
                double? chance = values.Count < total ? Math.Round((double)values.Count / total, 3) : null;
                point.Occupants.Add(new Occupant(reference(target), chance, min, max > min ? max : null));
            }
        }

        private static double Round(double value, bool whole) => whole ? Math.Max(1, Math.Round(value)) : Math.Round(value, 2);

        private Dictionary<string, double> ItemsOf(Composition composition)
        {
            var items = new Dictionary<string, double>(StringComparer.Ordinal);
            foreach (KeyValuePair<string, double> block in composition.Blocks)
            {
                string item = _blocks.ItemOf(block.Key);
                if (item != null) items[item] = (items.TryGetValue(item, out double n) ? n : 0) + block.Value;
            }
            Composition.AddAll(items, SpawnedBlocks(composition), 1);
            return items;
        }

        /// <summary>
        /// Blocos que os BlockSpawner (Server/Item/Block/Spawners) sorteiam no lugar do marcador: o esperado de
        /// cada um pelo peso. Quase sempre é um baú.
        /// </summary>
        private Dictionary<string, double> SpawnedBlocks(Composition composition)
        {
            var blocks = new Dictionary<string, double>(StringComparer.Ordinal);
            foreach (var (entry, count) in SpawnerEntries(composition))
                if (_blocks.ItemOf(Json.Str(entry, "Name")) is string item)
                    blocks[item] = blocks.GetValueOrDefault(item) + count;
            return blocks;
        }

        /// <summary>Tabela de drop dos baús -> quantos baús com ela (escrita no baú ou vinda do BlockSpawner).</summary>
        private Dictionary<string, double> LootOf(Composition composition)
        {
            var tables = new Dictionary<string, double>(composition.ContainerDroplists, StringComparer.Ordinal);
            foreach (var (entry, count) in SpawnerEntries(composition))
            {
                JsonObject container = Json.Obj(Json.Obj(Json.Obj(entry, "Components"), "Components"), "ItemContainerBlock");
                if (Json.Str(container, "Droplist") is string table) tables[table] = tables.GetValueOrDefault(table) + count;
            }
            return tables;
        }

        private IEnumerable<(JsonObject Entry, double Count)> SpawnerEntries(Composition composition)
        {
            foreach (KeyValuePair<string, double> spawner in composition.BlockSpawners)
            {
                JsonObject asset = _context.Assets.BlockSpawners.Get(spawner.Key);
                if (asset == null)
                {
                    _context.MissingSpawners.Add(spawner.Key);
                    continue;
                }
                List<JsonObject> entries = Json.Arr(asset, "Entries").OfType<JsonObject>().ToList();
                double total = entries.Sum(e => Json.Num(e, "Weight") ?? 1);
                if (total <= 0) continue;
                foreach (JsonObject entry in entries)
                    yield return (entry, spawner.Value * (Json.Num(entry, "Weight") ?? 1) / total);
            }
        }

        /// <summary>
        /// Loot de vários baús somado: com k baús de uma tabela, a chance de um item é a de vir em ao menos um, e o
        /// máximo multiplica pelos baús.
        /// </summary>
        private List<Drop> LootDrops(Dictionary<string, double> tables)
        {
            var rows = new List<DropRow>();
            foreach (var table in tables.Where(t => t.Value > 0))
                foreach (DropRow row in _context.Drops.Get(table.Key))
                    rows.Add(new DropRow
                    {
                        ItemId = row.ItemId,
                        Chance = 1 - Math.Pow(1 - row.Chance, table.Value),
                        Min = row.Min,
                        Max = row.Max * Math.Max(1, Math.Ceiling(table.Value)),
                    });
            List<DropRow> merged = rows.GroupBy(r => r.ItemId, StringComparer.Ordinal).Select(g => new DropRow
            {
                ItemId = g.Key,
                Chance = 1 - g.Aggregate(1.0, (miss, r) => miss * (1 - r.Chance)),
                Min = g.Min(r => r.Min),
                Max = g.Sum(r => r.Max),
            }).OrderBy(r => r.ItemId, StringComparer.Ordinal).ToList();
            return _context.ToDrops(merged);
        }

        /// <summary>Cada marcador sorteia um NPC pelo peso: o esperado de cada um é marcadores × peso / soma.</summary>
        private Dictionary<string, double> NpcsOf(Composition composition)
        {
            var npcs = new Dictionary<string, double>(StringComparer.Ordinal);
            foreach (KeyValuePair<string, double> marker in composition.SpawnMarkers)
            {
                JsonObject asset = _context.Assets.SpawnMarkers.Get(marker.Key);
                if (asset == null)
                {
                    _context.MissingMarkers.Add(marker.Key);
                    continue;
                }
                var choices = Json.Arr(asset, "NPCs").Select(n => (Name: Json.Str(n, "Name"), Weight: Json.Num(n, "Weight") ?? 1))
                    .Where(c => c.Name != null && c.Weight > 0).ToList();
                double sum = choices.Sum(c => c.Weight);
                foreach (var choice in choices)
                {
                    string npc = _context.CanonicalNpc(choice.Name);
                    npcs[npc] = (npcs.TryGetValue(npc, out double n) ? n : 0) + marker.Value * choice.Weight / sum;
                }
            }
            return npcs;
        }

        private string Describe(StructureGroup group, List<Composition> compositions)
        {
            var text = new StringBuilder();
            text.Append("Variantes: ").Append(compositions.Count).Append('\n');
            Composition first = compositions[0];
            if (first.SizeX > 0)
                text.Append(CultureInfo.InvariantCulture, $"Tamanho: {first.SizeX} × {first.SizeY} × {first.SizeZ} blocos\n");
            if (group.Biomes.Count > 0)
                text.Append("Biomas: ").Append(string.Join(", ", group.Biomes.OrderBy(b => b).Select(Names.Humanize))).Append('\n');
            if (group.Biomes.Count == 0)
                text.Append("Regiões: ").Append(string.Join(", ", group.Regions.OrderBy(r => r).Select(RegionName))).Append('\n');
            double containers = compositions.Average(c => c.Containers.Values.Sum());
            if (containers > 0) text.Append(CultureInfo.InvariantCulture, $"Baús e caixas: {containers:0.#} em média\n");
            return text.ToString().TrimEnd();
        }

        /// <summary>A região se todos os lugares estão nela; senão a zona comum; senão nenhum (vale o mapa).</summary>
        private string StructureParent(StructureGroup group) => CommonParent(group.Regions);

        private string CommonParent(ICollection<string> regions)
        {
            if (regions.Count == 1) return RegionId(regions.First());
            List<string> zones = regions.Select(r => _graph.Regions[r].Zone).Distinct().ToList();
            return zones.Count == 1 ? ZoneId(zones[0]) : null;
        }

        private string RegionName(string regionId) => _context.Lang.Get("map.region." + regionId) ?? Names.Humanize(regionId);

        public static string ZoneId(string zone) => ExtId.Sanitize("zone." + zone);
        public static string RegionId(string region) => ExtId.Sanitize("region." + region);
        public static string BiomeId(string biome) => ExtId.Sanitize("biome." + biome);
        public static string CaveId(string cave) => ExtId.Sanitize("cave." + cave);
    }

    /// <summary>Uma referência do gerador a prefabs que é lugar no mapa, com todos os lugares onde é posta.</summary>
    public sealed class StructureGroup
    {
        public string Key;
        public string Reference;
        public int Variants;
        public readonly SortedSet<string> Biomes = new SortedSet<string>(StringComparer.Ordinal);
        public readonly SortedSet<string> Regions = new SortedSet<string>(StringComparer.Ordinal);
        public readonly SortedSet<string> Labels = new SortedSet<string>(StringComparer.Ordinal);
        public readonly SortedSet<string> Sources = new SortedSet<string>(StringComparer.Ordinal);
    }
}
