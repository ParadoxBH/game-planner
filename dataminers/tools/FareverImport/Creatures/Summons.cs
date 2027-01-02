using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Farever.Items;
using GamePlanner.Farever.Mapping;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Creatures
{
    /// <summary>
    /// Criaturas que só aparecem quando se usa a Soulstone delas numa Summoning Stone. O banco não liga uma à outra: o
    /// par sai do nome ("Baphometal Soulstone" invoca Baphometal), e o ponto do mapa também traz o nome da pedra.
    /// </summary>
    public sealed class Summons
    {
        private const string Suffix = " Soulstone";

        private readonly record struct Summon(string Stone, string StoneName, JsonElement Line, Bestiary.Unit Unit);

        private readonly List<Summon> _summons = new List<Summon>();
        private readonly CreatureDatasetBuilder _creatures;

        public Summons(GameData data, CreatureDatasetBuilder creatures, MinedDataset dataset)
        {
            _creatures = creatures;
            foreach ((string id, JsonElement line) in data.Lines("item"))
            {
                // A pedra sem nome é a genérica dos sorteios.
                if (line.Text("type") != "Soulstone" || GameText.Name(line)?.Trim() is not { Length: > 0 } name) continue;
                Bestiary.Unit unit = name.EndsWith(Suffix, StringComparison.OrdinalIgnoreCase)
                    ? creatures.Named(name.Substring(0, name.Length - Suffix.Length)).FirstOrDefault() : null;
                if (unit == null) dataset.Warn("Soulstone sem criatura no jogo: " + name);
                else _summons.Add(new Summon(id, name, line, unit));
            }
        }

        public IEnumerable<string> Units => _summons.Select(summon => summon.Unit.Id);

        /// <summary>
        /// Em cada ponto entram a criatura, a pedra como condição, o que fazer com ela e o ícone dela. O que mais houver no ponto fica como
        /// está. Vale depois do Build das criaturas.
        /// </summary>
        public void Build(SiteContent site, MinedDataset dataset, Portraits portraits)
        {
            var missing = new HashSet<string>(_summons.Select(summon => summon.Stone));
            foreach (SpawnPointDoc point in site.SummoningStones)
            {
                string name = CreatureDatasetBuilder.Key(point.Name ?? "");
                Summon summon = _summons.FirstOrDefault(each => name.EndsWith(CreatureDatasetBuilder.Key(each.StoneName), StringComparison.Ordinal));
                if (summon.Stone == null)
                {
                    dataset.Warn("Ponto de invocação sem Soulstone no jogo: " + (point.Name ?? point.ExtId));
                    continue;
                }
                missing.Remove(summon.Stone);

                string creature = _creatures.EntityOf(summon.Unit.Id);
                point.Occupants.RemoveAll(occupant => occupant.Target.Kind == ContentKinds.Entity && occupant.Target.ExtId == creature);
                point.Occupants.Add(new Occupant(Reference.Entity(creature), amount: 1, level: summon.Unit.Level > 0 ? summon.Unit.Level : null));
                point.Conditions.RemoveAll(condition => condition.Type == ConditionTypes.SummonItem);
                point.Conditions.Add(SpawnConditionRow.Of(ConditionTypes.SummonItem, Reference.Item(ItemDatasetBuilder.Id(summon.Stone))));
                if (string.IsNullOrWhiteSpace(point.Summary))
                    point.Summary = "Use " + summon.StoneName + " aqui para fazer " + summon.Unit.Name + " aparecer.";
                if (!site.HasIcon(point)) point.IconImage = portraits.Of(summon.Line);
                dataset.Add(point);
            }
            foreach (Summon summon in _summons.Where(summon => missing.Contains(summon.Stone)))
                dataset.Warn("Soulstone sem ponto de invocação no mapa: " + summon.StoneName);

            // No filtro do mapa a entidade é uma só para todas as pedras: fica com a primeira.
            EntityDoc stone = site.Entities.FirstOrDefault(entity => entity.ExtId == MarkerCatalog.SummoningStone);
            if (stone == null || site.HasIcon(stone) || _summons.Count == 0) return;
            stone.IconImage = portraits.Of(_summons[0].Line);
            dataset.Add(stone);
        }
    }
}
