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
    /// Itens (Server/Item/Items, com a herança por Parent): qualidade vira raridade, ItemLevel vira nível, a pasta
    /// do arquivo vira a categoria principal (Weapon, Rock, Plant...), e os números que importam viram atributos
    /// (pilha, durabilidade, dano de cada ataque, resistências e bônus da armadura). Ícone de Common/Icons.
    ///
    /// Ficam de fora os itens de editor, depuração e modelo (pasta ou qualidade), a não ser que alguma receita,
    /// drop ou local os cite: por isso este mapeador roda por último.
    /// </summary>
    public sealed class ItemMapper
    {
        private const string Group = "Item";
        private const string CombatGroup = "Combate";

        private static readonly HashSet<string> HiddenFolders = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "_Debug", "EditorTool", "Editor", "VFX", "Categories",
        };

        private static readonly HashSet<string> HiddenQualities = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Debug", "Developer", "Template",
        };

        private static readonly string[] HiddenPrefixes = { "Debug_", "Test_", "Editor_", "_" };

        /// <summary>Nome em pt-BR das pastas de Server/Item/Items, que o jogo não traduz.</summary>
        private static readonly Dictionary<string, string> FolderNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "Rock", "Rochas" }, { "Plant", "Plantas" }, { "Wood", "Madeira" }, { "Furniture", "Mobília" },
            { "Weapon", "Armas" }, { "Soil", "Solos" }, { "Metal", "Metal" }, { "Cloth", "Tecido" },
            { "Armor", "Armaduras" }, { "Ingredient", "Ingredientes" }, { "Deco", "Decoração" },
            { "Build", "Construção" }, { "Tool", "Ferramentas" }, { "MISC", "Diversos" }, { "Potion", "Poções" },
            { "Ore", "Minérios" }, { "Rubble", "Entulho" }, { "Fish", "Peixes" }, { "Food", "Comida" },
            { "Rune", "Runas" }, { "Recipe", "Receitas" }, { "Bench", "Bancadas" }, { "Portal", "Portais" },
            { "Lore", "História" }, { "Hypixel", "Hypixel" }, { "Puzzles", "Quebra-cabeças" }, { "Bone", "Ossos" },
            { "Fluid", "Fluidos" }, { "Trap", "Armadilhas" }, { "Container", "Recipientes" }, { "Utility", "Utilidades" },
            { "EggSpawner", "Ovos" }, { "Upgrade", "Melhorias" }, { "Hunt", "Caçada" }, { "Glider", "Planadores" },
            { "Electrum", "Electrum" }, { "Rail", "Trilhos" }, { "Gadget", "Engenhocas" },
            { "WorldEvents", "Eventos" }, { "Events", "Eventos" }, { "Coops", "Galinheiros" },
        };

        private readonly HytaleContext _context;

        public ItemMapper(HytaleContext context) { _context = context; }

        /// <summary>Item -> categorias de tipo de recurso (resource.*) que ele cumpre como ingrediente.</summary>
        private readonly Dictionary<string, List<string>> _resourceCategories = new Dictionary<string, List<string>>(StringComparer.Ordinal);

        public void UseResourceTypes(Dictionary<string, List<string>> members)
        {
            foreach (var type in members)
                foreach (string itemId in type.Value)
                {
                    if (!_resourceCategories.TryGetValue(itemId, out List<string> list)) _resourceCategories[itemId] = list = new List<string>();
                    list.Add(RecipeMapper.ResourceCategory(type.Key));
                }
        }

        public int Untranslated { get; private set; }
        public int Hidden { get; private set; }

        public void DefineCatalog()
        {
            var dataset = _context.Dataset;
            foreach (string id in _context.Assets.Qualities.Ids)
            {
                JsonObject quality = _context.Assets.Qualities.Get(id);
                string name = _context.Lang.Get(Json.Str(quality, "LocalizationKey")) ?? Names.Humanize(id);
                dataset.Add(new RarityDoc(RarityCode(id), name, Json.Str(quality, "TextColor"), (int)(Json.Num(quality, "QualityValue") ?? 0)));
            }

            int order = 0;
            void Define(string key, string label, string group, string unit = null) =>
                dataset.Define(new AttributeDefinitionDoc(key, label, group, order++, unit));
            Define("max_stack", "Pilha máxima", Group);
            Define("max_durability", "Durabilidade", Group);
            Define("fuel_quality", "Qualidade como combustível", Group);
            Define("armor_slot", "Encaixe", CombatGroup);
            foreach (string type in new[] { "Physical", "Projectile", "Fire", "Ice", "Poison", "Lightning", "Void", "Magic" })
            {
                Define("damage_" + Snake(type), "Dano " + DamageName(type), CombatGroup);
                Define("resist_" + Snake(type), "Resistência " + DamageName(type), CombatGroup, "%");
            }
        }

        public void AddItems()
        {
            foreach (string id in _context.Assets.Items.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                JsonObject item = _context.Assets.Items.Get(id);
                if (IsHidden(id, item) && !_context.ReferencedItems.Contains(id))
                {
                    Hidden++;
                    continue;
                }
                string name = _context.Assets.ItemName(id);
                if (name == null) Untranslated++;
                string folder = Folder(id);
                var doc = new ItemDoc
                {
                    ExtId = HytaleContext.ItemExtId(id),
                    Name = name ?? Names.Humanize(id.TrimStart('*')),
                    Summary = id,
                    VariantOf = _context.Assets.ItemStates.TryGetValue(id, out var state) ? ExtId.Sanitize(state.Base) : null,
                    Description = _context.Lang.Get(Json.Str(Json.Obj(item, "TranslationProperties"), "Description")),
                    RarityCode = Json.Str(item, "Quality") is string quality ? RarityCode(quality) : null,
                    Level = Json.Num(item, "ItemLevel") is double level && level > 0 ? (int)level : null,
                };
                if (folder != null) doc.Categories.Add(CategoryId(folder));
                if (_resourceCategories.TryGetValue(id, out List<string> resources)) doc.Categories.AddRange(resources);
                Attributes(item, doc.Attributes);
                if (_context.ItemAttributes.TryGetValue(id, out Dictionary<string, object> extra))
                    foreach (var pair in extra) doc.Attributes[pair.Key] = pair.Value;
                _context.Icon(doc, Json.Str(item, "Icon"));
                _context.Dataset.Add(doc);
            }

            foreach (string folder in _context.Dataset.Items.SelectMany(i => i.Categories).Where(c => c.StartsWith("item.")).Distinct().OrderBy(c => c))
            {
                string raw = folder.Substring("item.".Length);
                _context.Dataset.Add(new CategoryDoc(folder, FolderNames.TryGetValue(raw, out string pt) ? pt : Names.Humanize(raw),
                    CategoryDoc.ForItem, primary: true));
            }
        }

        /// <summary>Item de teste ou depuração pelo id ("Debug_*", "Test_*").</summary>
        public static bool HasHiddenPrefix(string id) =>
            HiddenPrefixes.Any(p => id.StartsWith(p, StringComparison.OrdinalIgnoreCase));

        private bool IsHidden(string id, JsonObject item) =>
            HasHiddenPrefix(id) ||
            (Folder(id) is string folder && HiddenFolders.Contains(folder)) ||
            (Json.Str(item, "Quality") is string quality && HiddenQualities.Contains(quality));

        /// <summary>Primeira pasta sob Server/Item/Items: "Weapon" para Weapon/Axe/Weapon_Axe_Bone.json.</summary>
        private string Folder(string id)
        {
            string sub = _context.Assets.Items.SubFolder(id);
            if (sub.Length == 0) return null;
            int slash = sub.IndexOf('/');
            return slash > 0 ? sub[..slash] : sub;
        }

        public static string CategoryId(string folder) => "item." + folder;
        public static string RarityCode(string quality) => ExtId.SnakeCase(quality);

        private static void Attributes(JsonObject item, Dictionary<string, object> attributes)
        {
            if (Json.Num(item, "MaxStack") is double stack && stack > 1) attributes["max_stack"] = stack;
            if (Json.Num(item, "MaxDurability") is double durability && durability > 0) attributes["max_durability"] = durability;
            if (Json.Num(item, "FuelQuality") is double fuel && fuel > 0) attributes["fuel_quality"] = fuel;

            // Dano: maior BaseDamage de cada tipo entre os ataques (os "DamageCalculator" de InteractionVars).
            var damage = new Dictionary<string, double>(StringComparer.Ordinal);
            foreach (JsonObject owner in Json.ObjectsWithKey(Json.Obj(item, "InteractionVars"), "DamageCalculator"))
                foreach (var pair in Numbers(Json.Obj(Json.Obj(owner, "DamageCalculator"), "BaseDamage")))
                    damage[pair.Key] = Math.Max(damage.GetValueOrDefault(pair.Key), pair.Value);
            foreach (var pair in damage) attributes["damage_" + Snake(pair.Key)] = pair.Value;

            JsonObject armor = Json.Obj(item, "Armor");
            if (armor == null) return;
            if (Json.Str(armor, "ArmorSlot") is string slot) attributes["armor_slot"] = slot;
            foreach (var pair in Modifiers(Json.Obj(armor, "DamageResistance"), "Percent"))
                attributes["resist_" + Snake(pair.Key)] = Math.Round(pair.Value * 100, 1);
            foreach (var pair in Modifiers(Json.Obj(armor, "StatModifiers"), "Additive"))
                attributes["stat_" + Snake(pair.Key)] = pair.Value;
        }

        private static IEnumerable<KeyValuePair<string, double>> Numbers(JsonObject values)
        {
            if (values == null) yield break;
            foreach (var pair in values)
                if (pair.Value is JsonValue v && v.TryGetValue(out double number))
                    yield return new KeyValuePair<string, double>(pair.Key, number);
        }

        /// <summary>{"Physical": [{"Amount": 0.1, "CalculationType": "Percent"}]} -> soma por tipo, de um cálculo.</summary>
        private static IEnumerable<KeyValuePair<string, double>> Modifiers(JsonObject values, string calculation)
        {
            if (values == null) yield break;
            foreach (var pair in values)
            {
                double sum = (pair.Value as JsonArray ?? new JsonArray()).OfType<JsonObject>()
                    .Where(m => Json.Str(m, "CalculationType") == calculation).Sum(m => Json.Num(m, "Amount") ?? 0);
                if (sum != 0) yield return new KeyValuePair<string, double>(pair.Key, sum);
            }
        }

        private static string Snake(string value) => ExtId.SnakeCase(value);

        private static string DamageName(string type) => type switch
        {
            "Physical" => "físico", "Projectile" => "de projétil", "Fire" => "de fogo", "Ice" => "de gelo",
            "Poison" => "de veneno", "Lightning" => "elétrico", "Void" => "do vazio", "Magic" => "mágico",
            _ => type,
        };
    }
}
