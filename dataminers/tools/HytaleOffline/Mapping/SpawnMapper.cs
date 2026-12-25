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
    /// Spawns de NPC no mundo aberto (Server/NPC/Spawn/World): cada regra vale para uma lista de ambientes
    /// (Env_Zone1_Forests...), e o bioma ou o nó de caverna diz em quais ambientes está. Como o resto do Core, uma
    /// regra que vale para vários locais vira um ponto por local: spawn.&lt;regra&gt;.&lt;local&gt;.
    ///
    /// Ocupante: o NPC, com a chance do sorteio pelo peso. Condições: a faixa de horário (DayTimeRange, em horas)
    /// vira time_of_day day/night quando não cobre o dia inteiro, e MaxSpawnedNPCs vira max_alive.
    /// </summary>
    public sealed class SpawnMapper
    {
        private readonly HytaleContext _context;
        private readonly WorldGraph _graph;

        public SpawnMapper(HytaleContext context, WorldGraph graph)
        {
            _context = context;
            _graph = graph;
        }

        public int Rules { get; private set; }
        public readonly SortedSet<string> UnplacedRules = new SortedSet<string>(StringComparer.Ordinal);

        public void AddSpawns()
        {
            var locations = new Dictionary<string, SortedSet<string>>(StringComparer.Ordinal);
            void Link(IEnumerable<string> environments, string location)
            {
                foreach (string environment in environments)
                {
                    if (!locations.TryGetValue(environment, out SortedSet<string> set))
                        locations[environment] = set = new SortedSet<string>(StringComparer.Ordinal);
                    set.Add(location);
                }
            }
            foreach (BiomeNode biome in _graph.Biomes.Values) Link(biome.Environments, WorldMapper.BiomeId(biome.Id));
            foreach (CaveNode cave in _graph.Caves.Values.Where(c => !c.IsOreVein)) Link(cave.Environments, WorldMapper.CaveId(cave.Id));

            foreach (string id in _context.Assets.WorldSpawns.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                JsonObject rule = _context.Assets.WorldSpawns.Get(id);
                var npcs = Json.Arr(rule, "NPCs").Select(n => (Id: Json.Str(n, "Id"), Weight: Json.Num(n, "Weight") ?? 1))
                    .Where(n => n.Id != null && n.Weight > 0).ToList();
                if (npcs.Count == 0) continue;
                Rules++;

                var targets = new SortedSet<string>(StringComparer.Ordinal);
                foreach (string environment in Json.Strings(rule, "Environments"))
                    if (locations.TryGetValue(environment, out SortedSet<string> set)) targets.UnionWith(set);
                if (targets.Count == 0)
                {
                    UnplacedRules.Add(id);
                    continue;
                }

                double total = npcs.Sum(n => n.Weight);
                List<SpawnConditionRow> conditions = Conditions(rule);
                foreach (string location in targets)
                {
                    var point = new SpawnPointDoc
                    {
                        ExtId = ExtId.Sanitize("spawn." + id + "." + location),
                        Name = Names.Humanize(id.StartsWith("Spawns_", StringComparison.Ordinal) ? id["Spawns_".Length..] : id),
                        Summary = id,
                        Map = WorldMapper.MapId,
                        Location = location,
                        RespawnMode = "respawn",
                    };
                    foreach (var group in npcs.GroupBy(n => _context.CanonicalNpc(n.Id)))
                    {
                        double share = group.Sum(n => n.Weight) / total;
                        point.Occupants.Add(new Occupant(_context.Npc(group.Key), share >= 0.9995 ? null : Math.Round(share, 4)));
                    }
                    point.Conditions.AddRange(conditions);
                    _context.Dataset.Add(point);
                }
            }
        }

        private static List<SpawnConditionRow> Conditions(JsonObject rule)
        {
            var conditions = new List<SpawnConditionRow>();
            double[] hours = Json.Arr(rule, "DayTimeRange").OfType<JsonValue>()
                .Select(v => v.TryGetValue(out double h) ? h : double.NaN).Where(h => !double.IsNaN(h)).ToArray();
            if (hours.Length == 2)
            {
                bool day = Overlaps(hours[0], hours[1], 6, 18);
                bool night = Overlaps(hours[0], hours[1], 18, 24) || Overlaps(hours[0], hours[1], 0, 6);
                if (day != night) conditions.Add(SpawnConditionRow.Code(ConditionTypes.TimeOfDay, day ? ConditionTypes.Day : ConditionTypes.Night));
            }
            if (Json.Num(rule, "MaxSpawnedNPCs") is double max && max > 0)
                conditions.Add(SpawnConditionRow.Range(ConditionTypes.MaxAlive, null, max));
            return conditions;
        }

        /// <summary>Faixa de horas [from, to] (passando da meia-noite se to &lt; from) cruza [start, end)?</summary>
        private static bool Overlaps(double from, double to, double start, double end)
        {
            if (to < from) return Overlaps(from, 24, start, end) || Overlaps(0, to, start, end);
            return from < end && to > start;
        }
    }
}
