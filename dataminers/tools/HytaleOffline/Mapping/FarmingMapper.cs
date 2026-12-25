using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Hytale.Source;
using GamePlanner.Hytale.World;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>
    /// Blocos que crescem (BlockType.Farming): plantação, muda de árvore, cogumelo, cacto e a armadilha de pesca,
    /// que no jogo é uma "plantação" cujo produto é o peixe. Stages tem conjuntos de estágios: o StartingStageSet
    /// é o plantio, o StageSetAfterHarvest é o que recomeça depois de colher, e os outros são trocados por um item
    /// (a isca leva a armadilha a "Baited"). Cada estágio dura Duration segundos de jogo; o último é o pronto.
    ///
    /// Vira receita com o tempo em segundos reais e atributos na semente e no bloco.
    /// </summary>
    public sealed class FarmingMapper
    {
        public const string Farming = "farming";
        private const string Group = "Cultivo";

        private readonly HytaleContext _context;

        public FarmingMapper(HytaleContext context) { _context = context; }

        public int Plants { get; private set; }
        public readonly SortedSet<string> WithoutProduct = new SortedSet<string>(StringComparer.Ordinal);

        public void DefineCatalog()
        {
            int order = 0;
            void Define(string key, string label, string unit = null) =>
                _context.Dataset.Define(new AttributeDefinitionDoc(key, label, Group, order++, unit));
            Define("growth_days", "Crescimento", "dias de jogo");
            Define("growth_minutes", "Crescimento (tempo real)", "min");
            Define("growth_stages", "Estágios até ficar pronta");
            Define("regrowth_days", "Cresce de novo em", "dias de jogo");
            Define("growth_boosts", "O que acelera");
        }

        /// <summary>Prefabs das árvores adultas, para o compositor ler junto com os do mundo.</summary>
        public IEnumerable<string> PrefabReferences() => Growing()
            .SelectMany(g => Stages(g.Farming, StartSet(g.Farming)).TakeLast(1)).SelectMany(PrefabIds).Distinct().ToList();

        public void AddGrowth(PrefabComposer composer)
        {
            var bench = new EntityDoc
            {
                ExtId = Farming, Name = "Plantio",
                Summary = "Plantar e esperar crescer. O tempo da receita é o de crescimento, sem aceleradores.",
            };
            bench.Categories.Add("benches");
            _context.Dataset.Add(bench);

            Dictionary<string, List<string>> seeds = Seeds();
            foreach (var (block, farming) in Growing())
            {
                string start = StartSet(farming), after = Json.Str(farming, "StageSetAfterHarvest");
                List<JsonObject> stages = Stages(farming, start);
                if (stages.Count < 2) continue;
                Plants++;
                string boosts = Boosts(farming);
                Cycle first = Read(block, stages, composer);

                var others = Json.Obj(farming, "Stages").Select(s => s.Key).Where(s => s != start && s != after)
                    .Select(s => (Set: s, Items: Changers(block, s).ToList())).Where(s => s.Items.Count > 0).ToList();
                if (others.Count > 0)
                {
                    // Conjunto trocado por isca: é armadilha, não planta.
                    string trap = Name(block);
                    Add("fishing." + block, "Pesca: " + trap, first, boosts, block, null, trap: true);
                    foreach (var (set, items) in others)
                    {
                        Cycle baited = Read(block, Stages(farming, set), composer);
                        foreach (string bait in items)
                            Add("fishing." + block + "." + bait, "Pesca com isca: " + trap, baited, boosts, block, bait, trap: true);
                    }
                    continue;
                }

                List<string> planted = seeds.TryGetValue(block, out List<string> found) ? found : new List<string> { block };
                List<string> owners = planted.Append(block).Distinct().ToList();
                foreach (string item in owners)
                {
                    _context.ItemAttribute(item, "growth_days", Days(first));
                    _context.ItemAttribute(item, "growth_minutes", _context.Time.RealMinutes((first.Min + first.Max) / 2));
                    _context.ItemAttribute(item, "growth_stages", (double)first.Steps);
                    if (boosts != null) _context.ItemAttribute(item, "growth_boosts", boosts);
                }
                foreach (string seed in planted) Add("grow." + seed, "Plantar: " + Name(seed), first, boosts, seed, null);

                // Depois de colher, só volta a crescer quem tem StageSetAfterHarvest; nos outros a planta some.
                if (after == null || Stages(farming, after) is not { Count: > 1 } again) continue;
                Cycle next = Read(block, again, composer);
                foreach (string item in owners) _context.ItemAttribute(item, "regrowth_days", Days(next));
                Add("regrow." + block, "Nova colheita: " + Name(block), next, boosts, block, null, keep: true);
            }
        }

        private string Name(string item) => _context.Assets.ItemName(item) ?? Names.Humanize(item);

        private void Add(string id, string name, Cycle cycle, string boosts, string input, string extra, bool keep = false, bool trap = false)
        {
            if (cycle.Outputs.Count == 0)
            {
                WithoutProduct.Add(input);
                return;
            }
            var doc = new RecipeDoc
            {
                ExtId = ExtId.Sanitize(id),
                Name = name,
                Description = $"Leva {_context.Time.Describe(cycle.Min, cycle.Max)} em {cycle.Steps} estágio(s), sem aceleradores." +
                              (boosts == null ? "" : " Acelera com: " + boosts + ".") + (cycle.Note == null ? "" : " " + cycle.Note),
                CraftTimeSeconds = _context.Time.Craft((cycle.Min + cycle.Max) / 2),
            };
            if (trap) doc.ToolStations.Add(_context.Item(input).ExtId);
            else
            {
                doc.Stations.Add(Farming);
                doc.Inputs.Add(new Requirement(_context.Item(input), 1, notConsumed: keep || cycle.Keeps));
            }
            if (extra != null) doc.Inputs.Add(new Requirement(_context.Item(extra), 1));
            doc.Outputs.AddRange(cycle.Outputs);
            _context.AddOnce(doc);
        }

        private sealed class Cycle
        {
            public double Min, Max;
            public int Steps;
            public bool Keeps;
            public string Note;
            public List<RecipeOutput> Outputs = new List<RecipeOutput>();
        }

        private Cycle Read(string block, List<JsonObject> stages, PrefabComposer composer)
        {
            // Espalhar começa no primeiro Spread; nos outros, o último estágio é a planta pronta.
            int last = stages.FindIndex(s => Json.Str(s, "Type") == "Spread");
            if (last < 0) last = stages.Count - 1;
            var cycle = new Cycle { Steps = last };
            foreach (JsonObject stage in stages.Take(last))
            {
                JsonObject duration = Json.Obj(stage, "Duration");
                double min = Json.Num(duration, "Min") ?? 0;
                cycle.Min += min;
                cycle.Max += Math.Max(min, Json.Num(duration, "Max") ?? min);
            }

            JsonObject final = stages[last];
            switch (Json.Str(final, "Type"))
            {
                case "BlockState":
                    cycle.Outputs = _context.ToOutputs(Yield(StateGathering(block, Json.Str(final, "State"))));
                    break;
                case "BlockType":
                    if (_context.Blocks.ItemOf(Json.Str(final, "Block")) is string item)
                        cycle.Outputs.Add(new RecipeOutput(_context.Item(item), 1));
                    break;
                case "Spread":
                {
                    List<JsonObject> grown = Json.ObjectsWith(final, "BlockType").ToList();
                    double total = grown.Sum(g => Json.Num(g, "Weight") ?? 1);
                    if (total > 0)
                        cycle.Outputs = grown.GroupBy(g => _context.Blocks.ItemOf(Json.Str(g, "BlockType"))).Where(g => g.Key != null)
                            .Select(g => Output(g.Key, 1, g.Sum(x => Json.Num(x, "Weight") ?? 1) / total)).ToList();
                    cycle.Keeps = stages.Take(last).All(s => Json.Str(s, "Block") != "Empty");
                    cycle.Note = "Espalha-se para os blocos vizinhos.";
                    break;
                }
                case "Prefab":
                    cycle.Outputs = Tree(final, composer);
                    cycle.Note = "O produto é a madeira da árvore adulta, na média das variações.";
                    break;
            }
            return cycle;
        }

        private List<RecipeOutput> Tree(JsonObject stage, PrefabComposer composer)
        {
            List<string> variants = PrefabIds(stage).SelectMany(composer.Match).Where(composer.Scanned.ContainsKey).Distinct().ToList();
            var blocks = new Dictionary<string, double>(StringComparer.Ordinal);
            foreach (string variant in variants)
                foreach (var block in composer.Compose(variant).Blocks)
                    if (_context.Blocks.ItemOf(block.Key) is string item)
                        blocks[item] = blocks.GetValueOrDefault(item) + block.Value / variants.Count;
            var wood = blocks.Where(b => b.Key.StartsWith("Wood_", StringComparison.Ordinal)).ToList();
            return (wood.Count > 0 ? wood : blocks.ToList()).Where(b => b.Value >= 0.5).OrderByDescending(b => b.Value)
                .Select(b => Output(b.Key, Math.Max(1, Math.Round(b.Value)), 1)).ToList();
        }

        private RecipeOutput Output(string item, double amount, double chance) =>
            new RecipeOutput(_context.Item(item), amount) { Chance = chance < 0.9995 ? Math.Round(chance, 4) : null };

        /// <summary>Colher (Harvest) rende o produto; sem colheita, vale o que larga ao quebrar.</summary>
        private List<DropRow> Yield(JsonObject gathering)
        {
            foreach (string mode in new[] { "Harvest", "Soft", "Breaking" })
            {
                JsonObject rule = Json.Obj(gathering, mode);
                if (rule == null) continue;
                List<DropRow> rows = rule["DropList"] != null ? _context.Drops.Of(rule["DropList"])
                    : Json.Str(rule, "ItemId") is string id ? new List<DropRow> { new DropRow { ItemId = id, Chance = 1, Min = 1, Max = 1 } }
                    : new List<DropRow>();
                if (rows.Count > 0) return rows;
            }
            return new List<DropRow>();
        }

        private JsonObject StateGathering(string block, string state)
        {
            JsonObject type = Json.Obj(_context.Assets.Items.Get(block), "BlockType");
            JsonObject definition = Json.Obj(Json.Obj(Json.Obj(type, "State"), "Definitions"), state ?? "default");
            return Json.Obj(definition, "Gathering") ?? Json.Obj(type, "Gathering");
        }

        private IEnumerable<(string Block, JsonObject Farming)> Growing()
        {
            foreach (string id in _context.Assets.Items.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                if (id.StartsWith('*') || id.StartsWith("Template_", StringComparison.Ordinal) || id.Contains("_Test_")) continue;
                JsonObject farming = Json.Obj(Json.Obj(_context.Assets.Items.Get(id), "BlockType"), "Farming");
                if (Json.Obj(farming, "Stages") != null) yield return (id, farming);
            }
        }

        private static string StartSet(JsonObject farming) => Json.Str(farming, "StartingStageSet") ?? "Default";

        private static List<JsonObject> Stages(JsonObject farming, string set) =>
            Json.Arr(Json.Obj(farming, "Stages"), set).OfType<JsonObject>().ToList();

        private static IEnumerable<string> PrefabIds(JsonObject stage) => Json.Arr(stage, "Prefabs").Select(p => Json.Str(p, "Path"))
            .Where(p => p != null).Select(p => p.Replace(PrefabScanner.Suffix, "").Replace('/', '.'));

        /// <summary>Bloco -> sementes que o plantam (BlockTypeToPlace na interação do item).</summary>
        private Dictionary<string, List<string>> Seeds()
        {
            var seeds = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (string itemId in _context.Assets.Items.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                if (itemId.StartsWith('*') || itemId.StartsWith("Template_", StringComparison.Ordinal)) continue;
                foreach (JsonObject place in Json.ObjectsWith(_context.Assets.Items.Get(itemId), "BlockTypeToPlace"))
                {
                    string block = Json.Str(place, "BlockTypeToPlace");
                    if (!seeds.TryGetValue(block, out List<string> list)) seeds[block] = list = new List<string>();
                    if (!list.Contains(itemId)) list.Add(itemId);
                }
            }
            return seeds;
        }

        /// <summary>Itens que trocam o bloco para um conjunto de estágios (ChangeFarmingStage): a isca.</summary>
        private IEnumerable<string> Changers(string block, string set)
        {
            foreach (string itemId in _context.Assets.Items.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                if (itemId.StartsWith('*')) continue;
                JsonObject vars = Json.Obj(_context.Assets.Items.Get(itemId), "InteractionVars");
                if (Json.ObjectsWith(vars, "StageSet").Any(s => Json.Str(s, "StageSet") == set) &&
                    Json.ObjectsWith(vars, "Id").Any(b => Json.Str(b, "Id") == block))
                    yield return itemId;
            }
        }

        private static double Days(Cycle cycle) => Math.Round((cycle.Min + cycle.Max) / 2 / GameTime.DaySeconds, 2);

        /// <summary>"adubo (×2), água ou chuva (×2,5), luz (×2)", de Server/Farming/Modifiers.</summary>
        private string Boosts(JsonObject farming)
        {
            var parts = new List<string>();
            foreach (string id in Json.Strings(farming, "ActiveGrowthModifiers"))
            {
                string name = id switch
                {
                    "Fertilizer" => "adubo", "Water" => "água ou chuva", "LightLevel" => "luz", "Darkness" => "escuridão", _ => Names.Humanize(id),
                };
                parts.Add(Json.Num(_context.Assets.GrowthModifiers.Get(id), "Modifier") is double f ? $"{name} (×{GameTime.Text(f)})" : name);
            }
            return parts.Count > 0 ? string.Join(", ", parts) : null;
        }
    }
}
