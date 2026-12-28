using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Creatures
{
    /// <summary>Chance (0 a 1) e quantidade de um item.</summary>
    public readonly record struct LootChance(double Chance, int Min, int Max);

    /// <summary>
    /// Abre as tabelas de loot (uma linha pode apontar para outra tabela) e devolve a chance final de cada item.
    /// Tabela comum rola cada linha à parte; com a flag Weights sai uma linha só, na proporção dos pesos.
    /// </summary>
    public sealed class LootTables
    {
        /// <summary>Loot a mais dos inimigos com a flag Unique. A ligação é feita pelo código do jogo, pelo nome.</summary>
        private const string UniqueTable = "FoeUniqueDrops";

        private static readonly string[] SpecialFlags = { "Elite", "Boss", "Miniboss", "Unique" };

        private readonly Dictionary<string, JsonElement> _tables;
        private readonly string[] _tableFlags;
        private readonly string[] _conditions;

        public LootTables(GameData data)
        {
            _tables = data.Lines("lootTable");
            _tableFlags = data.FlagNames("lootTable", "flags");
            _conditions = data.FlagNames("lootTable@loot", "conds");
        }

        public Dictionary<string, LootChance> Of(Bestiary.Unit unit, int level)
        {
            var result = new Dictionary<string, LootChance>();
            if (unit.Flags.Contains("NoLoot")) return result;
            int foe = FoeConditions(unit.Flags);
            foreach (string table in unit.LootTables()) Roll(table, level, foe, 1, result, new HashSet<string>());
            if (unit.Flags.Contains("Unique")) Roll(UniqueTable, level, foe, 1, result, new HashSet<string>());
            return result;
        }

        private int FoeConditions(HashSet<string> flags)
        {
            bool special = SpecialFlags.Any(flags.Contains);
            bool dungeon = flags.Contains("Dungeon");
            int mask = 0;
            if (!special && !dungeon) mask |= Bit(_conditions, "BasicFoe");
            if (special) mask |= Bit(_conditions, "SpecialFoe");
            if (dungeon) mask |= Bit(_conditions, "DungeonFoe");
            return mask;
        }

        private static int Bit(string[] names, string name)
        {
            int index = Array.IndexOf(names, name);
            return index < 0 ? 0 : 1 << index;
        }

        private void Roll(string id, int level, int foe, double chance, Dictionary<string, LootChance> result, HashSet<string> open)
        {
            if (!_tables.TryGetValue(id, out JsonElement table) || !open.Add(id)) return;
            List<JsonElement> rows = table.Items("loot").Where(row => Applies(row, level, foe)).ToList();
            bool weighted = (table.Int("flags") & Bit(_tableFlags, "Weights")) != 0;
            double total = weighted ? rows.Sum(row => row.Number("proba") ?? 0) : 1;
            if (total > 0)
            {
                foreach (JsonElement row in rows)
                {
                    double own = Math.Min(1, chance * (row.Number("proba") ?? 0) / total);
                    if (own <= 0) continue;
                    if (row.Text("lootTable") is { } nested) Roll(nested, level, foe, own, result, open);
                    else if (row.Text("item") is { } item)
                    {
                        int min = Math.Max(1, row.Int("itemMin"));
                        var drop = new LootChance(own, min, Math.Max(min, row.Int("itemMax")));
                        // O mesmo item em duas linhas: a chance de sair em pelo menos uma.
                        result[item] = result.TryGetValue(item, out LootChance other)
                            ? new LootChance(1 - (1 - other.Chance) * (1 - own), Math.Min(other.Min, drop.Min), Math.Max(other.Max, drop.Max))
                            : drop;
                    }
                }
            }
            open.Remove(id);
        }

        /// <summary>Linha com condição (dificuldade heroica, reputação) fica de fora: não vale para todo mundo.</summary>
        private static bool Applies(JsonElement row, int level, int foe)
        {
            if (level < (row.Number("minLvl") ?? 0) || level > (row.Number("maxLvl") ?? double.MaxValue)) return false;
            if (row.Get("conditions") is { ValueKind: JsonValueKind.Object } conditions &&
                conditions.EnumerateObject().Any(condition => condition.Value.ValueKind != JsonValueKind.Null)) return false;
            int required = row.Int("conds");
            return required == 0 || (required & foe) != 0;
        }
    }
}
