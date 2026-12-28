using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Farever.Mapping;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Creatures
{
    /// <summary>
    /// Loot e status das criaturas, somados às entidades que o site já tem (casadas pelo nome), mais os chefes de
    /// masmorra, que não estão no mapa, e os itens que caem.
    /// </summary>
    public sealed class CreatureDatasetBuilder
    {
        private const string Bosses = "chefes";
        private const string Elite = "elite";

        /// <summary>Versão de evento, de masmorra ou inacabada de uma criatura do mapa com o mesmo nome.</summary>
        private static readonly Regex Variant = new Regex(@"^TODO_|_FS(_|$)|_Z\d+D(_|$)");

        private static readonly AttributeDefinitionDoc[] Definitions =
        {
            new AttributeDefinitionDoc("rank", "Tipo de inimigo", "Combate", 0),
            new AttributeDefinitionDoc("level_max", "Nível máximo", "Combate", 1),
            new AttributeDefinitionDoc("health", "Vida (estimada)", "Combate", 2),
            new AttributeDefinitionDoc("health_max", "Vida no nível máximo (estimada)", "Combate", 3),
            new AttributeDefinitionDoc("attack_power", "Poder de ataque (estimado)", "Combate", 4),
            new AttributeDefinitionDoc("attack_power_max", "Poder de ataque no nível máximo (estimado)", "Combate", 5),
            new AttributeDefinitionDoc("armor_reduction", "Redução de dano físico", "Defesa", 10, "%"),
            new AttributeDefinitionDoc("magic_reduction", "Redução de dano mágico", "Defesa", 11, "%"),
            new AttributeDefinitionDoc("stun_immune", "Imune a atordoamento", "Defesa", 12),
            new AttributeDefinitionDoc("knockback_immune", "Imune a empurrão", "Defesa", 13),
        };

        /// <summary>Itens que o jogo sorteia na hora, sem nome no banco.</summary>
        private static readonly Dictionary<string, string> GeneratedItems = new Dictionary<string, string>
        {
            { "WorldLoot", "Random Gear" },
            { "WorldLootWithAffinity", "Random Gear (Class Affinity)" },
            { "WorldRecipeWithJob", "Random Recipe" },
            { "Mastery", "Random Rune" },
        };

        private static readonly (string Id, string Name) Miscellaneous = ("item-misc", "Diversos");

        /// <summary>Tipo de item do jogo -> categoria no site. São mais de 100 tipos; aqui ficam os grupos.</summary>
        private static readonly Dictionary<string, (string Id, string Name)> ItemCategories = new Dictionary<string, (string Id, string Name)>
        {
            { "CraftingComponent", ("item-materials", "Materiais") },
            { "UpgradeComponent", ("item-upgrades", "Aprimoramentos") },
            { "Augment", ("item-upgrades", "Aprimoramentos") },
            { "Mastery", ("item-upgrades", "Aprimoramentos") },
            { "Soulstone", ("item-upgrades", "Aprimoramentos") },
            { "Food", ("item-food", "Comidas") },
            { "Recipe", ("item-recipes", "Receitas") },
            { "Mount", ("item-mounts", "Montarias") },
            { "GearGlider", ("item-gliders", "Planadores") },
            { "Consumable", ("item-consumables", "Consumíveis") },
            { "Weapon", ("item-weapons", "Armas") },
            { "Gear", ("item-gear", "Equipamentos") },
        };

        private readonly SiteContent _site;
        private readonly MinedDataset _dataset;
        private readonly LootTables _loot;
        private readonly Bestiary _bestiary;
        private readonly Dictionary<string, JsonElement> _items;
        private readonly Dictionary<string, JsonElement> _itemTypes;
        private readonly Dictionary<string, JsonElement> _zones;
        private readonly HashSet<string> _used = new HashSet<string>();

        private CreatureDatasetBuilder(GameData data, SiteContent site, string gameId)
        {
            _site = site;
            _dataset = new MinedDataset(gameId, "Farever");
            _bestiary = new Bestiary(data);
            _loot = new LootTables(data);
            _items = data.Lines("item");
            _itemTypes = data.Lines("itemType");
            _zones = data.Lines("zone");
            AddRarities(data);
        }

        public static MinedDataset Build(GameData data, SiteContent site, string gameId) =>
            new CreatureDatasetBuilder(data, site, gameId).Build();

        private MinedDataset Build()
        {
            foreach (AttributeDefinitionDoc definition in Definitions) _dataset.Define(definition);
            ILookup<string, Bestiary.Unit> units = _bestiary.Named().ToLookup(unit => Key(unit.Name));
            var known = new HashSet<string>();

            foreach (EntityDoc entity in _site.Entities.Where(entity => entity.Categories.Contains(MarkerCatalog.Creatures)))
            {
                known.Add(Key(entity.Name));
                IEnumerable<Bestiary.Unit> named = units[Key(entity.Name)];
                // Chefe de um envio anterior já está no site: as cópias dele na luta não podem entrar na conta.
                List<Bestiary.Unit> matches = entity.Categories.Contains(Bosses)
                    ? DungeonBosses(named)
                    : OnMap(named.ToList(), entity.Categories.Contains(Elite));
                if (matches.Count == 0) _dataset.Warn("Criatura do site sem par no jogo: " + entity.Name);
                else Add(entity, matches);
            }
            if (known.Count == 0) _dataset.Warn("O site não tem criaturas: envie o mapa antes.");

            foreach (IGrouping<string, Bestiary.Unit> group in units)
            {
                if (known.Contains(group.Key)) continue;
                List<Bestiary.Unit> bosses = DungeonBosses(group);
                if (bosses.Count == 0) continue;
                if (!_site.Categories.Contains(Bosses) && !_dataset.Contains("categories", Bosses)) _dataset.Add(new CategoryDoc(Bosses, "Chefes", CategoryDoc.ForEntity));
                Add(new EntityDoc
                {
                    ExtId = "creature." + FareverDatasetBuilder.Slug(bosses[0].Name),
                    Name = bosses[0].Name,
                    Categories = { MarkerCatalog.Creatures, Bosses },
                }, bosses);
            }

            AddItems();
            return _dataset;
        }

        private static string Key(string name) => name.Trim().Replace('’', '\'').ToLowerInvariant();

        private static List<Bestiary.Unit> DungeonBosses(IEnumerable<Bestiary.Unit> units) =>
            units.Where(unit => unit.Flags.Contains("Boss") && unit.Name.Any(char.IsLetter) && !unit.Flags.Contains("NoLoot")
                                && unit.LootTables().Any()).ToList();

        /// <summary>Com mais de uma criatura do mesmo nome, ficam as que andam pelo mapa.</summary>
        private static List<Bestiary.Unit> OnMap(List<Bestiary.Unit> units, bool elite)
        {
            units = Prefer(units, unit => !Variant.IsMatch(unit.Id));
            return elite ? Prefer(units, unit => unit.Flags.Contains("Elite")) : Prefer(units, unit => !unit.Flags.Contains("Elite"));
        }

        private static List<Bestiary.Unit> Prefer(List<Bestiary.Unit> units, Func<Bestiary.Unit, bool> condition)
        {
            List<Bestiary.Unit> preferred = units.Where(condition).ToList();
            return preferred.Count > 0 ? preferred : units;
        }

        private void Add(EntityDoc entity, List<Bestiary.Unit> units)
        {
            foreach (AttributeDefinitionDoc definition in Definitions) entity.Attributes.Remove(definition.Key);
            List<Bestiary.Unit> levelled = units.Where(unit => unit.Level > 0).ToList();
            if (levelled.Count > 0) SetStats(entity, levelled.MinBy(unit => unit.Level), levelled.MaxBy(unit => unit.MaxLevel));
            SetDrops(entity, levelled);
            _dataset.Add(entity);
        }

        private static void SetStats(EntityDoc entity, Bestiary.Unit weakest, Bestiary.Unit strongest)
        {
            Dictionary<string, object> attributes = entity.Attributes;
            void Set(string key, object value)
            {
                if (value != null) attributes[key] = value;
            }

            int min = weakest.Level, max = strongest.MaxLevel;
            entity.Level = min;
            Set("rank", Rank(weakest.Flags));
            Set("health", weakest.Health(min));
            Set("attack_power", weakest.Power(min));
            if (max > min)
            {
                Set("level_max", max);
                Set("health_max", strongest.Health(max));
                Set("attack_power_max", strongest.Power(max));
            }
            Set("armor_reduction", weakest.Reduction("Armor", "armorReduction"));
            Set("magic_reduction", weakest.Reduction("MagicArmor", "magicReduction"));
            if (weakest.Flags.Contains("NoStun")) Set("stun_immune", true);
            if (weakest.Flags.Contains("NoPushback")) Set("knockback_immune", true);
        }

        private static string Rank(HashSet<string> flags) =>
            flags.Contains("Boss") ? "Chefe"
            : flags.Contains("Miniboss") ? "Subchefe"
            : flags.Contains("Elite") ? "Elite"
            : flags.Contains("Unique") ? "Único"
            : "Comum";

        /// <summary>
        /// A tabela muda com o nível: fica a maior chance entre os níveis em que a criatura aparece. Drop posto no site
        /// para algo que não é item do jogo é mantido.
        /// </summary>
        private void SetDrops(EntityDoc entity, List<Bestiary.Unit> units)
        {
            var best = new Dictionary<string, LootChance>();
            foreach (Bestiary.Unit unit in units)
            {
                for (int level = unit.Level; level <= unit.MaxLevel; level++)
                {
                    foreach ((string item, LootChance drop) in _loot.Of(unit, level))
                    {
                        best[item] = best.TryGetValue(item, out LootChance other)
                            ? new LootChance(Math.Max(other.Chance, drop.Chance), Math.Min(other.Min, drop.Min), Math.Max(other.Max, drop.Max))
                            : drop;
                    }
                }
            }

            HashSet<string> ours = _items.Keys.Select(ItemId).ToHashSet();
            entity.Drops.RemoveAll(drop => drop.Target.Kind == ContentKinds.Item && ours.Contains(drop.Target.ExtId));
            foreach ((string item, LootChance drop) in best.OrderByDescending(pair => pair.Value.Chance).ThenBy(pair => pair.Key, StringComparer.Ordinal))
            {
                if (!_items.ContainsKey(item)) continue;
                _used.Add(item);
                entity.Drops.Add(new Drop(Reference.Item(ItemId(item)), drop.Min, drop.Max > drop.Min ? drop.Max : null, Math.Round(drop.Chance, 6)));
            }
        }

        // ------------------------------------------------------------------ itens

        private static string ItemId(string id) => ExtId.Sanitize(id);

        /// <summary>Item que o site já tem não é reenviado: o que foi editado lá fica.</summary>
        private void AddItems()
        {
            foreach (string id in _used.OrderBy(id => id, StringComparer.Ordinal))
            {
                if (_site.Items.Contains(ItemId(id))) continue;
                JsonElement line = _items[id];
                var item = new ItemDoc { ExtId = ItemId(id), Name = ItemName(id), RarityCode = line.Text("rarity"), Description = Description(line) };
                if (item.Name == null)
                {
                    item.Name = id;
                    _dataset.Warn("Item sem nome no jogo: " + id);
                }
                item.Categories.Add(Category(line.Text("type")));
                _dataset.Add(item);
            }
        }

        private string ItemName(string id)
        {
            if (GeneratedItems.TryGetValue(id, out string generated)) return generated;
            if (!_items.TryGetValue(id, out JsonElement line)) return null;
            if (line.Get("texts")?.Text("name") is { Length: > 0 } name) return name;
            // Receita sem nome leva o do que ela ensina.
            const string recipe = "Recipe_";
            return id.StartsWith(recipe, StringComparison.Ordinal) && ItemName(id.Substring(recipe.Length)) is { } product ? "Recipe: " + product : null;
        }

        /// <summary>O texto cita zonas como [Z1_Region]. Com marcador que não se resolve, fica sem descrição.</summary>
        private string Description(JsonElement line)
        {
            string text = line.Get("texts")?.Text("flavorDesc");
            if (text == null) return null;
            text = Regex.Replace(text, @"\[(\w+)\]", match =>
                _zones.TryGetValue(match.Groups[1].Value, out JsonElement zone) ? zone.Get("texts")?.Text("name") ?? match.Value : match.Value);
            return text.Contains("::") || text.Contains('[') ? null : text;
        }

        /// <summary>O tipo do jogo, ou o mais próximo de que ele herda, que tenha categoria aqui.</summary>
        private string Category(string type)
        {
            for (; type != null && _itemTypes.TryGetValue(type, out JsonElement line); type = line.Text("inherit"))
                if (ItemCategories.TryGetValue(type, out (string Id, string Name) category)) return Category(category);
            return Category(Miscellaneous);
        }

        private string Category((string Id, string Name) category)
        {
            if (!_site.Categories.Contains(category.Id) && !_dataset.Contains("categories", category.Id))
                _dataset.Add(new CategoryDoc(category.Id, category.Name, CategoryDoc.ForItem, primary: true));
            return category.Id;
        }

        private void AddRarities(GameData data)
        {
            int ordinal = 0;
            foreach ((string code, JsonElement line) in data.Lines("rarity"))
            {
                if (!_site.Rarities.Contains(code))
                    _dataset.Add(new RarityDoc(code, line.Text("name"), "#" + line.Int("color").ToString("X6", CultureInfo.InvariantCulture), ordinal));
                ordinal++;
            }
        }
    }
}
