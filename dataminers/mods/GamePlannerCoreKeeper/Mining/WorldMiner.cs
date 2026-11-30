using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using PugTilemap;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>Nomes de bioma e tipo de chão.</summary>
    internal static class WorldNames
    {
        /// <summary>Nome oficial do bioma ("Os Subterrâneos"), pelo termo BiomeNames/&lt;Biome&gt;.</summary>
        public static string Biome(Biome biome) => CkNames.Translate("BiomeNames/" + biome) ?? CkNames.Humanize(biome.ToString());

        public static string LocationId(Biome biome) => "biome_" + ExtId.SnakeCase(biome.ToString());
    }

    /// <summary>
    /// Mapa procedural do mundo: o mundo do Core Keeper sai de uma semente, então não há imagem nem coordenada fixa.
    /// O mapa "mundo" tem um local por bioma (as zonas), e os pontos de surgimento valem para o bioma inteiro, como
    /// no Valheim (doc/spawn_and_spatial.md). Regra de bioma None vale em qualquer bioma ("Qualquer bioma").
    ///
    /// Surgimentos vêm da EnvironmentSpawnObjectsTable: spawnObjects são o que a geração do mundo espalha (plantas,
    /// minérios, criaturas, geradores) e respawnObjects o que volta a nascer com o tempo. Cada entrada vira um ponto
    /// com as condições do jogo: tipo de bloco ("tile_type") e conjunto de chão ("tileset"). A chance do ocupante é
    /// por bloco que atende às condições, como no jogo. Gerador de criaturas (SpawnerAuthoring + facção) vira um
    /// ponto por grupo da facção (SpawnGroupTable), com a chance dividida pelo peso e o "matar antes" como condição
    /// de progresso. Pontos de pesca entram nos biomas deles.
    /// </summary>
    internal static class WorldMiner
    {
        public const string MapId = "mundo";
        public const string AnyBiome = "biome_any";

        private static readonly Biome[] Biomes =
        {
            global::Biome.Slime, global::Biome.Larva, global::Biome.Stone, global::Biome.Nature, global::Biome.Sea,
            global::Biome.Desert, global::Biome.Crystal, global::Biome.Passage, global::Biome.Excavation,
        };

        public static IEnumerator Mine(MiningKit kit)
        {
            kit.Dataset.Add(new MapDoc
            {
                ExtId = MapId,
                Name = "Mundo",
                Summary = "O mundo é gerado por semente: os biomas são as zonas e cada um lista o que nasce nele.",
            });

            var locations = new HashSet<Biome>();
            foreach (Biome biome in Biomes)
            {
                kit.Dataset.Add(new LocationDoc
                {
                    ExtId = WorldNames.LocationId(biome),
                    Name = WorldNames.Biome(biome),
                    LocationType = "biome",
                    Map = MapId,
                });
                locations.Add(biome);
            }
            kit.Dataset.Add(new LocationDoc { ExtId = AnyBiome, Name = "Qualquer bioma", LocationType = "biome", Map = MapId });

            var spawners = new Spawners(kit);

            EnvironmentSpawnObjectsTable table = null;
            try { table = EnvironmentSpawnObjectsTable.GetTable(); }
            catch (System.Exception e) { kit.Dataset.Warn("EnvironmentSpawnObjectsTable indisponível: " + e.Message); }

            var counts = new Counts();
            if (table != null)
            {
                if (table.spawnObjects != null)
                    foreach (EnvironmentSpawnData entry in table.spawnObjects)
                    {
                        if (kit.ShouldYield()) yield return null;
                        var check = entry.spawnCheck;
                        AddSpawn(kit, spawners, locations, "world", check.biome, check.tileType, check.tilesets, Chance(check.spawnChance),
                            entry.spawns, false, counts);
                    }
                if (table.respawnObjects != null)
                    foreach (RespawnData entry in table.respawnObjects)
                    {
                        if (kit.ShouldYield()) yield return null;
                        var check = entry.spawnCheck;
                        AddSpawn(kit, spawners, locations, "respawn", check.biome, check.tileType, check.tilesets, Chance(check.spawnChance),
                            entry.spawns, true, counts);
                    }
            }

            foreach (FishingSpot spot in kit.FishingSpots)
                foreach (Biome biome in spot.Biomes.Where(locations.Contains))
                {
                    var point = new SpawnPointDoc
                    {
                        ExtId = UniqueId(kit, "spawn_" + spot.EntityId + "_" + ExtId.SnakeCase(biome.ToString())),
                        Name = "Pesca em " + WorldNames.Biome(biome),
                        Map = MapId,
                        Location = WorldNames.LocationId(biome),
                    };
                    point.Occupants.Add(new Occupant(Reference.Entity(spot.EntityId)));
                    foreach (Tileset water in spot.Waters) point.Conditions.Add(SpawnConditionRow.Code("water", ExtId.SnakeCase(water.ToString())));
                    kit.Dataset.Add(point);
                }

            if (counts.Unresolved > 0) kit.Dataset.Warn(counts.Unresolved + " objetos de surgimento sem item ou entidade minerada (blocos, plantas e objetos internos sem nome) ficaram fora dos pontos");
            if (counts.Outside > 0) kit.Dataset.Warn(counts.Outside + " regras de surgimento de bioma antigo ficaram de fora");
            if (spawners.Missing > 0) kit.Dataset.Warn(spawners.Missing + " geradores de criatura sem grupo na SpawnGroupTable");
        }

        private sealed class Counts
        {
            public int Unresolved, Outside;
        }

        /// <summary>Chance por bloco: constante, ou o valor do mundo "normal" quando depende da configuração do mundo.</summary>
        private static double? Chance(EnvironmentalSpawnChance chance)
        {
            try
            {
                float value = chance.AsWorldGenSettingDependentValue().normal;
                return value > 0 ? Round(System.Math.Min(1f, value)) : (double?)null;
            }
            catch
            {
                return null;
            }
        }

        /// <summary>Float do jogo sem o lixo binário: 0.0003f vira 0.0003, não 0.000300000014.</summary>
        private static double Round(float value) => (double)(decimal)value;

        private static string UniqueId(MiningKit kit, string id)
        {
            string unique = id;
            for (int n = 2; kit.Dataset.Contains("spawn-points", unique); n++) unique = id + "_" + n;
            return unique;
        }

        private static void AddSpawn(MiningKit kit, Spawners spawners, HashSet<Biome> locations, string kind, Biome biome, TileType tileType,
            List<Tileset> tilesets, double? chance, List<SpawnObjectData> spawns, bool respawn, Counts counts)
        {
            if (spawns == null || spawns.Count == 0) return;
            string location;
            if (biome == global::Biome.None) location = AnyBiome;
            else if (locations.Contains(biome)) location = WorldNames.LocationId(biome);
            else { counts.Outside++; return; }

            var occupants = new List<Occupant>();
            var names = new List<string>();
            foreach (SpawnObjectData spawn in spawns)
            {
                if (spawners.TryGetGroups(spawn.objectID, out List<Spawners.Group> groups))
                {
                    foreach (Spawners.Group group in groups)
                    {
                        var point = NewPoint(kit, kind, biome, location, tileType, tilesets, respawn,
                            "gen|" + spawn.objectID + "|" + group.Signature, group.Name + (respawn ? " (renasce)" : ""));
                        double? share = chance.HasValue ? System.Math.Round(chance.Value * group.Share, 8) : (double?)null;
                        foreach (Spawners.Member member in group.Members)
                            point.Occupants.Add(new Occupant(member.Target, share, member.Min, member.Max > member.Min ? member.Max : (double?)null));
                        if (group.KillRequirement != null)
                            point.Conditions.Add(SpawnConditionRow.Of(ConditionTypes.Progress, group.KillRequirement));
                        kit.Dataset.Add(point);
                    }
                    continue;
                }

                Reference target = Target(kit, spawn.objectID);
                if (target == null) { counts.Unresolved++; continue; }
                if (occupants.Any(o => o.Target.Kind == target.Kind && o.Target.ExtId == target.ExtId)) continue;
                occupants.Add(new Occupant(target, chance, spawn.amount > 1 ? spawn.amount : (double?)null));
                names.Add(CkNames.Item(spawn.objectID) ?? target.ExtId);
            }
            if (occupants.Count == 0) return;

            var single = NewPoint(kit, kind, biome, location, tileType, tilesets, respawn,
                string.Join(",", occupants.Select(o => o.Target.ExtId)) + "|" + (chance ?? 0).ToString("R", CultureInfo.InvariantCulture),
                string.Join(", ", names.Distinct()) + (respawn ? " (renasce)" : ""));
            single.Occupants.AddRange(occupants);
            kit.Dataset.Add(single);
        }

        private static SpawnPointDoc NewPoint(MiningKit kit, string kind, Biome biome, string location, TileType tileType,
            List<Tileset> tilesets, bool respawn, string what, string name)
        {
            string signature = kind + "|" + biome + "|" + tileType + "|" + string.Join(",", (tilesets ?? new List<Tileset>()).Select(t => t.ToString())) + "|" + what;
            var point = new SpawnPointDoc
            {
                ExtId = UniqueId(kit, "spawn_" + kind + "_" + ExtId.SnakeCase(biome.ToString()) + "_" + ExtId.Fingerprint(signature)),
                Name = name,
                Map = MapId,
                Location = location,
                RespawnMode = respawn ? "respawn" : null,
            };
            if (tileType != TileType.none) point.Conditions.Add(SpawnConditionRow.Code("tile_type", ExtId.SnakeCase(tileType.ToString())));
            if (tilesets != null)
                foreach (Tileset tileset in tilesets.Distinct())
                    point.Conditions.Add(SpawnConditionRow.Code("tileset", ExtId.SnakeCase(tileset.ToString())));
            return point;
        }

        /// <summary>
        /// Geradores de criatura (SpawnerAuthoring + FactionAuthoring): ao acionar, o jogo sorteia um grupo da facção
        /// na SpawnGroupTable, pelo peso (SpawnGroupSystem). Grupo com killRequirement só sai depois de matar aquela
        /// criatura uma vez.
        /// </summary>
        private sealed class Spawners
        {
            public sealed class Member
            {
                public Reference Target;
                public int Min, Max;
            }

            public sealed class Group
            {
                public string Name;
                public string Signature;
                public double Share;
                public Reference KillRequirement;
                public readonly List<Member> Members = new List<Member>();
            }

            public int Missing;

            private readonly Dictionary<ObjectID, FactionID> _spawnerFaction = new Dictionary<ObjectID, FactionID>();
            private readonly Dictionary<FactionID, List<Group>> _groups = new Dictionary<FactionID, List<Group>>();

            public Spawners(MiningKit kit)
            {
                foreach (IEntityMonoBehaviourData data in MiningKit.Prefabs())
                {
                    var go = data.GameObject;
                    if (go.GetComponent<SpawnerAuthoring>() == null) continue;
                    var faction = go.GetComponent<FactionAuthoring>();
                    if (faction != null && !_spawnerFaction.ContainsKey(data.ObjectInfo.objectID)) _spawnerFaction[data.ObjectInfo.objectID] = faction.faction;
                }

                SpawnGroupTable table = null;
                try { table = UnityEngine.Resources.FindObjectsOfTypeAll<SpawnGroupTable>().FirstOrDefault(); }
                catch (System.Exception e) { kit.Dataset.Warn("SpawnGroupTable indisponível: " + e.Message); }
                if (table?.factionSpawnGroups == null)
                {
                    if (_spawnerFaction.Count > 0) kit.Dataset.Warn("SpawnGroupTable não encontrada: " + _spawnerFaction.Count + " geradores de criatura ficaram de fora");
                    return;
                }

                var entityNames = kit.Dataset.Entities.ToDictionary(e => e.ExtId, e => e.Name);
                foreach (SpawnGroupTable.FactionSpawnGroups faction in table.factionSpawnGroups)
                {
                    if (faction?.spawnGroups == null) continue;
                    int total = faction.spawnGroups.Sum(g => System.Math.Max(0, g.weight));
                    var list = new List<Group>();
                    foreach (SpawnGroupTable.SpawnGroup source in faction.spawnGroups)
                    {
                        if (source.objects == null || total <= 0 || source.weight <= 0) continue;
                        var group = new Group { Share = (double)source.weight / total };
                        foreach (SpawnGroupTable.SpawnObject obj in source.objects)
                        {
                            string ext = MiningKit.IdOf(obj.objectData.objectID);
                            if (ext == null || !entityNames.ContainsKey(ext)) continue;
                            group.Members.Add(new Member { Target = Reference.Entity(ext), Min = System.Math.Max(1, obj.amountToSpawn.min), Max = obj.amountToSpawn.max });
                        }
                        if (group.Members.Count == 0) continue;
                        string kill = MiningKit.IdOf(source.killRequirement.objectID);
                        if (kill != null && entityNames.ContainsKey(kill)) group.KillRequirement = Reference.Entity(kill);
                        group.Name = string.Join(", ", group.Members.Select(m => entityNames[m.Target.ExtId]).Distinct());
                        group.Signature = faction.faction + "|" + (source.name ?? "") + "|" + string.Join(",", group.Members.Select(m => m.Target.ExtId));
                        list.Add(group);
                    }
                    _groups[faction.faction] = list;
                }
            }

            public bool TryGetGroups(ObjectID spawner, out List<Group> groups)
            {
                groups = null;
                if (!_spawnerFaction.TryGetValue(spawner, out FactionID faction)) return false;
                if (_groups.TryGetValue(faction, out groups) && groups.Count > 0) return true;
                Missing++;
                return false;
            }
        }

        /// <summary>Entidade quando o objeto virou entidade (criatura, baú); senão item; senão null.</summary>
        private static Reference Target(MiningKit kit, ObjectID id)
        {
            string ext = MiningKit.IdOf(id);
            if (ext == null) return null;
            if (kit.Dataset.Contains("entities", ext)) return Reference.Entity(ext);
            return kit.Item(id);
        }
    }
}
