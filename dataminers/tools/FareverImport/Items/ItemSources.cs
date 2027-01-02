using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Farever.Creatures;
using GamePlanner.Farever.Mapping;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Items
{
    /// <summary>
    /// De onde vêm os itens além das criaturas e das profissões: baús e atividades (casados com os pontos do mapa pela posição),
    /// recursos, lojas e caches. O que não é ligação com outro conteúdo (sorteio, conquista, conversa) vai escrito no
    /// atributo "Como obter".
    /// </summary>
    public sealed class ItemSources
    {
        /// <summary>Distância máxima, no mapa do site, entre o ponto e o registro do jogo.</summary>
        private const double Near = 4;

        /// <summary>releaseStatus do que só existe na versão de prévia: os vendedores de teste.</summary>
        private const int PreviewOnly = 2;

        /// <summary>Acima disso, a lista de quem dá o item na conversa vira só a contagem.</summary>
        private const int ManyTalkers = 5;

        private static readonly AttributeDefinitionDoc Obtained = new AttributeDefinitionDoc("obtained", "Como obter", "Obtenção", 0);

        private readonly GameData _data;
        private readonly Levels _levels;
        private readonly SiteContent _site;
        private readonly MinedDataset _dataset;
        private readonly CreatureDatasetBuilder _creatures;
        private readonly LootTables _loot;
        private readonly GameText _text;
        private readonly Dictionary<string, JsonElement> _items;
        private readonly Dictionary<string, JsonElement> _zones;
        private readonly Dictionary<string, JsonElement> _factions;

        public ItemSources(GameData data, Levels levels, SiteContent site, MinedDataset dataset, CreatureDatasetBuilder creatures)
        {
            _data = data;
            _levels = levels;
            _site = site;
            _dataset = dataset;
            _creatures = creatures;
            _loot = new LootTables(data);
            _text = new GameText(data);
            _items = data.Lines("item");
            _zones = data.Lines("zone");
            _factions = data.Lines("faction");
        }

        // ------------------------------------------------------------------ baús, atividades e recursos

        public void AddRewards()
        {
            int factionForced = 1 << Array.IndexOf(_data.FlagNames("activity@props", "flags"), "FactionLootForced");
            List<Levels.Placed> givers = _levels.All.Where(placed => placed.World && (placed.Type == "activity" || placed.Type == "element") && Gives(placed)).ToList();
            var unmatched = new List<string>();
            foreach (SpawnPointDoc point in _site.Rewards)
            {
                if (Nearest(point, givers) is not { } giver)
                {
                    unmatched.Add(point.Name ?? point.ExtId);
                    continue;
                }
                int level = giver.Props.Get("props")?.Int("level") is > 0 and int own ? own : ZoneLevel(giver.Props.Text("zoneBaked"));
                Dictionary<(string Item, string Condition), LootChance> loot = _loot.Of(Prop(giver, "lootTable")?.GetString(), level);
                foreach (JsonElement row in Prop(giver, "lootItems") is { ValueKind: JsonValueKind.Array } rows ? rows.EnumerateArray() : default)
                {
                    double rate = Math.Min(1, row.Number("dropRate") ?? 1);
                    int amount = Math.Max(1, row.Int("quantity"));
                    if (row.Text("item") is { } item) loot[(item, null)] = new LootChance(rate, amount, amount);
                    foreach ((var key, LootChance nested) in _loot.Of(row.Text("lootTable"), level))
                        loot.TryAdd(key, new LootChance(rate * nested.Chance, nested.Min, nested.Max));
                }
                if (giver.Type == "activity")
                    _loot.AddActivityGear(Prop(giver, "faction")?.GetString(), (giver.Props.Get("props")?.Int("flags") & factionForced) != 0, loot);
                _creatures.WriteDrops(point.Drops, loot);
                _dataset.Add(point);
            }
            if (unmatched.Count > 0) _dataset.Warn(unmatched.Count + " baús e atividades sem par nas fases do jogo: " + string.Join(", ", unmatched.Take(5)) + (unmatched.Count > 5 ? "..." : ""));

            foreach ((string extId, string table) in MarkerCatalog.Gatherables)
            {
                EntityDoc entity = _site.Entities.FirstOrDefault(each => each.ExtId == extId);
                if (entity == null) continue;
                _creatures.WriteDrops(entity.Drops, _loot.Of(table, 1));
                _dataset.Add(entity);
            }
        }

        private bool Gives(Levels.Placed placed) =>
            Prop(placed, "lootTable") != null || Prop(placed, "lootItems") is { ValueKind: JsonValueKind.Array } rows && rows.GetArrayLength() > 0;

        /// <summary>Campo do registro ou, sem ele, do prefab.</summary>
        private JsonElement? Prop(Levels.Placed placed, string field) =>
            placed.Props.Get("props")?.Get(field) ?? _levels.Prefab(placed)?.Get("props")?.Get(field);

        private static Levels.Placed? Nearest(SpawnPointDoc point, List<Levels.Placed> placed)
        {
            string[] position = point.Position.Substring(point.Position.IndexOf('(') + 1).TrimEnd(')').Split(' ', StringSplitOptions.RemoveEmptyEntries);
            double x = double.Parse(position[0], System.Globalization.CultureInfo.InvariantCulture);
            double y = double.Parse(position[1], System.Globalization.CultureInfo.InvariantCulture);
            double Distance(Levels.Placed each) => Math.Sqrt((each.X - x) * (each.X - x) + (each.Y - y) * (each.Y - y));
            List<Levels.Placed> near = placed.Where(each => Math.Abs(each.X - x) < Near && Distance(each) < Near).OrderBy(Distance).ToList();
            return near.Count == 0 ? null : near[0];
        }

        private int ZoneLevel(string zone)
        {
            for (; zone != null && _zones.TryGetValue(zone, out JsonElement line); zone = line.Text("parent"))
                if (line.Int("level") > 0) return line.Int("level");
            return 1;
        }

        // ------------------------------------------------------------------ lojas

        private readonly record struct Offer(string Section, ShopItem Item);

        /// <summary>
        /// Uma loja por vendedor. As seções são as exigências (reputação, segunda moeda) e, para o que só parte das cidades
        /// vende, essas cidades. Vendedor da versão de prévia fica de fora.
        /// </summary>
        public void AddShops()
        {
            var offers = new Dictionary<string, List<(string Place, Offer Offer)>>();
            var npcs = new Dictionary<string, string>();
            foreach (Levels.Placed placed in _levels.All.Where(placed => placed.World && placed.Type == "element"))
            {
                if (Prop(placed, "releaseStatus") is { ValueKind: JsonValueKind.Number } status && status.GetDouble() == PreviewOnly) continue;
                if (Prop(placed, "shop") is not { ValueKind: JsonValueKind.Array } rows || rows.GetArrayLength() == 0) continue;
                SpawnPointDoc point = _site.Merchants.FirstOrDefault(each => Nearest(each, new List<Levels.Placed> { placed }) != null);
                string npc = point?.Occupants.Select(occupant => occupant.Target.ExtId).FirstOrDefault(MarkerCatalog.Merchants.Contains);
                string name = GameText.Name(placed.Props) ?? (_levels.Prefab(placed) is { } prefab ? GameText.Name(prefab) : null)
                    ?? _site.Entities.FirstOrDefault(entity => entity.ExtId == npc)?.Name;
                if (name == null)
                {
                    _dataset.Warn("Vendedor sem nome nem ponto no mapa: " + placed.Props.Text("id"));
                    continue;
                }
                if (npc != null) npcs[name] = npc;
                if (!offers.TryGetValue(name, out List<(string, Offer)> list)) offers[name] = list = new List<(string, Offer)>();
                string place = placed.Props.Text("zoneBaked") is { } zone && _zones.TryGetValue(zone, out JsonElement line) ? GameText.Name(line) : null;
                foreach (JsonElement row in rows.EnumerateArray())
                    foreach (Offer offer in Offers(row)) list.Add((place ?? "", offer));
            }

            foreach ((string name, List<(string Place, Offer Offer)> all) in offers)
            {
                string shopId = "shop." + FareverDatasetBuilder.Slug(name);
                if (_site.Shops.Contains(shopId)) continue;
                int cities = all.Select(row => row.Place).Distinct().Count();
                Dictionary<string, string> places = all.GroupBy(row => Key(row.Offer)).ToDictionary(same => same.Key, same =>
                {
                    List<string> where = same.Select(row => row.Place).Distinct().ToList();
                    return where.Count == cities ? null : string.Join(", ", where.OrderBy(place => place, StringComparer.Ordinal));
                });
                var shop = new ShopDoc { ExtId = shopId, Name = name, Npc = npcs.GetValueOrDefault(name) };
                foreach (var section in all.GroupBy(row => string.Join(" · ", new[] { places[Key(row.Offer)], row.Offer.Section }.Where(part => !string.IsNullOrEmpty(part)))))
                {
                    string title = section.Key.Length == 0 ? "À venda" : section.Key;
                    var category = new ShopCategoryDoc { ExtId = shopId + "." + FareverDatasetBuilder.Slug(title), Name = title, Shop = shopId };
                    category.Items.AddRange(section.GroupBy(row => Key(row.Offer)).Select(same => same.First().Offer.Item));
                    shop.Categories.Add(category.ExtId);
                    _dataset.Add(category);
                }
                _dataset.Add(shop);
            }
        }

        private static string Key(Offer offer) =>
            offer.Section + "/" + offer.Item.Target.ExtId + "/" + offer.Item.Quantity + "/" + offer.Item.Price + "/" + offer.Item.Currency?.ExtId;

        private IEnumerable<Offer> Offers(JsonElement row)
        {
            List<JsonElement> cost = row.Items("cost").Where(price => price.Text("kind") != null).ToList();
            var section = new List<string>();
            if (row.Get("conds")?.Get("reputation") is { } reputation) section.Add("Reputação " + reputation.Int("level") + ": " + Faction(reputation.Text("faction")));
            // A oferta do site tem uma moeda só: as demais vão no nome da seção.
            section.AddRange(cost.Skip(1).Select(price => "Mais " + price.Int("amount") + " " + ItemName(price.Text("kind"))));
            bool drawn = row.Text("item") == null;
            if (drawn) section.Add("Sorteia um destes");
            IEnumerable<string> sold = drawn ? _loot.Of(row.Text("lootTable"), 1).Keys.Select(key => key.Item) : new[] { row.Text("item") };
            foreach (string item in sold.Where(_items.ContainsKey))
            {
                // Sem custo próprio, o jogo cobra o valor do item em ouro (ent.Element.getCost).
                int gold = _items[item].Int("sellPrice") * Math.Max(1, row.Int("amount"));
                ShopItem offer = cost.Count > 0 ? new ShopItem(Item(item), cost[0].Int("amount"), Item(cost[0].Text("kind")))
                    : gold > 0 ? new ShopItem(Item(item), gold, Item("Gold")) : new ShopItem(Item(item));
                if (row.Int("amount") > 1) offer.Quantity = row.Int("amount");
                yield return new Offer(string.Join(" · ", section), offer);
            }
        }

        private static Reference Item(string id) => Reference.Item(ItemDatasetBuilder.Id(id));

        private string ItemName(string id) => _items.TryGetValue(id, out JsonElement line) ? _text.ItemText(line, "name") ?? id : id;

        private string Faction(string id) => id != null && _factions.TryGetValue(id, out JsonElement line) ? GameText.Name(line) ?? id : id;

        // ------------------------------------------------------------------ caches

        /// <summary>Item que se abre e dá outros: vira receita. Sem chance, porque o jogo oferece só alguns da lista.</summary>
        public void AddCaches()
        {
            foreach ((string id, JsonElement line) in _items)
            {
                string recipeId = "open." + ItemDatasetBuilder.Id(id);
                if (line.Get("props")?.Get("gainItem") is not { } gain || _site.Recipes.Contains(recipeId) || !_dataset.Contains("items", ItemDatasetBuilder.Id(id))) continue;
                int level = Math.Max(1, gain.Get("levelRange")?.Int("max") ?? 1);
                List<string> inside = _loot.Of(gain.Text("lootTable"), level).Keys.Select(key => key.Item).Distinct()
                    .Where(item => _dataset.Contains("items", ItemDatasetBuilder.Id(item))).ToList();
                if (inside.Count == 0) continue;
                var recipe = new RecipeDoc { ExtId = recipeId, Name = "Abrir " + ItemName(id), Inputs = { new Requirement(Item(id), 1) } };
                if (gain.Int("maxItems") is > 0 and int most) recipe.Summary = "Dá até " + most + " destes itens.";
                recipe.Outputs.AddRange(inside.Select(item => new RecipeOutput(Item(item), 1)));
                _dataset.Add(recipe);
            }
        }

        // ------------------------------------------------------------------ como obter

        /// <summary>Vale depois de todo o resto: item sem ligação nenhuma também diz isso.</summary>
        public void Describe()
        {
            var linked = new HashSet<string>(_site.Supplied);
            linked.UnionWith(_dataset.Entities.SelectMany(entity => entity.Drops).Concat(_dataset.SpawnPoints.SelectMany(point => point.Drops)).Select(drop => drop.Target.ExtId));
            linked.UnionWith(_dataset.Recipes.SelectMany(recipe => recipe.Outputs).Select(output => output.Target.ExtId));
            linked.UnionWith(_dataset.ShopCategories.SelectMany(category => category.Items).Select(item => item.Target.ExtId));

            Dictionary<string, List<string>> notes = Notes();
            if (!_site.Attributes.Contains(Obtained.Key)) _dataset.Define(Obtained);
            int unknown = 0;
            foreach (ItemDoc item in _dataset.Items)
            {
                item.Attributes.Remove(Obtained.Key);
                if (notes.TryGetValue(item.ExtId, out List<string> how)) item.Attributes[Obtained.Key] = string.Join(" · ", how.Distinct());
                else if (!linked.Contains(item.ExtId))
                {
                    item.Attributes[Obtained.Key] = "Nenhuma fonte encontrada nos dados do jogo";
                    unknown++;
                }
            }
            _dataset.Warn(unknown + " de " + _dataset.Items.Count + " itens sem nenhuma fonte nos dados do jogo");
        }

        private Dictionary<string, List<string>> Notes()
        {
            var notes = new Dictionary<string, List<string>>();
            var talkers = new Dictionary<string, SortedSet<string>>();
            void Note(string item, string how)
            {
                if (item == null || !_items.ContainsKey(item)) return;
                string extId = ItemDatasetBuilder.Id(item);
                if (!notes.TryGetValue(extId, out List<string> list)) notes[extId] = list = new List<string>();
                list.Add(how);
            }

            string[] flags = _data.FlagNames("item", "flags");
            int random = 1 << Array.IndexOf(flags, "WorldLoot"), initial = 1 << Array.IndexOf(flags, "CollectionDefault");
            foreach ((string id, JsonElement line) in _items)
            {
                if ((line.Int("flags") & initial) != 0) Note(id, "Já vem com o personagem");
                if ((line.Int("flags") & random) == 0) continue;
                Note(id, line.Text("type") == "Recipe"
                    ? "Sorteada pela Random Recipe, que sai de baús, atividades e criaturas"
                    : "Equipamento aleatório (Random Gear): sai de inimigos, baús e atividades" + (line.Int("level") > 0 ? ", em loot de nível " + line.Int("level") + " ou mais" : ""));
            }

            // As classes são criaturas do banco, com a roupa com que o personagem começa.
            Dictionary<string, JsonElement> units = _data.Lines("unit");
            foreach (string hero in new[] { "Warrior", "Rogue", "Mage", "Priest" })
                if (units.TryGetValue(hero, out JsonElement line) && line.Get("parts") is { } parts)
                    foreach (JsonElement piece in parts.Items("gear").Concat(parts.Items("weapons")))
                        Note(piece.Text("ref"), "Equipamento inicial: " + (GameText.Name(line) ?? hero));

            foreach (JsonElement achievement in _data.Rows("ach"))
                foreach (JsonElement reward in achievement.Get("reward")?.Items("items") ?? Enumerable.Empty<JsonElement>())
                    Note(reward.Text("item"), "Conquista: " + Achievement(achievement));

            foreach (Levels.Placed placed in _levels.All.Where(placed => placed.Type == "element"))
            {
                if (Prop(placed, "releaseStatus") is { ValueKind: JsonValueKind.Number } status && status.GetDouble() == PreviewOnly) continue;
                JsonElement record = placed.Props.Items("dialog").Any() || _levels.Prefab(placed) is not { } prefab ? placed.Props : prefab;
                string who = GameText.Name(placed.Props) ?? (_levels.Prefab(placed) is { } source ? GameText.Name(source) : null);
                foreach (string item in record.Items("dialog").SelectMany(Rewards).Where(item => item != null))
                {
                    if (!talkers.TryGetValue(item, out SortedSet<string> names)) talkers[item] = names = new SortedSet<string>(StringComparer.Ordinal);
                    names.Add(who ?? "NPC");
                }
            }
            foreach ((string item, SortedSet<string> names) in talkers)
                Note(item, "Recompensa de conversa com " + (names.Count > ManyTalkers ? names.Count + " NPCs" : string.Join(", ", names.Select(name => name.Replace(",", "")))));
            // Fixo no código do jogo (DungeonContext.dropBadges).
            Note("BadgeOfGlory", "Chefes de masmorra no modo heroico");
            return notes;
        }

        /// <summary>Itens dados numa fala: em gains (itens ou tabela) e em receiveItems, em qualquer altura.</summary>
        private IEnumerable<string> Rewards(JsonElement node)
        {
            if (node.ValueKind == JsonValueKind.Array) return node.EnumerateArray().SelectMany(Rewards);
            if (node.ValueKind != JsonValueKind.Object) return Enumerable.Empty<string>();
            var found = new List<string>();
            foreach (JsonProperty field in node.EnumerateObject())
            {
                if (field.Name == "gains" && field.Value.ValueKind == JsonValueKind.Object)
                {
                    found.AddRange(field.Value.Items("items").Select(item => item.Text("item") ?? item.Text("kind")));
                    found.AddRange(_loot.Of(field.Value.Text("lootTable"), 1).Keys.Select(key => key.Item));
                }
                else if (field.Name == "receiveItems" && field.Value.ValueKind == JsonValueKind.Array)
                    found.AddRange(field.Value.EnumerateArray().Select(item => item.Text("kind")));
                else found.AddRange(Rewards(field.Value));
            }
            return found;
        }

        /// <summary>As de coleção não têm nome, e só a primeira da série tem descrição.</summary>
        private string Achievement(JsonElement achievement)
        {
            string id = achievement.Text("id");
            string series = id.Contains('_') ? id.Substring(0, id.LastIndexOf('_')) : id;
            string name = _text.Plain(achievement.Text("name")?.Trim());
            string value = achievement.Items("objectives").Select(objective => objective.Get("value")?.Number("v")).FirstOrDefault(count => count != null)?.ToString();
            string text = achievement.Text("desc") ?? _data.Rows("ach").Where(other => other.Text("id")?.StartsWith(series + "_", StringComparison.Ordinal) == true)
                .Select(other => other.Text("desc")).FirstOrDefault(desc => desc?.Contains("::targetValue::") == true);
            text = _text.Plain(value == null ? text : text?.Replace("::targetValue::", value));
            return string.IsNullOrEmpty(name) ? text ?? id : text == null ? name : name + " (" + text.TrimEnd('.') + ")";
        }
    }
}
