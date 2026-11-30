using System.Collections;
using System.Collections.Generic;
using System.Linq;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using PugTilemap;
using UnityEngine;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Criaturas (inimigos, chefes, bichos) e objetos não coletáveis que soltam saque (baús de bioma, vasos,
    /// caixas) viram entidades com os drops.
    ///
    /// Os drops vêm do DropLootAuthoring do prefab:
    /// - lootTableID: a tabela do LootTableBank. A chance de cada entrada é a que o próprio jogo calcula ao
    ///   carregar o banco (LootInfo.editorVisualDropChance: 1-(1-peso/total)^média de sorteios, já somando a
    ///   parte garantida). Entrada só de um bioma (onlyDropsInBiome) vai igual, com o bioma no aviso.
    /// - customLoot: lista fixa, toda com a mesma chance.
    /// - lootDropsWhenDamaged: o que cai ao apanhar (minério de pedregulho, por exemplo).
    /// - InventoryAuthoring: conteúdo inicial de baú (itens fixos e addLootFromTable). O baú que o chefe
    ///   deixa ao morrer (BossAuthoring.chestToSpawn) entra como drop do próprio chefe.
    /// Saque sazonal (Natal, Páscoa...) fica de fora.
    ///
    /// Vida é a máxima no modo normal (HealthAuthoring.ComputeMaxHealth), já com a escala do nível da área.
    /// </summary>
    internal static class EnemyMiner
    {
        public static IEnumerator Mine(MiningKit kit)
        {
            Dictionary<LootTableID, LootTable> tables = LoadTables(kit);
            var prefabs = new Dictionary<ObjectID, GameObject>();
            foreach (IEntityMonoBehaviourData data in MiningKit.Prefabs())
                if (data.ObjectInfo.variation == 0 && !prefabs.ContainsKey(data.ObjectInfo.objectID))
                    prefabs[data.ObjectInfo.objectID] = data.GameObject;

            Dictionary<ObjectID, string> scannedNames = BossNames();
            int skippedUnnamed = 0, biomeOnly = 0;

            foreach (IEntityMonoBehaviourData data in MiningKit.Prefabs())
            {
                if (kit.ShouldYield()) yield return null;

                ObjectInfo info = data.ObjectInfo;
                if (info.variation != 0) continue;

                GameObject go = data.GameObject;
                bool creature = info.objectType == ObjectType.Creature;
                // Baú com saque pode ser item (os trancados são estruturas que se colocam), não só objeto de cenário.
                bool container = !creature && (LockedChestMaterial(info.objectID) != null
                                               || (info.objectType == ObjectType.NonObtainable ? HasLoot(go) : HasChestLoot(go)));
                if (!creature && !container) continue;

                string id = MiningKit.IdOf(info.objectID);
                if (id == null || kit.Dataset.Contains("entities", id)) continue;
                string name = CkNames.Item(info.objectID);
                // Chefe não tem termo próprio na tradução: o nome só aparece no escâner que o procura.
                if (name == null && !scannedNames.TryGetValue(info.objectID, out name)) { skippedUnnamed++; continue; }

                var doc = new EntityDoc
                {
                    ExtId = id,
                    Name = name,
                    Description = CkNames.ItemDescription(info.objectID),
                    RarityCode = info.rarity != Rarity.Common ? MiningKit.RarityCode(info.rarity) : null,
                    Level = info.level > 0 ? info.level : (int?)null,
                };
                doc.Attributes["object_id"] = (int)info.objectID;
                kit.Categories.ApplyGame(doc, info.objectID);
                if (container) kit.Categories.Apply(doc, CkCategories.LootContainer);
                // Sem ícone de propósito: o objectInfo.icon de criatura é o marcador cinza do mapa (o jogo tinge
                // com mapColor) e inimigo não tem nenhum. A arte real é sprite PugSprite pintado por gradient map
                // no shader; extrair exige fotografar o visual dentro do jogo (pendente).

                var health = go.GetComponent<HealthAuthoring>();
                if (health != null)
                {
                    int max = health.ComputeMaxHealth(false, false);
                    if (max > 0) doc.Attributes["max_health"] = max;
                }
                var area = go.GetComponent<AreaLevelAuthoring>();
                if (area != null) doc.Attributes["area_level"] = ExtId.SnakeCase(area.areaLevel.ToString());
                if (go.GetComponent<EnemyAuthoring>() != null) doc.Attributes["hostile"] = true;

                var drops = new DropCollector(kit, tables, doc);
                drops.AddFrom(go);
                // Baú trancado sem conteúdo no prefab: o mundo sorteia pela tabela do mesmo material (CopperChest).
                string material = LockedChestMaterial(info.objectID);
                if (material != null && !drops.Result.Any() && System.Enum.TryParse(material + "Chest", out LootTableID chestTable))
                    drops.AddTable(chestTable);

                var boss = go.GetComponent<BossAuthoring>();
                if (boss != null)
                {
                    kit.Categories.Apply(doc, CkCategories.Boss);
                    doc.Attributes["boss"] = true;
                    if (boss.isMainStoryBoss) doc.Attributes["main_story_boss"] = true;
                    // O chefe não solta o saque direto: ao morrer surge um baú (chestToSpawn, ou a versão
                    // opcional) com os itens dentro. O conteúdo do baú conta como drop do chefe.
                    AddBossChest(drops, doc, boss.chestToSpawn.objectID, prefabs);
                    AddBossChest(drops, doc, boss.optionalChestVersion.objectID, prefabs);
                }

                doc.Drops.AddRange(drops.Result);
                biomeOnly += drops.BiomeOnly;
                AddKey(kit, doc, info.objectID);
                kit.Dataset.Add(doc);
            }

            AddFishingSpots(kit, tables);
            DefineAttributes(kit);
            if (skippedUnnamed > 0) kit.Dataset.Warn(skippedUnnamed + " criaturas/baús sem nome traduzido ficaram de fora");
            if (biomeOnly > 0) kit.Dataset.Warn(biomeOnly + " drops só caem num bioma específico: a chance foi mantida, a restrição de bioma não vai para a API");
        }

        /// <summary>
        /// Chefe não tem termo próprio na tradução. O nome vem, em ordem: do escâner que procura o chefe
        /// ("Escâner de Ghorm, o Devorador") e, sem escâner (Glurch, Comandante do Núcleo), da conquista que ele dá
        /// ao morrer ("Derrote Glurch, a Massa Abominável"). Nos dois casos sai a parte que todos os textos do
        /// mesmo tipo têm em comum e a preposição/artigo que sobra, em qualquer idioma.
        /// </summary>
        private static readonly HashSet<string> Connectors = new HashSet<string>
            { "de", "do", "da", "dos", "das", "o", "a", "um", "uma", "of", "the", "an", "del", "di", "du", "des", "le", "la", "el" };

        private static Dictionary<ObjectID, string> BossNames()
        {
            var scanners = new Dictionary<ObjectID, string>();
            var achievements = new Dictionary<ObjectID, string>();
            foreach (IEntityMonoBehaviourData data in MiningKit.Prefabs())
            {
                GameObject go = data.GameObject;
                if (go.GetComponent<BossAuthoring>() != null && go.GetComponent<TriggerAchievementOnDeathAuthoring>() is TriggerAchievementOnDeathAuthoring trigger)
                {
                    string text = CkNames.Translate("AchievementsLockedDescription/" + trigger.achievement);
                    if (text != null && !achievements.ContainsKey(data.ObjectInfo.objectID)) achievements[data.ObjectInfo.objectID] = text;
                }

                var scanner = go.GetComponent<ScannerAuthoring>();
                if (scanner == null || scanner.summonInsteadOfScan || scanner.objectToScan == ObjectID.None) continue;
                // Só escâneres de chefe: os de outros alvos têm outro formato de nome e estragariam a parte comum.
                if (!IsBoss(scanner.objectToScan)) continue;
                string name = CkNames.Item(data.ObjectInfo.objectID);
                if (name != null && !scanners.ContainsKey(scanner.objectToScan)) scanners[scanner.objectToScan] = name;
            }

            Dictionary<ObjectID, string> result = StripCommon(scanners, trimPunctuation: false);
            foreach (KeyValuePair<ObjectID, string> entry in StripCommon(achievements, trimPunctuation: true))
                if (!result.ContainsKey(entry.Key)) result[entry.Key] = entry.Value;
            return result;
        }

        private static readonly Dictionary<ObjectID, bool> BossCache = new Dictionary<ObjectID, bool>();

        private static bool IsBoss(ObjectID id)
        {
            if (BossCache.TryGetValue(id, out bool boss)) return boss;
            foreach (IEntityMonoBehaviourData data in MiningKit.Prefabs())
                if (data.ObjectInfo.objectID == id && data.GameObject.GetComponent<BossAuthoring>() != null) { boss = true; break; }
            BossCache[id] = boss;
            return boss;
        }

        /// <summary>Tira as palavras iniciais e finais comuns a todos os textos e o conector que sobra no começo.</summary>
        private static Dictionary<ObjectID, string> StripCommon(Dictionary<ObjectID, string> raw, bool trimPunctuation)
        {
            var result = new Dictionary<ObjectID, string>();
            if (raw.Count < 2) return result;
            string[][] words = raw.Values.Select(n => n.Split(' ')).ToArray();
            int prefix = 0, suffix = 0, shortest = words.Min(w => w.Length);
            while (prefix < shortest && words.All(w => w[prefix] == words[0][prefix])) prefix++;
            while (suffix < shortest - prefix && words.All(w => w[w.Length - 1 - suffix] == words[0][words[0].Length - 1 - suffix])) suffix++;

            foreach (KeyValuePair<ObjectID, string> entry in raw)
            {
                // A preposição varia com o nome ("Escâner de Azeos", "do S.A.H.A.B.A.R.", "da Mãe do Enxame").
                List<string> w = entry.Value.Split(' ').Skip(prefix).ToList();
                w = w.Take(w.Count - suffix).ToList();
                if (w.Count > 1 && Connectors.Contains(w[0].ToLowerInvariant())) w.RemoveAt(0);
                string name = string.Join(" ", w).Trim();
                // Frase de conquista pode terminar em ponto; nome de escâner não ("S.A.H.A.B.A.R.").
                if (trimPunctuation) name = name.TrimEnd('.', '!');
                if (name.Length > 0) result[entry.Key] = char.ToUpper(name[0]) + name.Substring(1);
            }
            return result;
        }

        /// <summary>
        /// Um ponto de pesca por entrada da FishingTable (biomas + tipos de água que pescam igual). Drops: a tabela de
        /// peixes (sai quando há peixe no anzol) e a de outros itens (tesouros, lixo). O WorldMiner põe cada ponto no
        /// bioma dele no mapa.
        /// </summary>
        private static void AddFishingSpots(MiningKit kit, Dictionary<LootTableID, LootTable> tables)
        {
            FishingTable table = null;
            try { table = FishingTable.GetTable(); }
            catch (System.Exception e) { kit.Dataset.Warn("FishingTable indisponível: " + e.Message); }
            if (table?.fishingInfos == null) return;

            foreach (FishingTable.FishingInfo info in table.fishingInfos)
            {
                var biomes = (info.biomes ?? new List<Biome>()).Where(b => b != Biome.None).ToList();
                var waters = info.waterTilesets ?? new List<Tileset>();
                string key = biomes.Count > 0 ? biomes[0].ToString() : waters.Count > 0 ? waters[0].ToString() : null;
                if (key == null) continue;

                string id = "fishing_" + ExtId.SnakeCase(key);
                if (kit.Dataset.Contains("entities", id)) continue;
                string place = string.Join(", ", biomes.Select(WorldNames.Biome).Concat(biomes.Count == 0 ? waters.Select(w => CkNames.Humanize(w.ToString())) : Enumerable.Empty<string>()));
                var doc = new EntityDoc
                {
                    ExtId = id,
                    Name = "Pesca: " + place,
                    Summary = "O que se pesca nas águas deste lugar. Peixe sai quando há peixe no anzol; o resto, quando não há.",
                };
                kit.Categories.Apply(doc, CkCategories.FishingSpot);
                if (waters.Count > 0) doc.Attributes["fishing_skill"] = FishingTable.GetSkillRequiredForWater(waters[0]);

                var drops = new DropCollector(kit, tables, doc);
                drops.AddTable(info.fishLootTableID);
                drops.AddTable(info.lootTableID);
                doc.Drops.AddRange(drops.Result);
                doc.Attributes.Remove("loot_table");
                if (doc.Drops.Count == 0) continue;
                kit.Dataset.Add(doc);
                kit.FishingSpots.Add(new FishingSpot(id, biomes, waters));
            }
            kit.Dataset.Define(new AttributeDefinitionDoc("fishing_skill", "Pescaria recomendada", "Pesca", 20));
        }

        /// <summary>
        /// Baú trancado abre com a chave do mesmo material (LockedCopperChest -> CopperKey). O jogo não liga os dois
        /// em código (está no prefab), então vale a convenção de nomes, só quando a chave existe.
        /// </summary>
        private static void AddKey(MiningKit kit, EntityDoc doc, ObjectID chest)
        {
            string material = LockedChestMaterial(chest);
            if (material == null || !System.Enum.TryParse(material + "Key", out ObjectID key)) return;
            Reference keyRef = kit.Item(key);
            if (keyRef == null) return;
            doc.Requirements.Add(new Requirement(keyRef, 1));
        }

        /// <summary>"Copper" para LockedCopperChest; null para o resto (inclusive os baús de chefe Locked*Chest sem chave).</summary>
        private static string LockedChestMaterial(ObjectID id)
        {
            string name = id.ToString();
            if (!name.StartsWith("Locked") || !name.EndsWith("Chest") || name.Length <= "LockedChest".Length) return null;
            string material = name.Substring("Locked".Length, name.Length - "Locked".Length - "Chest".Length);
            return System.Enum.TryParse(material + "Key", out ObjectID _) ? material : null;
        }

        /// <summary>Item que é baú com conteúdo inicial (itens fixos ou tabela de saque no inventário).</summary>
        private static bool HasChestLoot(GameObject go)
        {
            var inventory = go.GetComponent<InventoryAuthoring>();
            return inventory != null && ((inventory.itemsInInventory != null && inventory.itemsInInventory.Count > 0)
                                         || inventory.addLootFromTable != LootTableID.Empty);
        }

        /// <summary>Saque ao quebrar/matar (DropLootAuthoring) ou conteúdo inicial de baú (InventoryAuthoring).</summary>
        private static bool HasLoot(GameObject go)
        {
            var loot = go.GetComponent<DropLootAuthoring>();
            if (loot != null && (loot.hasLootTable || loot.hasCustomLoot)) return true;
            var inventory = go.GetComponent<InventoryAuthoring>();
            return inventory != null && ((inventory.itemsInInventory != null && inventory.itemsInInventory.Count > 0)
                                         || inventory.addLootFromTable != LootTableID.Empty);
        }

        private static void AddBossChest(DropCollector drops, EntityDoc doc, ObjectID chest, Dictionary<ObjectID, GameObject> prefabs)
        {
            if (chest == ObjectID.None) return;
            if (!prefabs.TryGetValue(chest, out GameObject chestPrefab))
            {
                drops.Kit.Dataset.Warn(doc.ExtId + ": baú do chefe " + chest + " não encontrado");
                return;
            }
            string chestId = MiningKit.IdOf(chest);
            if (chestId != null && !doc.Attributes.ContainsKey("boss_chest")) doc.Attributes["boss_chest"] = chestId;
            drops.AddFrom(chestPrefab);
        }

        private static Dictionary<LootTableID, LootTable> LoadTables(MiningKit kit)
        {
            var tables = new Dictionary<LootTableID, LootTable>();
            LootTableBank bank = null;
            try { bank = LootTableBank.GetTable(); }
            catch (System.Exception e) { kit.Dataset.Warn("LootTableBank indisponível: " + e.Message); }
            if (bank == null) return tables;

            foreach (LootTable table in bank.GetLootTables())
            {
                if (table == null) continue;
                if (!tables.ContainsKey(table.id)) tables[table.id] = table;
            }
            return tables;
        }

        /// <summary>Junta os drops de uma entidade, um por item: a maior chance vence quando duas fontes citam o mesmo.</summary>
        private sealed class DropCollector
        {
            public readonly MiningKit Kit;
            public int BiomeOnly;

            private readonly Dictionary<LootTableID, LootTable> _tables;
            private readonly EntityDoc _doc;
            private readonly Dictionary<string, Drop> _byTarget = new Dictionary<string, Drop>();

            public DropCollector(MiningKit kit, Dictionary<LootTableID, LootTable> tables, EntityDoc doc)
            {
                Kit = kit; _tables = tables; _doc = doc;
            }

            public IEnumerable<Drop> Result => _byTarget.Values;

            /// <summary>Tudo que o prefab solta: DropLootAuthoring e o conteúdo inicial do InventoryAuthoring.</summary>
            public void AddFrom(GameObject go)
            {
                var loot = go.GetComponent<DropLootAuthoring>();
                if (loot != null)
                {
                    if (loot.hasLootTable) AddTable(loot.lootTableID);
                    if (loot.hasCustomLoot && loot.customLoot?.Values != null)
                        foreach (LootDrop drop in loot.customLoot.Values)
                            Put(drop.lootDropID, loot.customLoot.chance, drop.amount, drop.amount);
                    if (loot.hasLootDropsOnTakingDamage && loot.lootDropsWhenDamaged.dropsLoot != ObjectID.None)
                        Put(loot.lootDropsWhenDamaged.dropsLoot, null, 1, 1);
                }

                var inventory = go.GetComponent<InventoryAuthoring>();
                if (inventory != null)
                {
                    if (inventory.itemsInInventory != null)
                        foreach (ObjectData item in inventory.itemsInInventory)
                            Put(item.objectID, null, item.amount, item.amount);
                    AddTable(inventory.addLootFromTable);
                }
            }

            public void AddTable(LootTableID id)
            {
                if (id == LootTableID.Empty) return;
                if (!_doc.Attributes.ContainsKey("loot_table")) _doc.Attributes["loot_table"] = ExtId.SnakeCase(id.ToString());
                if (!_tables.TryGetValue(id, out LootTable table) || table.lootInfos == null)
                {
                    Kit.Dataset.Warn(_doc.ExtId + ": tabela de saque " + id + " não encontrada");
                    return;
                }
                foreach (LootInfo entry in table.lootInfos)
                {
                    if (entry.onlyDropsInBiome != Biome.None) BiomeOnly++;
                    Put(entry.objectID, entry.editorVisualDropChance / 100.0, entry.amount.min, entry.amount.max);
                }
            }

            private void Put(ObjectID objectId, double? chance, int min, int max)
            {
                Reference target = Kit.Item(objectId);
                if (target == null) return;
                min = Mathf.Max(1, min);
                max = Mathf.Max(min, max);
                // A chance do jogo é float; 4 casas bastam (0,01%) e o JSON fica legível.
                if (chance.HasValue) chance = System.Math.Round(System.Math.Max(0, System.Math.Min(1, chance.Value)), 4);
                if (chance.HasValue && chance.Value <= 0) return;

                var drop = new Drop(target, min, max > min ? max : (double?)null, chance >= 0.9999 ? null : chance);
                if (!_byTarget.TryGetValue(target.ExtId, out Drop existing) || (existing.Chance ?? 1) < (drop.Chance ?? 1))
                    _byTarget[target.ExtId] = drop;
            }
        }

        private static void DefineAttributes(MiningKit kit)
        {
            kit.Dataset.Define(new AttributeDefinitionDoc("max_health", "Vida máxima", "Combate", 1));
            kit.Dataset.Define(new AttributeDefinitionDoc("area_level", "Área", "Combate", 2));
            kit.Dataset.Define(new AttributeDefinitionDoc("hostile", "Hostil", "Combate", 3));
            kit.Dataset.Define(new AttributeDefinitionDoc("boss", "Chefe", "Combate", 4));
            kit.Dataset.Define(new AttributeDefinitionDoc("main_story_boss", "Chefe da história", "Combate", 5));
            kit.Dataset.Define(new AttributeDefinitionDoc("loot_table", "Tabela de saque", "Saque", 10));
            kit.Dataset.Define(new AttributeDefinitionDoc("boss_chest", "Baú do chefe", "Saque", 11));
        }
    }
}
