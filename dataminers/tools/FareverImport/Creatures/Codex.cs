using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using GamePlanner.Core.Model;
using GamePlanner.Farever.Items;
using GamePlanner.Farever.Mapping;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Creatures
{
    /// <summary>
    /// As criaturas do Códice: uma região por categoria visível, com uma seção por tipo. Tipos e criaturas ficam na ordem em
    /// que aparecem nas fases, como o jogo faz.
    /// </summary>
    public sealed class Codex
    {
        private readonly List<(string Name, string Description, List<string> Units)> _regions =
            new List<(string Name, string Description, List<string> Units)>();
        private readonly Dictionary<string, JsonElement> _units;
        private readonly Dictionary<string, JsonElement> _types;

        public Codex(GameData data, Spawners spawners, CreatureDatasetBuilder creatures)
        {
            _units = data.Lines("unit");
            _types = data.Lines("unitType");
            Dictionary<string, JsonElement> zones = data.Lines("zone");
            Dictionary<string, List<string>> byZone = spawners.ByZone(zones);
            foreach (JsonElement category in data.Rows("codexCategory"))
            {
                if (category.Bool("hidden") || category.Text("region") is not { } region || !byZone.TryGetValue(region, out List<string> units)) continue;
                JsonElement zone = zones[region];
                _regions.Add((GameText.Name(zone), zone.Get("texts")?.Text("desc")?.Trim(), units.Where(unit =>
                    _units[unit].Text("type") != null && creatures.Unit(unit) is { } known && !known.Flags.Contains("NoCodex")).ToList()));
            }
        }

        public IEnumerable<string> Units => _regions.SelectMany(region => region.Units);

        /// <summary>O número no nome mantém as regiões na ordem do jogo: a lista de conjuntos do site é alfabética.</summary>
        public void Build(CollectionBuilder collections, CreatureDatasetBuilder creatures)
        {
            for (int i = 0; i < _regions.Count; i++)
            {
                (string name, string description, List<string> units) = _regions[i];
                collections.Add("codex." + FareverDatasetBuilder.Slug(name), "Códice " + (i + 1) + ": " + name, description,
                    units.GroupBy(unit => _units[unit].Text("type")).Select(type => (
                        FareverDatasetBuilder.Slug(type.Key), TypeName(type.Key),
                        type.Select(creatures.EntityOf).Where(entity => entity != null).Distinct().Select(Reference.Entity).ToList())));
            }
        }

        /// <summary>Tipo sem nome no jogo (Human) fica com o código dele.</summary>
        private string TypeName(string type) => _types.TryGetValue(type, out JsonElement line) ? GameText.Name(line) ?? type : type;
    }
}
