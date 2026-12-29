using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using GamePlanner.Core.Mining;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Creatures
{
    /// <summary>Quem nasce onde: as criaturas de cada masmorra, com a contagem, e as de cada região do Códice, na ordem dele.</summary>
    public sealed class Spawners
    {
        /// <summary>Grupo cheio.</summary>
        private const int MaxPlayers = 4;

        private readonly Levels _levels;
        private readonly Dictionary<string, JsonElement> _groups;
        private readonly Dictionary<string, JsonElement> _units;

        /// <summary>Solo e Party: quantas há para um jogador e para o grupo cheio; nulos em onda, que se repete.</summary>
        public readonly record struct Resident(string Unit, int? Solo, int? Party);

        public Spawners(GameData data, Levels levels, MinedDataset dataset)
        {
            _levels = levels;
            _groups = data.Lines("unitGroup");
            _units = data.Lines("unit");
            foreach (string dead in levels.All.Where(placed => placed.Type == "spawner").Select(placed => placed.Props.Text("unit"))
                         .Where(unit => unit != null && !_units.ContainsKey(unit)).Distinct())
                dataset.Warn("Fase cita criatura que não existe no banco: " + dead);
        }

        /// <summary>
        /// Nome da masmorra -> criaturas dentro dela, só das pedidas: há outras fases com nome (mausoléus, fendas) que não têm
        /// entrada no mapa. Os nomes são comparados por CreatureDatasetBuilder.Key.
        /// </summary>
        public Dictionary<string, List<Resident>> Dungeons(IEnumerable<string> names)
        {
            HashSet<string> wanted = names.ToHashSet();
            var dungeons = new Dictionary<string, List<Resident>>();
            foreach (IGrouping<string, Levels.Placed> level in _levels.All.GroupBy(placed => placed.Level))
            {
                string name = level.Where(placed => placed.Type == "activity").Select(placed => placed.Props.Get("texts")?.Text("name"))
                    .FirstOrDefault(text => !string.IsNullOrWhiteSpace(text));
                if (name == null) continue;
                name = CreatureDatasetBuilder.Key(name);
                if (wanted.Contains(name) && !dungeons.ContainsKey(name)) dungeons[name] = Residents(level);
            }
            return dungeons;
        }

        private List<Resident> Residents(IEnumerable<Levels.Placed> level)
        {
            var counts = new Dictionary<string, (int Solo, int Party)>();
            var waves = new List<string>();
            void Count(string unit, int solo, int party)
            {
                (int Solo, int Party) before = counts.GetValueOrDefault(unit);
                counts[unit] = (before.Solo + solo, before.Party + party);
            }

            foreach (Levels.Placed placed in level)
            {
                JsonElement? props = placed.Props.Get("props");
                if (placed.Type == "spawner")
                {
                    // Reforço: só aparece com esse tanto de jogadores.
                    int needed = props?.Get("activeConds")?.Int("minPlayerCount") ?? 0;
                    if (needed > MaxPlayers) continue;
                    bool solo = needed <= 1;
                    if (placed.Props.Text("unit") is { } unit) Count(unit, solo ? 1 : 0, 1);
                    foreach (JsonElement member in Members(placed.Props.Text("unitGroup")))
                        Count(member.Text("unit"), solo ? Size(member, 1) : 0, Size(member, MaxPlayers));
                }
                else if (placed.Type == "element")
                {
                    waves.AddRange(Members(props?.Get("waveSpawner")?.Text("group")).Select(member => member.Text("unit")));
                }
            }
            return counts.Select(pair => new Resident(pair.Key, pair.Value.Solo, pair.Value.Party))
                .Concat(waves.Distinct().Where(unit => !counts.ContainsKey(unit)).Select(unit => new Resident(unit, null, null)))
                .Where(resident => _units.ContainsKey(resident.Unit)).ToList();
        }

        private IEnumerable<JsonElement> Members(string group) =>
            group != null && _groups.TryGetValue(group, out JsonElement line)
                ? line.Items("composition").SelectMany(composition => composition.Items("group")) : Enumerable.Empty<JsonElement>();

        /// <summary>countPerPlayers: linha 1 para um jogador, 2 para dois...; além da última vale a última.</summary>
        private static int Size(JsonElement member, int players)
        {
            List<JsonElement> perPlayers = member.Items("countPerPlayers").ToList();
            return member.Int("count") + (perPlayers.Count == 0 ? 0 : perPlayers[Math.Min(players, perPlayers.Count) - 1].Int("count"));
        }

        /// <summary>
        /// Zona -> criaturas, na ordem em que o Códice as registra: a ordem das fases, cada uma na primeira vez que surge. A
        /// criatura conta para a zona do ponto e para todas acima dela.
        /// </summary>
        public Dictionary<string, List<string>> ByZone(IReadOnlyDictionary<string, JsonElement> zones)
        {
            var byZone = new Dictionary<string, List<string>>();
            foreach (Levels.Placed placed in _levels.All.Where(placed => placed.Type == "spawner"))
            {
                IEnumerable<string> units = Members(placed.Props.Text("unitGroup")).Select(member => member.Text("unit")).Prepend(placed.Props.Text("unit"))
                    .Where(unit => unit != null && _units.ContainsKey(unit));
                foreach (string unit in units)
                {
                    for (string zone = placed.Props.Text("zoneBaked"); zone != null && zones.TryGetValue(zone, out JsonElement line); zone = line.Text("parent"))
                    {
                        if (!byZone.TryGetValue(zone, out List<string> listed)) byZone[zone] = listed = new List<string>();
                        if (!listed.Contains(unit)) listed.Add(unit);
                    }
                }
            }
            return byZone;
        }
    }
}
