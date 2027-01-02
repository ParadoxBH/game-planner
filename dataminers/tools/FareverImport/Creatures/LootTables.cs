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
    /// O que só cai em certa situação (modo heroico) sai separado, com a condição na chave.
    /// Tabela comum rola cada linha à parte; com a flag Weights sai uma linha só, na proporção dos pesos.
    /// </summary>
    public sealed class LootTables
    {
        /// <summary>Loot a mais dos inimigos com a flag Unique. A ligação é feita pelo código do jogo, pelo nome.</summary>
        private const string UniqueTable = "FoeUniqueDrops";

        private static readonly string[] SpecialFlags = { "Elite", "Boss", "Miniboss", "Unique" };

        /// <summary>Dificuldade a partir da qual a masmorra é heroica.</summary>
        private const int Heroic = 2;
        private const string HeroicOnly = "Modo heroico";

        private const string NormalOnly = "Modo normal";

        /// <summary>Raridade das peças que as facções soltam, fixa no código do jogo.</summary>
        private const string FactionRarity = "Rare";

        private readonly Dictionary<string, List<(string Item, bool Weapon)>> _factionGear;
        private readonly double _weaponWeight;
        private readonly double _gearWeight;
        private readonly double _activityRate;
        private readonly Dictionary<string, JsonElement> _tables;
        private readonly string[] _tableFlags;
        private readonly string[] _conditions;
        private readonly Dictionary<string, JsonElement> _factions;

        public LootTables(GameData data)
        {
            _tables = data.Lines("lootTable");
            _tableFlags = data.FlagNames("lootTable", "flags");
            _conditions = data.FlagNames("lootTable@loot", "conds");
            _factions = data.Lines("faction");
            Dictionary<string, JsonElement> types = data.Lines("itemType");
            bool Weapon(string type)
            {
                for (; type != null && types.TryGetValue(type, out JsonElement line); type = line.Text("inherit"))
                    if (type == "Weapon") return true;
                return false;
            }
            _factionGear = data.Lines("item").Where(item => item.Value.Text("rarity") == FactionRarity && item.Value.Text("faction") != null)
                .GroupBy(item => item.Value.Text("faction"))
                .ToDictionary(faction => faction.Key, faction => faction.Select(item => (item.Key, Weapon(item.Value.Text("type")))).ToList());
            Dictionary<string, JsonElement> constants = data.Lines("constant");
            double Constant(string id, string part) => constants[id].Get("v")?.Items("group").Where(row => row.Text("id") == part)
                .Select(row => row.Get("v")?.Number("float")).FirstOrDefault() ?? 0;
            _weaponWeight = Constant("Loot_FactionDropWeight", "Weapons");
            _gearWeight = Constant("Loot_FactionDropWeight", "Gear");
            _activityRate = Constant("Loot_FactionDropRate", "Activity");
        }

        /// <summary>O que uma tabela dá fora de uma luta: baú, atividade ou recurso.</summary>
        public Dictionary<(string Item, string Condition), LootChance> Of(string table, int level)
        {
            var result = new Dictionary<(string Item, string Condition), LootChance>();
            if (table != null) Roll(table, level, 0, 1, null, result, new HashSet<string>());
            return result;
        }

        /// <summary>
        /// Peça Rare da facção de uma atividade concluída: uma só, entre todas as da facção. forced: a atividade sempre dá.
        /// </summary>
        public void AddActivityGear(string faction, bool forced, Dictionary<(string Item, string Condition), LootChance> result) =>
            AddFactionGear(faction, forced ? 1 : _activityRate, true, null, result);

        private void AddFactionGear(string faction, double rate, bool weapons, string condition, Dictionary<(string Item, string Condition), LootChance> result)
        {
            if (faction == null || !_factionGear.TryGetValue(faction, out List<(string Item, bool Weapon)> gear)) return;
            gear = gear.Where(item => weapons || !item.Weapon).ToList();
            int armed = gear.Count(item => item.Weapon);
            double Weight(bool weapon) => weapon ? _weaponWeight / armed : _gearWeight / (gear.Count - armed);
            double total = gear.Sum(item => Weight(item.Weapon));
            foreach ((string item, bool weapon) in gear)
                result.TryAdd((item, condition), new LootChance(rate * Weight(weapon) / total, 1, 1));
        }

        public Dictionary<(string Item, string Condition), LootChance> Of(Bestiary.Unit unit, int level)
        {
            var result = new Dictionary<(string Item, string Condition), LootChance>();
            if (unit.Flags.Contains("NoLoot")) return result;
            int foe = FoeConditions(unit.Flags);
            foreach (string table in unit.LootTables()) Roll(table, level, foe, 1, null, result, new HashSet<string>());
            if (unit.HeroicLootTable is { } heroic) Roll(heroic, level, foe, 1, HeroicOnly, result, new HashSet<string>());
            // O chefe de masmorra dá uma peça da facção dele, que não é arma. Os de fenda (Demon) seguem outra regra.
            if (unit.IsDungeonBoss) AddFactionGear(unit.Line.Text("faction"), 1, false, NormalOnly, result);
            if (unit.Flags.Contains("Unique")) Roll(UniqueTable, level, foe, 1, null, result, new HashSet<string>());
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

        private void Roll(string id, int level, int foe, double chance, string condition,
            Dictionary<(string Item, string Condition), LootChance> result, HashSet<string> open)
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
                    string when = Condition(row) ?? condition;
                    if (row.Text("lootTable") is { } nested) Roll(nested, level, foe, own, when, result, open);
                    else if (row.Text("item") is { } item)
                    {
                        int min = Math.Max(1, row.Int("itemMin"));
                        var drop = new LootChance(own, min, Math.Max(min, row.Int("itemMax")));
                        // O mesmo item em duas linhas: a chance de sair em pelo menos uma.
                        result[(item, when)] = result.TryGetValue((item, when), out LootChance other)
                            ? new LootChance(1 - (1 - other.Chance) * (1 - own), Math.Min(other.Min, drop.Min), Math.Max(other.Max, drop.Max))
                            : drop;
                    }
                }
            }
            open.Remove(id);
        }

        /// <summary>Exigência da linha em texto; nulo quando ela vale sempre.</summary>
        private string Condition(JsonElement row)
        {
            JsonElement? conditions = row.Get("conditions");
            if (conditions?.Get("reputation") is { } reputation)
            {
                string faction = reputation.Text("faction");
                string name = _factions.TryGetValue(faction ?? "", out JsonElement line) ? line.Get("texts")?.Text("name") : null;
                return "Reputação " + reputation.Int("level") + ": " + (name ?? faction);
            }
            IEnumerable<JsonElement> min = conditions?.Get("difficulty")?.Items("min") ?? Enumerable.Empty<JsonElement>();
            return min.Any(value => value.ValueKind == JsonValueKind.Number && value.GetDouble() >= Heroic) ? HeroicOnly : null;
        }

        private static bool Applies(JsonElement row, int level, int foe)
        {
            if (level < (row.Number("minLvl") ?? 0) || level > (row.Number("maxLvl") ?? double.MaxValue)) return false;
            int required = row.Int("conds");
            return required == 0 || (required & foe) != 0;
        }
    }
}
