using System.Collections;
using System.Collections.Generic;
using GamePlanner.Core.Model;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Uma loja por mercador (MerchantAuthoring na criatura). Os itens são separados em categorias pelo requisito
    /// que o jogo pede para o item aparecer (estátua de chefe ativada, Núcleo ativado...). O preço é o de compra
    /// do item (BaseBuyPrice, mesma fórmula do jogo), em Moedas Ancestrais, pelo pacote de "amount" unidades.
    /// </summary>
    internal static class ShopMiner
    {
        private static readonly Dictionary<MerchantItemRequirement, (string Code, string Name)> Requirements =
            new Dictionary<MerchantItemRequirement, (string, string)>
            {
                { MerchantItemRequirement.None, ("always", "À venda") },
                { MerchantItemRequirement.LarvaBossStatueActivated, ("larva_boss_statue", "Depois de ativar a estátua de Ghorm") },
                { MerchantItemRequirement.HiveBossStatueActivated, ("hive_boss_statue", "Depois de ativar a estátua da Mãe da Colmeia") },
                { MerchantItemRequirement.CoreActivated, ("core_activated", "Depois de ativar o Núcleo") },
                { MerchantItemRequirement.CoreBossDefeated, ("core_boss_defeated", "Depois de derrotar o chefe do Núcleo") },
            };

        public static IEnumerator Mine(MiningKit kit)
        {
            var prices = new Dictionary<string, ItemDoc>();
            foreach (ItemDoc item in kit.Dataset.Items) prices[item.ExtId] = item;
            Reference coin = Reference.Item(MiningKit.IdOf(MiningKit.Currency));
            int missingPrice = 0;

            foreach (IEntityMonoBehaviourData data in MiningKit.Prefabs())
            {
                if (kit.ShouldYield()) yield return null;
                if (data.ObjectInfo.variation != 0) continue;
                var merchant = data.GameObject.GetComponent<MerchantAuthoring>();
                if (merchant == null || merchant.items == null || merchant.items.Count == 0) continue;

                string npc = MiningKit.IdOf(data.ObjectInfo.objectID);
                if (npc == null) continue;
                string npcName = CkNames.Item(data.ObjectInfo.objectID) ?? CkNames.Humanize(npc);

                var shop = new ShopDoc { ExtId = "shop_" + npc, Name = npcName, Npc = kit.Dataset.Contains("entities", npc) ? npc : null };
                var categories = new Dictionary<MerchantItemRequirement, ShopCategoryDoc>();

                foreach (MerchantItemInfo entry in merchant.items)
                {
                    Reference target = kit.Item(entry.objectID);
                    if (target == null) continue;

                    if (!categories.TryGetValue(entry.requirementToBeAvailable, out ShopCategoryDoc category))
                    {
                        Requirements.TryGetValue(entry.requirementToBeAvailable, out var requirement);
                        string code = requirement.Code ?? Core.Text.ExtId.SnakeCase(entry.requirementToBeAvailable.ToString());
                        category = new ShopCategoryDoc
                        {
                            ExtId = shop.ExtId + "_" + code,
                            Name = requirement.Name ?? CkNames.Humanize(entry.requirementToBeAvailable.ToString()),
                            Shop = shop.ExtId,
                        };
                        categories[entry.requirementToBeAvailable] = category;
                        shop.Categories.Add(category.ExtId);
                    }

                    var item = new ShopItem(target);
                    if (prices.TryGetValue(target.ExtId, out ItemDoc doc) && doc.BaseBuyPrice != null)
                    {
                        item.Price = doc.BaseBuyPrice;
                        item.Currency = coin;
                    }
                    else missingPrice++;
                    if (entry.amount > 1) item.Quantity = entry.amount;
                    category.Items.Add(item);
                }

                if (categories.Count == 0) continue;
                kit.Dataset.Add(shop);
                foreach (ShopCategoryDoc category in categories.Values) kit.Dataset.Add(category);
            }

            if (missingPrice > 0) kit.Dataset.Warn(missingPrice + " itens de mercador sem preço calculado (lendário, não vendável ou comida)");
        }
    }
}
