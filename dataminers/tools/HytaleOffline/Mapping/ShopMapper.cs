using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Hytale.Source;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>
    /// Lojas de troca (Server/BarterShops). O NPC que atende é o papel cuja interação tem
    /// {"Type": "OpenBarterShop", "Shop": id}. Os TradeSlots "Fixed" estão sempre à venda e vão numa categoria só;
    /// cada "Pool" sorteia SlotCount ofertas a cada reposição e vira uma categoria, com a regra na descrição.
    /// </summary>
    public sealed class ShopMapper
    {
        private readonly HytaleContext _context;

        public ShopMapper(HytaleContext context) { _context = context; }

        public void AddShops()
        {
            Dictionary<string, List<string>> keepers = Keepers();
            foreach (string id in _context.Assets.BarterShops.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                JsonObject shop = _context.Assets.BarterShops.Get(id);
                List<string> npcs = keepers.TryGetValue(id, out List<string> found) ? found : new List<string>();
                foreach (string keeper in npcs) _context.Npc(keeper);
                // O papel com o id da loja, se houver: a API guarda um NPC só (o Klops tem também o andarilho).
                string npc = npcs.Contains(id) ? id : npcs.FirstOrDefault();
                if (npc == null) _context.Dataset.Warn("Loja sem NPC que a abra: " + id);

                string extId = ExtId.Sanitize("shop." + id);
                double days = Json.Num(Json.Obj(shop, "RefreshInterval"), "Days") ?? 0;
                string reset = days == 1 ? "daily" : null;
                _context.Dataset.Add(new ShopDoc
                {
                    ExtId = extId,
                    Name = _context.Lang.Get(Json.Str(shop, "DisplayNameKey")) ?? Names.Humanize(id),
                    Summary = id,
                    Description = Restock(days, Json.Num(shop, "RestockHour")),
                    Npc = npc == null ? null : ExtId.Sanitize(_context.CanonicalNpc(npc)),
                    ResetType = reset,
                });

                var always = new ShopCategoryDoc { ExtId = extId + ".fixed", Name = "Sempre à venda", Shop = extId, ResetType = reset };
                int pool = 0;
                foreach (JsonObject slot in Json.Arr(shop, "TradeSlots").OfType<JsonObject>())
                {
                    if (Json.Obj(slot, "Trade") is JsonObject trade)
                    {
                        AddOffer(always, trade, id);
                        continue;
                    }
                    List<JsonObject> trades = Json.Arr(slot, "Trades").OfType<JsonObject>().ToList();
                    if (trades.Count == 0) continue;
                    pool++;
                    int count = Math.Min(trades.Count, (int)(Json.Num(slot, "SlotCount") ?? 1));
                    var offers = new ShopCategoryDoc
                    {
                        ExtId = extId + ".pool" + pool,
                        Name = "Oferta rotativa " + pool,
                        Shop = extId,
                        ResetType = reset,
                        Description = $"A cada reposição aparecem {count} destas {trades.Count} ofertas. Peso no sorteio: " +
                                      string.Join(", ", trades.Select(t => $"{OutputName(t)} {Weight(t):0.#}")) + ".",
                    };
                    foreach (JsonObject offer in trades) AddOffer(offers, offer, id);
                    if (offers.Items.Count > 0) _context.Dataset.Add(offers);
                }
                if (always.Items.Count > 0) _context.Dataset.Add(always);
            }
        }

        private static string Restock(double days, double? hour)
        {
            if (days <= 0) return null;
            string every = days == 1 ? "todo dia de jogo" : $"a cada {days:0.#} dias de jogo";
            return "Repõe o estoque " + every + (hour is double h ? $", às {h:0}h." : ".");
        }

        private static double Weight(JsonObject trade) => Json.Num(trade, "Weight") ?? 1;

        private string OutputName(JsonObject trade)
        {
            string item = Json.Str(Json.Obj(trade, "Output"), "ItemId") ?? "?";
            return _context.Assets.ItemName(item) ?? Names.Humanize(item);
        }

        private void AddOffer(ShopCategoryDoc category, JsonObject trade, string shop)
        {
            JsonObject output = Json.Obj(trade, "Output");
            if (Json.Str(output, "ItemId") is not string itemId) return;
            List<JsonObject> inputs = Json.Arr(trade, "Input").OfType<JsonObject>().Where(i => Json.Str(i, "ItemId") != null).ToList();
            if (inputs.Count != 1) _context.Dataset.Warn($"Oferta de {shop} com {inputs.Count} pagamentos ({itemId}); a API só guarda um");
            JsonObject price = inputs.FirstOrDefault();
            double quantity = Json.Num(output, "Quantity") ?? 1;
            category.Items.Add(new ShopItem(_context.Item(itemId),
                price == null ? null : Json.Num(price, "Quantity") ?? 1,
                price == null ? null : _context.Item(Json.Str(price, "ItemId")))
            {
                Quantity = quantity > 1 ? quantity : null,
                PurchaseLimit = Stock(trade["Stock"]),
            });
        }

        /// <summary>Estoque: número ou sorteio [mín, máx]; vale o mínimo, que é o garantido.</summary>
        private static int? Stock(JsonNode stock)
        {
            JsonNode value = stock is JsonArray { Count: > 0 } range ? range[0] : stock;
            return value is JsonValue v && v.TryGetValue(out double n) && n >= 1 ? (int)n : null;
        }

        /// <summary>Loja -> papéis que a abrem.</summary>
        private Dictionary<string, List<string>> Keepers()
        {
            var keepers = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (string role in _context.Assets.NpcRoles.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                if (_context.Assets.NpcRoles.SubFolder(role).StartsWith("_", StringComparison.Ordinal)) continue;
                foreach (JsonObject action in Json.ObjectsWith(_context.Assets.NpcRoles.Get(role), "Shop"))
                {
                    if (Json.Str(action, "Type") != "OpenBarterShop") continue;
                    string shop = Json.Str(action, "Shop");
                    if (!keepers.TryGetValue(shop, out List<string> list)) keepers[shop] = list = new List<string>();
                    if (!list.Contains(role)) list.Add(role);
                }
            }
            return keepers;
        }
    }
}
