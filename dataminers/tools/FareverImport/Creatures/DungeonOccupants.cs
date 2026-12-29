using System;
using System.Collections.Generic;
using System.Linq;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Creatures
{
    /// <summary>
    /// Põe as criaturas de cada masmorra no ponto de entrada dela, que já está no site. O que mais houver no ponto fica como
    /// está.
    /// </summary>
    public static class DungeonOccupants
    {
        public static IEnumerable<string> Names(SiteContent site) =>
            site.DungeonEntrances.Select(Name);

        private static string Name(SpawnPointDoc entrance) => CreatureDatasetBuilder.Key(entrance.Name ?? "");

        public static void Build(Dictionary<string, List<Spawners.Resident>> dungeons, SiteContent site, MinedDataset dataset, CreatureDatasetBuilder creatures)
        {
            foreach (SpawnPointDoc entrance in site.DungeonEntrances)
            {
                if (!dungeons.TryGetValue(Name(entrance), out List<Spawners.Resident> residents))
                {
                    dataset.Warn("Entrada de masmorra sem par no jogo: " + (entrance.Name ?? entrance.ExtId));
                    continue;
                }
                List<Occupant> inside = Occupants(residents, creatures);
                HashSet<string> ours = inside.Select(occupant => occupant.Target.ExtId).ToHashSet();
                entrance.Occupants.RemoveAll(occupant => occupant.Target.Kind == ContentKinds.Entity && ours.Contains(occupant.Target.ExtId));
                entrance.Occupants.AddRange(inside);
                dataset.Add(entrance);
            }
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
