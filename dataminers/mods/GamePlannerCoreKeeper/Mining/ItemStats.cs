using System.Collections.Generic;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using Unity.Mathematics;
using UnityEngine;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Nível, atributos de combate e preço dos itens, calculados como o jogo calcula ao converter os prefabs
    /// para ECS (LevelEntitiesBufferConverter, GivesConditionsWhenConsumedConverter, InventoryUtility.GetCoinValue).
    /// O valor final do jogo só existe no ECS com um mundo aberto; aqui as mesmas funções rodam sobre o authoring,
    /// então dá para minerar no menu. Tudo no nível base do item (sem melhoria na bigorna).
    ///
    /// A semente dos sorteios (variação de ±5% no dano, ±10% nos efeitos e no preço) é a do jogo: ObjectID + 1
    /// nos atributos, ObjectID no preço.
    /// </summary>
    internal static class ItemStats
    {
        /// <summary>Nível base: área do item + raridade (LevelScaling). Null quando o item não tem nível.</summary>
        public static int? Level(GameObject go)
        {
            var area = go.GetComponent<AreaLevelAuthoring>();
            if (area == null) return null;
            int level = area.CalculateLevel();
            return level > 0 ? level : (int?)null;
        }

        public static void Apply(MiningKit kit, ItemDoc doc, ObjectInfo info, GameObject go, ConditionsTable conditions)
        {
            int level = doc.Level ?? 0;
            uint seed = (uint)(info.objectID + 1);

            var weapon = go.GetComponent<WeaponDamageAuthoring>();
            if (weapon != null)
            {
                float cooldown = weapon.ComputeCooldown();
                doc.Attributes["weapon_damage"] = weapon.LevelToDamage(level, seed, cooldown);
                if (cooldown > 0)
                {
                    doc.Attributes["attack_cooldown"] = math.round(cooldown * 100f) / 100.0;
                    doc.Attributes["attacks_per_second"] = math.round(100f / cooldown) / 100.0;
                }
            }

            var equipped = go.GetComponent<GivesConditionsWhenEquippedAuthoring>();
            if (equipped != null && equipped.givesConditionsWhenEquipped != null && conditions != null)
            {
                // Cópia: a função do jogo altera a lista recebida.
                var list = new List<EquipmentCondition>(equipped.givesConditionsWhenEquipped);
                list = ConditionExtensions.LevelToEquipmentConditionValues(list, new List<ConditionData>(), level, seed,
                    equipped.givesConditionsWhenHeldInHand, equipped.isArmor, isEnemy: false, conditions);
                foreach (EquipmentCondition condition in list)
                {
                    if (condition.id == ConditionID.None || condition.value == 0) continue;
                    string key = "equip_" + ExtId.SnakeCase(condition.id.ToString());
                    doc.Attributes[key] = CkConditions.Display(condition.id, condition.value);
                    string label = CkConditions.Label(condition.id);
                    kit.Dataset.Define(new AttributeDefinitionDoc(key, label, "Ao equipar", 50 + (int)condition.id));
                }
            }

            var durability = go.GetComponent<DurabilityAuthoring>();
            if (durability != null && durability.maxDurability > 0) doc.Attributes["durability"] = durability.maxDurability;

            var mana = go.GetComponent<ConsumesManaAuthoring>();
            if (mana != null) doc.Attributes["mana_cost"] = mana.ComputeManaCostFromLevel(level);

            var bag = go.GetComponent<ExtraInventorySizeAuthoring>();
            if (bag != null)
            {
                int slots = bag.sameSizeForAllLevels.hasValue ? bag.sameSizeForAllLevels.value : ExtraInventorySizeAuthoring.GetSizeFromLevel(level);
                if (slots > 0) doc.Attributes["inventory_slots"] = slots;
            }

            Price(kit, doc, info, go);
        }

        /// <summary>
        /// Efeitos ao comer já no nível do item. Comida com AreaLevelAuthoring tem o valor recalculado pelo nível
        /// (a lista do authoring traz só o multiplicador); sem área, valem os números do authoring.
        /// </summary>
        public static List<ConditionDataContainer> Consumed(GivesConditionsWhenConsumedAuthoring consumed, ObjectInfo info, GameObject go,
            ConditionsTable conditions)
        {
            var list = new List<ConditionDataContainer>(consumed.Values);
            var area = go.GetComponent<AreaLevelAuthoring>();
            if (area == null || conditions == null) return list;
            return ConditionExtensions.LevelToConsumedConditionValues(list, area.CalculateLevel(), (uint)(info.objectID + 1), conditions);
        }

        /// <summary>
        /// Preço de venda e de compra (mercador), como InventoryUtility.GetCoinValue no nível base. Sem valor fixo
        /// (sellValue &lt; 0), o jogo parte da raridade e soma os ingredientes da receita. Lendário e
        /// CantBeSold não se vendem. Comida cozida depende dos ingredientes e fica sem preço.
        /// </summary>
        private static void Price(MiningKit kit, ItemDoc doc, ObjectInfo info, GameObject go)
        {
            if (info.rarity == Rarity.Legendary || go.GetComponent<CantBeSoldAuthoring>() != null) return;
            if (info.sellValue == 0) return;

            int value = info.sellValue;
            if (value < 0)
            {
                if (go.GetComponent<CookedFoodAuthoring>() != null) return;
                value = RaritySellValue(info.rarity);
                int fromRecipe = 0;
                if (info.requiredObjectsToCraft != null)
                    foreach (CraftingObject input in info.requiredObjectsToCraft)
                    {
                        ObjectInfo inputInfo = PugDatabase.GetObjectInfo(input.objectID);
                        if (inputInfo != null && inputInfo.sellValue != 0) fromRecipe += RaritySellValue(inputInfo.rarity) * input.amount;
                    }
                if (fromRecipe > 0) value = (int)math.round(math.max(1f, value * 0.3f) + fromRecipe);
                float deviation = Unity.Mathematics.Random.CreateFromIndex((uint)info.objectID).NextFloat(-0.1f, 0.1f);
                value = math.max(1, value + (int)math.round(value * deviation));
            }

            doc.BaseSellPrice = value;
            doc.BaseBuyPrice = (int)math.round(math.max(1, value) * 5f * info.buyValueMultiplier);
            doc.Currency = Reference.Item(MiningKit.IdOf(MiningKit.Currency));
        }

        private static int RaritySellValue(Rarity rarity) => 1 + math.max(0, (int)rarity) * 5;

        public static void DefineAttributes(MiningKit kit)
        {
            kit.Dataset.Define(new AttributeDefinitionDoc("weapon_damage", "Dano", "Combate", 1));
            kit.Dataset.Define(new AttributeDefinitionDoc("attacks_per_second", "Ataques por segundo", "Combate", 2));
            kit.Dataset.Define(new AttributeDefinitionDoc("attack_cooldown", "Recarga do ataque", "Combate", 3, "s"));
            kit.Dataset.Define(new AttributeDefinitionDoc("mana_cost", "Custo de mana", "Combate", 4));
            kit.Dataset.Define(new AttributeDefinitionDoc("durability", "Durabilidade", "Geral", 10));
            kit.Dataset.Define(new AttributeDefinitionDoc("inventory_slots", "Espaços extras no inventário", "Geral", 11));
        }
    }
}
