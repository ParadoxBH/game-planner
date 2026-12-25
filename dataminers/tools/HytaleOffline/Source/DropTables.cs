using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;

namespace GamePlanner.Hytale.Source
{
    /// <summary>Um item que uma tabela pode largar: chance de vir ao menos um e a quantidade quando vem.</summary>
    public sealed class DropRow
    {
        public string ItemId;
        public double Chance;
        public double Min;
        public double Max;
    }

    /// <summary>
    /// Tabelas de drop (Server/Drops/**, citadas pelo nome do arquivo, ou embutidas num asset) achatadas numa
    /// lista por item. O jogo monta a tabela como árvore de "Container":
    ///   Single    um item, QuantityMin..QuantityMax (padrão 1; mínimo 0 vira chance)
    ///   Multiple  todos os filhos; o Weight de cada filho é a chance em % (padrão 100)
    ///   Choice    sorteia um filho pelo Weight, RollsMin..RollsMax vezes (padrão 1); Empty é "nada"
    ///   Droplist  outra tabela, pelo DroplistId
    /// Um id que não é tabela mas é item vale como "um desse item".
    /// A chance de um item é a de vir ao menos uma vez; o máximo soma as rolagens que podem trazê-lo.
    /// </summary>
    public sealed class DropTables
    {
        private const int MaxDepth = 12;

        private readonly AssetCatalog _drops;
        private readonly AssetCatalog _items;
        private readonly Dictionary<string, List<DropRow>> _cache = new Dictionary<string, List<DropRow>>(StringComparer.Ordinal);

        /// <summary>Ids citados que não existem em Server/Drops.</summary>
        public readonly SortedSet<string> Missing = new SortedSet<string>(StringComparer.Ordinal);

        public DropTables(AssetCatalog drops, AssetCatalog items)
        {
            _drops = drops;
            _items = items;
        }

        /// <summary>Tabela pelo id (nome do arquivo). Vazia se não existe.</summary>
        public List<DropRow> Get(string id)
        {
            if (string.IsNullOrEmpty(id)) return new List<DropRow>();
            if (_cache.TryGetValue(id, out List<DropRow> rows)) return rows;
            _cache[id] = new List<DropRow>(); // corta ciclo
            JsonObject table = _drops.Get(id);
            if (table == null)
            {
                // Sem tabela com esse nome, o jogo aceita o id de um item: larga um dele (galho, tronco).
                if (_items.Contains(id))
                    return _cache[id] = new List<DropRow> { new DropRow { ItemId = id, Chance = 1, Min = 1, Max = 1 } };
                Missing.Add(id);
                return _cache[id];
            }
            return _cache[id] = Of(table);
        }

        /// <summary>
        /// Campo de drop como os assets escrevem: o id de uma tabela (texto) ou a tabela embutida ({"Container": ...}).
        /// </summary>
        public List<DropRow> Of(JsonNode field) => field switch
        {
            JsonValue v when v.TryGetValue(out string id) => Get(id),
            JsonObject o when o["Container"] is JsonObject container => Merge(Walk(container, 0)),
            JsonObject o when Json.Str(o, "Type") != null => Merge(Walk(o, 0)),
            _ => new List<DropRow>(),
        };

        private List<DropRow> Walk(JsonObject container, int depth)
        {
            if (depth > MaxDepth) return new List<DropRow>();
            switch (Json.Str(container, "Type"))
            {
                case "Single":
                {
                    JsonObject item = Json.Obj(container, "Item");
                    string id = Json.Str(item, "ItemId");
                    if (id == null) return new List<DropRow>();
                    double min = Json.Num(item, "QuantityMin") ?? Json.Num(item, "Quantity") ?? 1;
                    double max = Math.Max(min, Json.Num(item, "QuantityMax") ?? min);
                    if (max < 1) return new List<DropRow>();
                    // QuantityMin 0 é "pode não vir": sorteio inteiro de 0 a max, então vem ao menos um com chance
                    // max / (max + 1), e quando vem é de 1 a max.
                    double chance = 1;
                    if (min < 1)
                    {
                        chance = Math.Floor(max) / (Math.Floor(max) + 1);
                        min = 1;
                    }
                    return new List<DropRow> { new DropRow { ItemId = id, Chance = chance, Min = min, Max = max } };
                }
                case "Multiple":
                {
                    var rows = new List<DropRow>();
                    foreach (JsonObject child in Json.Arr(container, "Containers").OfType<JsonObject>())
                    {
                        double p = Math.Clamp((Json.Num(child, "Weight") ?? 100) / 100.0, 0, 1);
                        foreach (DropRow row in Walk(child, depth + 1))
                        {
                            row.Chance *= p;
                            rows.Add(row);
                        }
                    }
                    return Merge(rows);
                }
                case "Choice":
                {
                    List<JsonObject> children = Json.Arr(container, "Containers").OfType<JsonObject>().ToList();
                    double total = children.Sum(c => Json.Num(c, "Weight") ?? 1);
                    if (total <= 0) return new List<DropRow>();
                    double rollsMin = Json.Num(container, "RollsMin") ?? 1;
                    double rollsMax = Math.Max(rollsMin, Json.Num(container, "RollsMax") ?? rollsMin);
                    double rolls = (rollsMin + rollsMax) / 2;
                    var rows = new List<DropRow>();
                    foreach (JsonObject child in children)
                    {
                        double share = (Json.Num(child, "Weight") ?? 1) / total;
                        foreach (DropRow row in Walk(child, depth + 1))
                        {
                            double once = share * row.Chance;
                            row.Chance = 1 - Math.Pow(1 - once, rolls);
                            row.Max *= rollsMax;
                            rows.Add(row);
                        }
                    }
                    return Merge(rows);
                }
                case "Droplist":
                    return Get(Json.Str(container, "DroplistId")).Select(Copy).ToList();
                default:
                    return new List<DropRow>();
            }
        }

        private static DropRow Copy(DropRow row) => new DropRow { ItemId = row.ItemId, Chance = row.Chance, Min = row.Min, Max = row.Max };

        /// <summary>Junta linhas do mesmo item: chance de vir por qualquer caminho, máximo somado.</summary>
        private static List<DropRow> Merge(List<DropRow> rows) =>
            rows.GroupBy(r => r.ItemId, StringComparer.Ordinal).Select(g => new DropRow
            {
                ItemId = g.Key,
                Chance = 1 - g.Aggregate(1.0, (miss, r) => miss * (1 - r.Chance)),
                Min = g.Min(r => r.Min),
                Max = g.Sum(r => r.Max),
            }).Where(r => r.Chance > 0).ToList();
    }
}
