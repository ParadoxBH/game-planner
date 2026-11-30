using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using GamePlanner.Core.Model;
using UnityEngine;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Receitas das bancadas. Cada bancada (CraftingAuthoring) lista o que fabrica; os ingredientes ficam no
    /// ObjectInfo do produto (requiredObjectsToCraft). Bancada melhorada herda a lista das anteriores
    /// (includeCraftedObjectsFromBuildings). A bancada é um item que se coloca no chão, então vai como bancada
    /// do tipo item (ToolStations).
    ///
    /// Uma receita por produto, quantidade e ingredientes: o mesmo produto em várias bancadas junta as bancadas.
    /// Fogão (Cooking) fica de fora: a panela combina dois ingredientes quaisquer e isso vai pela calculadora.
    /// Criação de animais, extração, incinerador, pesca e captura também ficam para depois.
    /// </summary>
    internal static class RecipeMiner
    {
        private sealed class Pending
        {
            public RecipeDoc Doc;
            public string Signature;
        }

        public static IEnumerator Mine(MiningKit kit)
        {
            var bySignature = new Dictionary<string, Pending>();
            var skippedTypes = new Dictionary<CraftingType, int>();
            int missingProduct = 0;

            foreach (IEntityMonoBehaviourData data in MiningKit.Prefabs())
            {
                if (kit.ShouldYield()) yield return null;
                if (data.ObjectInfo.variation != 0) continue;

                CraftingAuthoring station = data.GameObject.GetComponent<CraftingAuthoring>();
                if (station == null) continue;

                if (station.craftingType == CraftingType.Cattle)
                {
                    AddCattleProduce(kit, data, station);
                    continue;
                }
                if (station.craftingType != CraftingType.Simple && station.craftingType != CraftingType.ProcessResources)
                {
                    skippedTypes.TryGetValue(station.craftingType, out int n);
                    skippedTypes[station.craftingType] = n + 1;
                    continue;
                }

                string stationId = kit.ItemIds.TryGetValue(data.ObjectInfo.objectID, out string sid) ? sid : null;
                if (stationId == null) continue;

                foreach (CraftingAuthoring.CraftableObject craftable in AllCraftables(station))
                {
                    if (craftable.objectID == ObjectID.None) continue;
                    Reference product = kit.Item(craftable.objectID);
                    if (product == null) { missingProduct++; continue; }

                    ObjectInfo productInfo = PugDatabase.GetObjectInfo(craftable.objectID);
                    if (productInfo == null || productInfo.requiredObjectsToCraft == null || productInfo.requiredObjectsToCraft.Count == 0)
                        continue;

                    int amount = Mathf.Max(1, craftable.amount);
                    var inputs = new List<Requirement>();
                    var signature = new System.Text.StringBuilder(product.ExtId).Append('x').Append(amount);
                    bool complete = true;
                    foreach (CraftingObject required in productInfo.requiredObjectsToCraft)
                    {
                        Reference input = kit.Item(required.objectID);
                        if (input == null) { complete = false; break; }
                        inputs.Add(new Requirement(input, Mathf.Max(1, required.amount)));
                        signature.Append('|').Append(input.ExtId).Append(':').Append(required.amount.ToString(CultureInfo.InvariantCulture));
                    }
                    if (!complete)
                    {
                        kit.Dataset.Warn("Receita de " + product.ExtId + " cita ingrediente que não virou item: ignorada");
                        continue;
                    }

                    string key = signature.ToString();
                    if (!bySignature.TryGetValue(key, out Pending pending))
                    {
                        float seconds = craftable.craftingTime > 0 ? craftable.craftingTime : productInfo.craftingTime;
                        var doc = new RecipeDoc
                        {
                            CraftTimeSeconds = seconds > 0 ? Mathf.Max(1, Mathf.RoundToInt(seconds)) : (int?)null,
                            Inputs = inputs,
                        };
                        doc.Outputs.Add(new RecipeOutput(product, amount));
                        AddPrerequisites(doc, craftable);
                        bySignature[key] = pending = new Pending { Doc = doc, Signature = key };
                    }
                    if (!pending.Doc.ToolStations.Contains(stationId)) pending.Doc.ToolStations.Add(stationId);
                }
            }

            AssignIds(kit, bySignature.Values);

            foreach (KeyValuePair<CraftingType, int> skipped in skippedTypes)
                kit.Dataset.Warn(skipped.Value + " bancada(s) do tipo " + skipped.Key + " ainda não mineradas");
            if (missingProduct > 0) kit.Dataset.Warn(missingProduct + " produtos de bancada sem item minerado (sem nome ou variação)");
        }

        /// <summary>
        /// Animal domado (CraftingType.Cattle) produz sozinho o que está na lista dele (leite, ovo, lã) quando está
        /// alimentado. Vira receita sem ingrediente, com o animal (entidade) como estação.
        /// </summary>
        private static void AddCattleProduce(MiningKit kit, IEntityMonoBehaviourData data, CraftingAuthoring station)
        {
            string animal = MiningKit.IdOf(data.ObjectInfo.objectID);
            if (animal == null || CkNames.Item(data.ObjectInfo.objectID) == null || station.canCraftObjects == null) return;
            foreach (CraftingAuthoring.CraftableObject craftable in station.canCraftObjects)
            {
                Reference product = kit.Item(craftable.objectID);
                if (product == null) continue;
                var doc = new RecipeDoc
                {
                    ExtId = "produce_" + animal + "_" + product.ExtId,
                    Summary = "Produzido pelo animal domado quando está alimentado.",
                    CraftTimeSeconds = craftable.craftingTime > 0 ? Mathf.Max(1, Mathf.RoundToInt(craftable.craftingTime)) : (int?)null,
                };
                doc.Stations.Add(animal);
                doc.Outputs.Add(new RecipeOutput(product, Mathf.Max(1, craftable.amount)));
                kit.Dataset.Add(doc);
            }
        }

        /// <summary>A lista da bancada mais as das bancadas que ela inclui, sem repetir bancada.</summary>
        private static IEnumerable<CraftingAuthoring.CraftableObject> AllCraftables(CraftingAuthoring root)
        {
            var seen = new HashSet<CraftingAuthoring>();
            var stack = new Stack<CraftingAuthoring>();
            stack.Push(root);
            while (stack.Count > 0)
            {
                CraftingAuthoring current = stack.Pop();
                if (current == null || !seen.Add(current)) continue;
                if (current.canCraftObjects != null)
                    foreach (CraftingAuthoring.CraftableObject craftable in current.canCraftObjects) yield return craftable;
                if (current.includeCraftedObjectsFromBuildings != null)
                    foreach (CraftingAuthoring included in current.includeCraftedObjectsFromBuildings) stack.Push(included);
            }
        }

        /// <summary>Receitas que só aparecem depois de derrotar um chefe.</summary>
        private static void AddPrerequisites(RecipeDoc doc, CraftingAuthoring.CraftableObject craftable)
        {
            if (!craftable.hasPrerequisites) return;
            CraftingAuthoring.Prerequisites p = craftable.prerequisites;
            void Boss(bool killed, string boss) { if (killed) doc.Unlock.Add(new RecipeUnlock("boss_defeated", null, boss)); }
            Boss(p.birdBossKilled, "bird_boss");
            Boss(p.octopusBossKilled, "octopus_boss");
            Boss(p.scarabBossKilled, "scarab_boss");
            Boss(p.hydraBossNatureKilled, "hydra_boss_nature");
            Boss(p.hydraBossSeaKilled, "hydra_boss_sea");
            Boss(p.hydraBossDesertKilled, "hydra_boss_desert");
        }

        /// <summary>
        /// Id = produto; quando o mesmo produto tem mais de uma receita (outra quantidade ou outros ingredientes),
        /// as seguintes levam um sufixo estável, tirado dos ingredientes.
        /// </summary>
        private static void AssignIds(MiningKit kit, IEnumerable<Pending> recipes)
        {
            var byProduct = new Dictionary<string, List<Pending>>();
            foreach (Pending pending in recipes)
            {
                string product = pending.Doc.Outputs[0].Target.ExtId;
                if (!byProduct.TryGetValue(product, out List<Pending> list)) byProduct[product] = list = new List<Pending>();
                list.Add(pending);
            }
            foreach (KeyValuePair<string, List<Pending>> entry in byProduct)
            {
                entry.Value.Sort((a, b) => string.CompareOrdinal(a.Signature, b.Signature));
                for (int i = 0; i < entry.Value.Count; i++)
                {
                    Pending pending = entry.Value[i];
                    pending.Doc.ExtId = i == 0 ? entry.Key : entry.Key + "_" + Core.Text.ExtId.Fingerprint(pending.Signature);
                    kit.Dataset.Add(pending.Doc);
                }
            }
        }
    }
}
