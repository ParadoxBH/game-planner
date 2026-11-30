using System.Collections;
using System.Collections.Generic;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Um item por ObjectID com nome traduzido (Items/&lt;id&gt;). Fora ficam inimigos e objetos de cenário
    /// (Creature, NonObtainable), variações além da 0 e o que o jogo não nomeia (objetos internos).
    ///
    /// Atributos: tipo, nível, empilhável, valor de venda, efeitos ao comer (eat_*) e, nos ingredientes, os
    /// efeitos quando cozido (cooked_*) e os dados da fórmula da panela. O mesmo vai para kit.Cooking.
    /// </summary>
    internal static class ItemMiner
    {
        public static IEnumerator Mine(MiningKit kit)
        {
            var cookedFoods = new List<(ObjectID food, CookedFoodAuthoring authoring)>();
            ConditionsTable conditions = null;
            try { conditions = ConditionsTable.GetTable(); }
            catch (System.Exception e) { kit.Dataset.Warn("Tabela de efeitos indisponível: " + e.Message); }

            int skippedUnnamed = 0, skippedVariations = 0;
            foreach (IEntityMonoBehaviourData data in MiningKit.Prefabs())
            {
                if (kit.ShouldYield()) yield return null;

                ObjectInfo info = data.ObjectInfo;
                if (info.objectType == ObjectType.Creature || info.objectType == ObjectType.NonObtainable) continue;
                if (info.variation != 0) { skippedVariations++; continue; }

                string id = MiningKit.IdOf(info.objectID);
                if (id == null || kit.ItemIds.ContainsKey(info.objectID)) continue;

                string name = CkNames.Item(info.objectID);
                if (name == null)
                {
                    // Versões rara e épica das comidas não têm termo próprio: LinkCookedFoods dá o nome da comida base.
                    if (data.GameObject.GetComponent<CookedFoodAuthoring>() == null) { skippedUnnamed++; continue; }
                    name = CkNames.Humanize(id);
                }

                var doc = new ItemDoc
                {
                    ExtId = id,
                    Name = name,
                    Description = CkNames.ItemDescription(info.objectID),
                    RarityCode = MiningKit.RarityCode(info.rarity),
                    // ObjectInfo.level vem zerado: o nível real sai da área do item (AreaLevelAuthoring) + raridade.
                    Level = ItemStats.Level(data.GameObject),
                };

                doc.Attributes["object_id"] = (int)info.objectID;
                doc.Attributes["object_type"] = ExtId.SnakeCase(info.objectType.ToString());
                doc.Attributes["stackable"] = info.isStackable;

                kit.Categories.ApplyGame(doc, info.objectID);
                doc.IconImage = kit.Icons.Collect(info.icon != null ? info.icon : info.smallIcon);

                var go = data.GameObject;
                if (go.GetComponent<CraftingAuthoring>() is CraftingAuthoring crafting && crafting.canCraftObjects != null && crafting.canCraftObjects.Count > 0)
                    kit.Categories.Apply(doc, CkCategories.CraftingStation);
                ItemStats.Apply(kit, doc, info, go, conditions);

                var consumed = go.GetComponent<GivesConditionsWhenConsumedAuthoring>();
                var ingredient = go.GetComponent<CookingIngredientAuthoring>();
                var cooked = go.GetComponent<CookedFoodAuthoring>();

                CookingIngredient cookingEntry = null;
                if (ingredient != null)
                {
                    kit.Categories.Apply(doc, CkCategories.CookingIngredient);
                    bool golden = info.objectID.IsGoldenPlant();
                    if (golden) kit.Categories.Apply(doc, CkCategories.GoldenIngredient);

                    cookingEntry = new CookingIngredient
                    {
                        Id = id,
                        ObjectId = (int)info.objectID,
                        Type = ExtId.SnakeCase(ingredient.ingredientType.ToString()),
                        CooksInto = MiningKit.IdOf(ingredient.turnsIntoFood),
                        AlwaysPrimary = CookedFoodCD.IngredientShouldBePrimary(info.objectID),
                        Obsolete = CookedFoodCD.IsIngredientObsolete(info.objectID),
                    };
                    doc.Attributes["ingredient_type"] = cookingEntry.Type;
                    if (cookingEntry.CooksInto != null) doc.Attributes["cooks_into"] = cookingEntry.CooksInto;
                    doc.Attributes["cooking_always_primary"] = cookingEntry.AlwaysPrimary;
                    kit.Cooking.Ingredients.Add(cookingEntry);
                }

                if (consumed != null && consumed.Values != null)
                {
                    foreach (ConditionDataContainer value in ItemStats.Consumed(consumed, info, go, conditions))
                    {
                        AddCondition(kit, doc, conditions, "eat_", "Ao comer", value.conditionData);
                        if (cookingEntry != null)
                        {
                            AddCondition(kit, doc, conditions, "cooked_", "Cozido", value.conditionDataWhenCooked);
                            cookingEntry.Effects.Add(new CookingEffect(value.conditionData, value.conditionDataWhenCooked));
                        }
                    }
                }

                if (cooked != null)
                {
                    kit.Categories.Apply(doc, CkCategories.CookedFood);
                    cookedFoods.Add((info.objectID, cooked));
                }

                if (kit.Dataset.Add(doc)) kit.ItemIds[info.objectID] = id;
            }

            LinkCookedFoods(kit, cookedFoods);
            ItemStats.DefineAttributes(kit);
            AddConditionInfo(kit, conditions);

            if (skippedUnnamed > 0) kit.Dataset.Warn(skippedUnnamed + " objetos sem nome traduzido ficaram de fora (internos do jogo)");
            if (skippedVariations > 0) kit.Dataset.Warn(skippedVariations + " variações além da 0 ficaram de fora");
            kit.Icons.ResetYieldCounter();
        }

        /// <summary>Versões rara e épica de cada comida viram variante da comida comum.</summary>
        private static void LinkCookedFoods(MiningKit kit, List<(ObjectID food, CookedFoodAuthoring authoring)> foods)
        {
            var byId = new Dictionary<string, ItemDoc>();
            foreach (ItemDoc item in kit.Dataset.Items) byId[item.ExtId] = item;

            // As versões rara/épica também têm CookedFoodAuthoring, às vezes apontando para si mesmas
            // (CookedSaladEpic.epicVersion = CookedSaladEpic). Base é só quem não é versão de nenhuma outra.
            var versions = new HashSet<ObjectID>();
            foreach (var (food, authoring) in foods)
            {
                if (authoring.rareVersion != food) versions.Add(authoring.rareVersion);
                if (authoring.epicVersion != food) versions.Add(authoring.epicVersion);
            }

            foreach (var (food, authoring) in foods)
            {
                if (versions.Contains(food)) continue;
                string baseId = MiningKit.IdOf(food);
                string rare = authoring.rareVersion != food ? MiningKit.IdOf(authoring.rareVersion) : null;
                string epic = authoring.epicVersion != food ? MiningKit.IdOf(authoring.epicVersion) : null;
                if (rare == null && epic == null) continue;

                kit.Cooking.Foods.Add(new CookedFood { Id = baseId, ObjectId = (int)food, Rare = rare, Epic = epic });
                byId.TryGetValue(baseId, out ItemDoc baseDoc);
                MarkVariant(byId, rare, baseDoc, Rarity.Rare, "Raro");
                MarkVariant(byId, epic, baseDoc, Rarity.Epic, "Épico");
            }
        }

        /// <summary>
        /// Liga a versão rara/épica à comida base. O nome no jogo é montado na hora (adjetivo + substantivo dos
        /// ingredientes), então a versão sem termo próprio vira "&lt;comida base&gt; (Raro)".
        /// </summary>
        private static void MarkVariant(Dictionary<string, ItemDoc> byId, string variantId, ItemDoc baseDoc, Rarity rarity, string fallback)
        {
            if (variantId == null || baseDoc == null || !byId.TryGetValue(variantId, out ItemDoc doc)) return;
            doc.VariantOf = baseDoc.ExtId;
            if (doc.Name == CkNames.Humanize(variantId))
                doc.Name = baseDoc.Name + " (" + (CkNames.Rarity(rarity) ?? fallback) + ")";
            if (doc.Description == null) doc.Description = baseDoc.Description;
        }

        private static void AddCondition(MiningKit kit, ItemDoc doc, ConditionsTable table, string prefix, string group, ConditionData data)
        {
            if (data.conditionID == ConditionID.None) return;
            string key = prefix + ExtId.SnakeCase(data.conditionID.ToString());
            doc.Attributes[key] = CkConditions.Display(data.conditionID, data.value);
            bool timed = HasDuration(data);
            if (timed) doc.Attributes[key + "_duration"] = data.duration;

            kit.Cooking.UsedConditions.Add(data.conditionID);
            string label = CkConditions.Label(data.conditionID);
            kit.Dataset.Define(new AttributeDefinitionDoc(key, label, group, 100 + (int)data.conditionID));
            if (timed)
                kit.Dataset.Define(new AttributeDefinitionDoc(key + "_duration", label + " (duração)", group, 100 + (int)data.conditionID, "s"));
        }

        /// <summary>Efeito com duração: efeito permanente vem com duração infinita (ou NaN), que o JSON não aceita.</summary>
        public static bool HasDuration(ConditionData data) =>
            data.duration > 0 && !float.IsInfinity(data.duration) && !float.IsNaN(data.duration);

        /// <summary>Efeitos citados pelos itens: se são permanentes (a raridade da comida não multiplica) e o texto.</summary>
        private static void AddConditionInfo(MiningKit kit, ConditionsTable table)
        {
            foreach (ConditionID id in kit.Cooking.UsedConditions)
            {
                var entry = new CookingCondition { Id = ExtId.SnakeCase(id.ToString()), Label = CkConditions.Label(id), Decimal = CkConditions.IsDecimal(id) };
                if (table != null)
                {
                    try
                    {
                        ConditionInfo info = table.GetConditionInfo(id);
                        entry.Permanent = info.isPermanent;
                        entry.Negative = info.isNegative;
                    }
                    catch (System.Exception e)
                    {
                        kit.Dataset.Warn("Efeito " + id + " sem informação: " + e.Message);
                    }
                }
                kit.Cooking.Conditions.Add(entry);
            }
        }
    }
}
