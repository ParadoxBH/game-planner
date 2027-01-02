using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Creatures
{
    /// <summary>
    /// Criaturas do jogo (planilha unit) com a herança resolvida e os status calculados para um nível.
    ///
    /// As curvas estão no data.cdb, mas quem as aplica é o código do jogo. A fórmula do nível é a que o próprio banco
    /// documenta (constant.LevelScalingFormula_EarlyMaxLevel); a ordem dos multiplicadores e a interpolação entre os
    /// níveis da tabela são dedução nossa. Por isso o site chama vida, ataque e XP de estimados.
    /// </summary>
    public sealed class Bestiary
    {
        private const int FormulaMaxLevel = 50;
        private const double HealthPerVitality = 3;

        private readonly Dictionary<string, JsonElement> _units;
        private readonly Dictionary<string, JsonElement> _types;
        private readonly string[] _flags;

        public Bestiary(GameData data)
        {
            _units = data.Lines("unit");
            _types = data.Lines("unitType");
            _flags = data.FlagNames("unit", "flags");
        }

        public IEnumerable<Unit> Named() =>
            _units.Where(line => !string.IsNullOrWhiteSpace(Name(line.Value))).Select(line => new Unit(this, line.Key, line.Value));

        private static string Name(JsonElement line) => line.Get("texts")?.Text("name")?.Trim();

        /// <summary>Da base para a criatura, cada ancestral uma vez só (duas bases podem ter a mesma origem).</summary>
        private void Ancestry(string id, List<JsonElement> chain, HashSet<string> seen)
        {
            if (!_units.TryGetValue(id, out JsonElement line) || !seen.Add(id)) return;
            foreach (JsonElement parent in line.Items("inherit"))
                if (!parent.Bool("textOnly")) Ancestry(parent.Text("ref"), chain, seen);
            chain.Add(line);
        }

        public sealed class Unit
        {
            private readonly Bestiary _owner;
            public readonly JsonElement Line;
            private readonly List<JsonElement> _chain = new List<JsonElement>();

            public readonly string Id;
            public readonly string Name;
            public readonly HashSet<string> Flags = new HashSet<string>();

            internal Unit(Bestiary owner, string id, JsonElement line)
            {
                _owner = owner;
                Line = line;
                Id = id;
                Name = Bestiary.Name(line);
                int bits = line.Int("flags");
                for (int i = 0; i < owner._flags.Length; i++)
                    if ((bits >> i & 1) != 0) Flags.Add(owner._flags[i]);
                owner.Ancestry(id, _chain, new HashSet<string>());
            }

            /// <summary>0 nos bichinhos, que não têm nível nem status.</summary>
            public int Level => Line.Int("lvl");
            public int MaxLevel => Math.Max(Level, Line.Int("maxLvl"));

            public bool IsDungeonBoss => Line.Get("props")?.Text("bossLootTable") != null && Line.Text("faction") is { } faction && faction != "Demon";

            public string HeroicLootTable => Line.Get("props")?.Text("heroicLootTable");

            public IEnumerable<string> Skills() =>
                Line.Items("skills").Select(skill => skill.Text("skill")).Where(skill => skill != null).Distinct();

            /// <summary>
            /// Tabelas de loot fora do modo heroico: a da família e as próprias. Que elas se somam é dedução; o
            /// MetaForge lista assim.
            /// </summary>
            public IEnumerable<string> LootTables()
            {
                JsonElement? props = Line.Get("props");
                return new[] { FamilyTable(), props?.Text("lootTable"), props?.Text("bossLootTable") }.Where(table => table != null).Distinct();
            }

            private string FamilyTable()
            {
                for (string type = Line.Text("type"); type != null && _owner._types.TryGetValue(type, out JsonElement line); type = line.Text("parent"))
                    if (line.Text("lootTable") is { } table) return table;
                return null;
            }

            public int? Health(int level) => Scaled("Vitality", level, HealthPerVitality);
            public int? Power(int level) => Scaled("FoePower", level, 1);

            private int? Scaled(string attribute, int level, double factor)
            {
                double? value = null;
                double multiplier = 1;
                foreach (JsonElement stat in Stats(attribute))
                {
                    double[] scaling = stat.Items("levelScaling").Select(step => step.Number("val") ?? 0).ToArray();
                    if (scaling.Length > 1 && scaling[0] > 0)
                        value = scaling[0] * Math.Pow(scaling[1] / scaling[0], (level - 1.0) / (FormulaMaxLevel - 1));
                    if (stat.Number("value") is { } flat) value = flat;
                    multiplier *= (stat.Number("multiplier") ?? 1) * LevelMultiplier(stat, level);
                }
                return value > 0 ? (int)Math.Round(value.Value * multiplier * factor) : null;
            }

            private static double LevelMultiplier(JsonElement stat, int level)
            {
                (double Level, double Value)? before = null;
                foreach (JsonElement step in stat.Items("levelMultiplier"))
                {
                    (double Level, double Value) current = (step.Number("level") ?? 0, step.Number("multiplier") ?? 1);
                    if (level == current.Level) return current.Value;
                    if (level < current.Level)
                        return before is { } low
                            ? low.Value + (current.Value - low.Value) * (level - low.Level) / (current.Level - low.Level)
                            : 1;
                    before = current;
                }
                return before?.Value ?? 1;
            }

            /// <summary>
            /// Porcentagem do dano reduzida contra quem é do mesmo nível. O multiplicador vale para a armadura, não para
            /// a porcentagem: redução = armadura / (armadura + k).
            /// </summary>
            public double? Reduction(string attribute, string field)
            {
                double? reduction = null;
                double multiplier = 1;
                foreach (JsonElement stat in Stats(attribute))
                {
                    if (stat.Get("specScaling")?.Number(field) is { } value) reduction = value;
                    multiplier *= stat.Number("multiplier") ?? 1;
                }
                if (reduction is not { } share || share <= 0 || share >= 1) return null;
                double armor = share / (1 - share) * multiplier;
                return Math.Round(armor / (armor + 1) * 100, 1);
            }

            private IEnumerable<JsonElement> Stats(string attribute) =>
                _chain.SelectMany(line => line.Items("stats"))
                    .Where(stat => stat.Text("attribute") == attribute && !stat.Bool("heroic"));
        }
    }
}
