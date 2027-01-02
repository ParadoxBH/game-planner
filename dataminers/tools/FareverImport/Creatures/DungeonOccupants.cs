using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Farever.Items;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Creatures
{
    /// <summary>
    /// Põe as criaturas de cada masmorra no ponto de entrada e no do chefe, que já estão no site; o do chefe fica com o retrato
    /// dele. O que mais houver no ponto fica como está.
    /// </summary>
    public static class DungeonOccupants
    {
        /// <summary>"Boss: Nepsilon (inside Lost City of Mayda)": o chefe e a masmorra.</summary>
        private static readonly Regex BossPoint = new Regex(@"^Boss: (?<boss>.+) \(inside (?<dungeon>.+)\)$");

        public static IEnumerable<string> Names(SiteContent site) =>
            site.DungeonEntrances.Select(Name);

        private static string Name(SpawnPointDoc entrance) => CreatureDatasetBuilder.Key(entrance.Name ?? "");

        public static void Build(Dictionary<string, List<Spawners.Resident>> dungeons, SiteContent site, MinedDataset dataset, CreatureDatasetBuilder creatures, Portraits portraits)
        {
            foreach (SpawnPointDoc entrance in site.DungeonEntrances)
            {
                if (!dungeons.TryGetValue(Name(entrance), out List<Spawners.Resident> residents))
                {
                    dataset.Warn("Entrada de masmorra sem par no jogo: " + (entrance.Name ?? entrance.ExtId));
                    continue;
                }
                Fill(entrance, Occupants(residents, creatures));
                dataset.Add(entrance);
            }

            foreach (SpawnPointDoc point in site.DungeonBosses)
            {
                Match name = BossPoint.Match(point.Name ?? "");
                string boss = name.Groups["boss"].Value;
                if (!name.Success || !dungeons.TryGetValue(CreatureDatasetBuilder.Key(name.Groups["dungeon"].Value), out List<Spawners.Resident> residents))
                {
                    dataset.Warn("Chefe de masmorra sem par no jogo: " + (point.Name ?? point.ExtId));
                    continue;
                }
                Fill(point, Occupants(residents, creatures));
                Bestiary.Unit unit = residents.Select(resident => creatures.Unit(resident.Unit))
                    .FirstOrDefault(each => each != null && CreatureDatasetBuilder.Key(each.Name) == CreatureDatasetBuilder.Key(boss));
                if (unit == null) dataset.Warn("Chefe fora das criaturas da masmorra: " + point.Name);
                else if (!site.HasIcon(point)) point.IconImage = portraits.Of(unit.Line);
                dataset.Add(point);
            }
        }

        private static void Fill(SpawnPointDoc point, List<Occupant> inside)
        {
            HashSet<string> ours = inside.Select(occupant => occupant.Target.ExtId).ToHashSet();
            point.Occupants.RemoveAll(occupant => occupant.Target.Kind == ContentKinds.Entity && ours.Contains(occupant.Target.ExtId));
            point.Occupants.AddRange(inside);
        }

        /// <summary>Chefes primeiro, depois as mais fortes e as mais numerosas.</summary>
        private static List<Occupant> Occupants(List<Spawners.Resident> residents, CreatureDatasetBuilder creatures) =>
            residents.Select(resident => (Resident: resident, Unit: creatures.Unit(resident.Unit), Entity: creatures.EntityOf(resident.Unit)))
                .Where(row => row.Entity != null)
                // Variações com o mesmo nome são a mesma entidade; em níveis diferentes, ficam em linhas separadas.
                .GroupBy(row => (row.Entity, row.Unit.Level))
                .Select(group => (group.Key.Entity, group.Key.Level,
                    Boss: group.Any(row => row.Unit.Flags.Contains("Boss")),
                    Solo: group.Sum(row => row.Resident.Solo), Party: group.Sum(row => row.Resident.Party)))
                .OrderByDescending(row => row.Boss).ThenByDescending(row => row.Level).ThenByDescending(row => row.Party)
                .Select(row => Occupant(row.Entity, row.Level, row.Solo ?? 0, row.Party ?? 0)).ToList();

        /// <summary>A que só vem em onda fica sem quantidade; a que só vem em grupo, com a do grupo.</summary>
        private static Occupant Occupant(string entity, int level, int solo, int party) =>
            new Occupant(Reference.Entity(entity), amount: solo > 0 ? solo : party > 0 ? party : null, maxAmount: solo > 0 && party > solo ? party : null,
                level: level > 0 ? level : null);
    }
}
