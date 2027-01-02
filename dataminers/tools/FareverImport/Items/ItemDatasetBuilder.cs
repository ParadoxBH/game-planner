using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Items
{
    /// <summary>Todos os itens com nome, as raridades, as receitas de profissão e os pacotes perdidos.</summary>
    public sealed class ItemDatasetBuilder
    {
        private const string Gold = "Gold";
        private const string Package = "Package";

        /// <summary>Atributo do jogo (afixo de valor fixo) -> chave no site. A redução dos afixos negativos fica com sinal.</summary>
        private static readonly Dictionary<string, AttributeDefinitionDoc> Affixes = new Dictionary<string, AttributeDefinitionDoc>
        {
            { "Vitality", new AttributeDefinitionDoc("vitality", "Vitalidade", "Atributos", 100) },
            { "Strength", new AttributeDefinitionDoc("strength", "Força", "Atributos", 101) },
            { "Dexterity", new AttributeDefinitionDoc("dexterity", "Destreza", "Atributos", 102) },
            { "Intellect", new AttributeDefinitionDoc("intellect", "Intelecto", "Atributos", 103) },
            { "Faith", new AttributeDefinitionDoc("faith", "Fé", "Atributos", 104) },
            { "Armor", new AttributeDefinitionDoc("armor", "Armadura", "Atributos", 105) },
            { "CritChanceRating", new AttributeDefinitionDoc("critical", "Crítico", "Atributos", 106) },
            { "FervorRating", new AttributeDefinitionDoc("fervor", "Fervor", "Atributos", 107) },
            { "ArmorPenetrationRating", new AttributeDefinitionDoc("armor_penetration", "Penetração de armadura", "Atributos", 108) },
            { "SpellPenetrationRating", new AttributeDefinitionDoc("magic_penetration", "Penetração mágica", "Atributos", 109) },
            { "PhysicalMastery", new AttributeDefinitionDoc("physical_mastery", "Maestria física", "Atributos", 110) },
        };

        private static readonly AttributeDefinitionDoc[] Definitions =
        {
            new AttributeDefinitionDoc("item_type", "Tipo", "Item", 50),
            new AttributeDefinitionDoc("item_level", "Nível do item", "Item", 51),
            new AttributeDefinitionDoc("item_class", "Classe", "Item", 52),
            new AttributeDefinitionDoc("item_faction", "Facção", "Item", 54),
            new AttributeDefinitionDoc("random_gear", "Pode sair como Random Gear", "Item", 55),
            new AttributeDefinitionDoc("unique_equipped", "Único", "Item", 56),
            // Fecha o grupo dos atributos: diz para qual nível a conta foi feita.
            new AttributeDefinitionDoc("stats_level", "Nível destes valores", "Atributos", 120),
            new AttributeDefinitionDoc("health_restored", "Vida recuperada", "Efeito", 150),
            new AttributeDefinitionDoc("effect_duration", "Duração", "Efeito", 151, "s"),
            new AttributeDefinitionDoc("inventory_slots", "Espaços de inventário", "Efeito", 152),
            new AttributeDefinitionDoc("capture_chance", "Chance de captura", "Efeito", 153, "%"),
        };

        /// <summary>Itens que o jogo sorteia na hora, sem nome próprio no banco.</summary>
        private static readonly Dictionary<string, string> GeneratedItems = new Dictionary<string, string>
        {
            { "WorldLoot", "Random Gear" },
            { "WorldLootWithAffinity", "Random Gear (Class Affinity)" },
            { RandomRecipe, "Random Recipe" },
            { "Mastery", "Random Rune" },
        };

        /// <summary>Não são itens de jogador.</summary>
        private static readonly HashSet<string> Internal = new HashSet<string> { "Hide_Gear", "S_Test", "S_Test2", "Snowball_Test" };

        private readonly GameData _data;
        private readonly SiteContent _site;
        private readonly MinedDataset _dataset;
        private readonly Portraits _portraits;
        private readonly GameText _text;
        private readonly GearStats _gear;
        private readonly HashSet<string> _crafted;
        private readonly Dictionary<string, JsonElement> _items;
        private readonly Dictionary<string, JsonElement> _types;
        private readonly Dictionary<string, JsonElement> _aptitudes;
        private readonly Dictionary<string, JsonElement> _factions;
        private readonly Dictionary<string, JsonElement> _jobs;
        /// <summary>
        /// O que baús e criaturas soltam no lugar da receita. Qual sai é sorteado no servidor (ent.Hero.generateWorldRecipeItem
        /// vem vazio no cliente), então nenhum baú tem receita certa.
        /// </summary>
        private const string RandomRecipe = "WorldRecipeWithJob";

        private readonly Dictionary<string, JsonElement> _recipes = new Dictionary<string, JsonElement>();
        private readonly List<JsonElement> _crafts;
        private readonly string[] _flags;

        public ItemDatasetBuilder(GameData data, SiteContent site, MinedDataset dataset, Portraits portraits)
        {
            _data = data;
            _site = site;
            _dataset = dataset;
            _portraits = portraits;
            _text = new GameText(data);
            _gear = new GearStats(data);
            _items = data.Lines("item");
            _types = data.Lines("itemType");
            _aptitudes = data.Lines("aptitude");
            _factions = data.Lines("faction");
            _jobs = data.Lines("job");
            _flags = data.FlagNames("item", "flags");
            _crafts = data.Rows("craft").Where(craft => craft.Text("item") != null).ToList();
            _crafted = _crafts.Select(craft => craft.Text("item")).ToHashSet();
            foreach (JsonElement craft in _crafts)
                if (craft.Text("unlockSource") is { } recipe) _recipes[recipe] = craft;
        }

        public static string Id(string id) => ExtId.Sanitize(id);

        /// <summary>O atributo do jogo por trás de uma chave do site ("critical" -> CritChanceRating); nulo se é nosso.</summary>
        public static string GameAttribute(string key) => Affixes.FirstOrDefault(affix => affix.Value.Key == key).Key;

        /// <summary>required: itens citados por drops, que entram mesmo sem nome.</summary>
        public void Build(IReadOnlySet<string> required)
        {
            foreach (AttributeDefinitionDoc definition in Definitions.Concat(Affixes.Values))
                if (!_site.Attributes.Contains(definition.Key)) _dataset.Define(definition);
            AddRarities();
            foreach ((string id, JsonElement line) in _items)
            {
                string name = Name(id);
                if (Internal.Contains(id)) continue;
                if (name == null)
                {
                    if (!required.Contains(id)) continue;
                    _dataset.Warn("Item sem nome no jogo: " + id);
                }
                AddItem(id, line, name ?? id);
            }
            foreach (JsonElement craft in _crafts) AddCraft(craft);
        }

        // ------------------------------------------------------------------ itens

        private void AddItem(string id, JsonElement line, string name)
        {
            string extId = Id(id);
            ItemDoc item = _site.Items.GetValueOrDefault(extId) ?? new ItemDoc { ExtId = extId };
            if (!_site.IsEdited(item))
            {
                item.Name = name;
                item.Description = Description(id, line);
                item.Categories.Clear();
                item.RarityCode = line.Text("rarity");
                item.BaseSellPrice = null;
            }
            // O nome repetido que já foi enviado não é edição de ninguém.
            else if (_recipes.TryGetValue(id, out JsonElement craft) && item.Name == RecipeText(craft, "recipeName")) item.Name = name;
            if (IsRandomRecipe(line)) item.VariantOf ??= Id(RandomRecipe);
            item.BaseSellPrice ??= SellPrice(id, line);
            item.Currency ??= item.BaseSellPrice == null ? null : Reference.Item(Gold);
            if (line.Int("level") > 0) item.Level = line.Int("level");
            foreach (string category in Categories(line.Text("type")))
                if (!item.Categories.Contains(category)) item.Categories.Add(category);
            foreach (AttributeDefinitionDoc definition in Definitions.Concat(Affixes.Values)) item.Attributes.Remove(definition.Key);
            SetAttributes(item.Attributes, id, line);
            if (!_site.HasIcon(item)) item.IconImage = _portraits.Of(line);
            _dataset.Add(item);
            if (line.Get("props")?.Get("completable") is { } completable)
                AddCombination(extId, completable, line.Text("type") == Package);
        }

        /// <summary>Nome do item no site. Só usa o banco do jogo: vale num GameData traduzido, sem site nem dataset.</summary>
        public string Name(string id)
        {
            if (GeneratedItems.TryGetValue(id, out string generated)) return generated;
            if (!_items.TryGetValue(id, out JsonElement line)) return null;
            if (_recipes.TryGetValue(id, out JsonElement craft)) return RecipeName(craft);
            // São dezenas de pacotes com o mesmo nome: o conteúdo pedido diz qual é.
            if (line.Text("type") == Package && line.Get("props")?.Get("completable") is { } package &&
                package.Items("require").FirstOrDefault().Text("kind") is { } content)
                return _text.Item(line, "name") + ": " + Name(content);
            return _text.Item(line, "name") ?? (NamedInDescription(line) ? _text.Item(line, "desc") : null);
        }

        /// <summary>Há equipamento em que o jogo gravou o nome no lugar da descrição.</summary>
        private bool NamedInDescription(JsonElement line) => _text.ItemText(line, "name") == null && Inherits(line.Text("type"), "Gear");

        /// <summary>
        /// Produto que já tem rótulo ("Magic Formula: Dexterity") ficaria com dois: "Formula: Magic Formula: Dexterity".
        /// Fica "Formula: Dexterity", ainda diferente do nome do produto.
        /// </summary>
        private string RecipeName(JsonElement craft)
        {
            string product = Name(craft.Text("item")), name = RecipeText(craft, "recipeName");
            int label = product?.IndexOfAny(new[] { ':', '：' }) ?? -1;
            return label < 0 ? name : name?.Replace(product, product.Substring(label + 1).Trim());
        }

        /// <summary>Entra no sorteio do item RandomRecipe; as outras vêm de loja ou de criatura certa.</summary>
        private bool IsRandomRecipe(JsonElement line) =>
            line.Text("type") == "Recipe" && (line.Int("flags") & 1 << Array.IndexOf(_flags, "WorldLoot")) != 0;

        private string RecipeText(JsonElement craft, string field) =>
            _jobs.TryGetValue(craft.Text("job") ?? "", out JsonElement job)
                ? job.Get("texts")?.Text(field)?.Replace("::item::", Name(craft.Text("item")))
                : null;

        private string Description(string id, JsonElement line)
        {
            var parts = new List<string>();
            void Add(string text)
            {
                if (!string.IsNullOrWhiteSpace(text)) parts.Add(text);
            }
            if (_recipes.TryGetValue(id, out JsonElement craft)) Add(RecipeText(craft, "recipeDesc"));
            if (!NamedInDescription(line)) Add(_text.Item(line, "desc"));
            Add(_text.Item(line, "flavorDesc"));
            List<string> skills = line.Items("skills").Select(skill => skill.Text("skill"))
                .Where(skill => _text.SkillName(skill) != null)
                .Select(skill => "• " + _text.SkillName(skill) + (_text.Skill(skill) is { } text ? ": " + text : "")).ToList();
            if (skills.Count > 0) parts.Add("Skills:\n" + string.Join("\n", skills));
            return parts.Count == 0 ? null : string.Join("\n\n", parts);
        }

        /// <summary>
        /// O mesmo equipamento cai em vários níveis. O sorteado (Common e Uncommon) e o fabricado têm nível próprio; nos
        /// outros a conta é para o nível máximo do jogo.
        /// </summary>
        private int StatsLevel(string id, JsonElement line)
        {
            bool own = _crafted.Contains(id) || line.Int("iLevel") > 1 || !Inherits(line.Text("type"), "Weapon") && line.Int("level") > 1;
            return own && line.Int("level") > 0 ? line.Int("level") : _gear.MaxLevel;
        }

        /// <summary>
        /// Em equipamento o preço é calculado; no resto vale o do banco, onde 1 é o que fica em quase tudo que não teve
        /// preço definido. O fabricado usa outra conta, pelos ingredientes, e fica sem preço.
        /// </summary>
        private double? SellPrice(string id, JsonElement line)
        {
            if (HasFlag(line, "NoSell") || line.Text("type") == "Currency") return null;
            if (Inherits(line.Text("type"), "Gear")) return _crafted.Contains(id) ? null : _gear.SellPrice(line, StatsLevel(id, line));
            return line.Number("sellPrice") is > 1 and { } price ? price : null;
        }

        private void SetAttributes(Dictionary<string, object> attributes, string id, JsonElement line)
        {
            void Set(string key, object value)
            {
                if (value != null) attributes[key] = value;
            }

            if (_types.TryGetValue(line.Text("type") ?? "", out JsonElement type)) Set("item_type", GameText.Name(type));
            if (line.Int("iLevel") > 1) Set("item_level", line.Int("iLevel"));
            string classes = string.Join(", ", line.Items("aptitudes").Select(aptitude => NameIn(_aptitudes, aptitude.Text("ref"))).Where(name => name != null));
            if (classes.Length > 0) Set("item_class", classes);
            Set("item_faction", NameIn(_factions, line.Text("faction")));
            if (HasFlag(line, "WorldLoot") && Inherits(line.Text("type"), "Gear")) Set("random_gear", true);
            if (HasFlag(line, "Unique")) Set("unique_equipped", true);

            int level = StatsLevel(id, line);
            Dictionary<string, double> stats = Inherits(line.Text("type"), "Gear") ? _gear.Of(line, level) : new Dictionary<string, double>();
            foreach ((string attribute, double value) in stats)
                if (Affixes.TryGetValue(attribute, out AttributeDefinitionDoc definition)) Set(definition.Key, value);
            if (stats.Count > 0) Set("stats_level", level);

            foreach (JsonElement affix in line.Items("affixes"))
            {
                if (affix.Number("val") is not { } value) continue;
                if (affix.Text("ref") == "InventorySize_Flat") Set("inventory_slots", value);
                else if (affix.Text("ref") == "TAttribute_Flat" && Affixes.TryGetValue(affix.Get("target")?.Text("attribute") ?? "", out AttributeDefinitionDoc definition))
                    Set(definition.Key, value + stats.GetValueOrDefault(affix.Get("target")?.Text("attribute")));
            }

            JsonElement? props = line.Get("props");
            foreach (JsonElement effect in props?.Items("effects") ?? Enumerable.Empty<JsonElement>())
            {
                foreach (JsonElement resource in effect.Items("resource"))
                {
                    if (resource.Text("res") == "Health") Set("health_restored", resource.Number("amount"));
                    if (resource.Number("duration") is > 0 and { } seconds) Set("effect_duration", seconds);
                }
                foreach (JsonElement status in effect.Items("status"))
                    if (status.Number("duration") is > 0 and { } seconds) Set("effect_duration", seconds);
            }
            if (props?.Get("captureNet")?.Number("captureChance") is { } chance) Set("capture_chance", Math.Round(chance * 100, 2));
        }

        private static string NameIn(Dictionary<string, JsonElement> sheet, string id) =>
            id != null && sheet.TryGetValue(id, out JsonElement line) ? GameText.Name(line) : null;

        private bool HasFlag(JsonElement line, string flag)
        {
            int index = Array.IndexOf(_flags, flag);
            return index >= 0 && (line.Int("flags") >> index & 1) != 0;
        }

        private IEnumerable<string> Lineage(string type)
        {
            for (; type != null && _types.TryGetValue(type, out JsonElement line); type = line.Text("inherit")) yield return type;
        }

        private bool Inherits(string type, string ancestor) => Lineage(type).Contains(ancestor);

        private IEnumerable<string> Categories(string type)
        {
            string primary = Lineage(type).FirstOrDefault(ItemCategories.Primary.ContainsKey);
            yield return Category(primary == null ? ItemCategories.Miscellaneous : ItemCategories.Primary[primary], true);
            if (type != null && ItemCategories.Secondary.TryGetValue(type, out (string Id, string Name) secondary)) yield return Category(secondary, false);
        }

        private string Category((string Id, string Name) category, bool primary)
        {
            if (!_site.Categories.Contains(category.Id) && !_dataset.Contains("categories", category.Id))
                _dataset.Add(new CategoryDoc(category.Id, category.Name, CategoryDoc.ForItem, primary));
            return category.Id;
        }

        private void AddRarities()
        {
            int ordinal = 0;
            foreach ((string code, JsonElement line) in _data.Lines("rarity"))
            {
                if (!_site.Rarities.Contains(code))
                    _dataset.Add(new RarityDoc(code, line.Text("name"), "#" + line.Int("color").ToString("X6", CultureInfo.InvariantCulture), ordinal));
                ordinal++;
            }
        }

        // ------------------------------------------------------------------ receitas

        /// <summary>A ferramenta da profissão faz o papel de bancada. O custo em ouro do banco fica de fora: não está claro do que é.</summary>
        private void AddCraft(JsonElement craft)
        {
            string product = craft.Text("item");
            var recipe = new RecipeDoc { ExtId = "craft." + Id(product) };
            recipe.Outputs.Add(new RecipeOutput(Reference.Item(Id(product)), Math.Max(1, craft.Int("count"))));
            foreach (JsonElement input in craft.Items("input"))
                recipe.Inputs.Add(new Requirement(Reference.Item(Id(input.Text("item"))), Math.Max(1, input.Int("count"))));
            if (_jobs.TryGetValue(craft.Text("job") ?? "", out JsonElement job))
            {
                foreach ((string id, JsonElement line) in _items)
                    if (line.Text("type") == job.Text("toolType")) recipe.ToolStations.Add(Id(id));
                recipe.Unlock.Add(new RecipeUnlock("skill", null, GameText.Name(job) + " " + Math.Max(1, craft.Int("level"))));
            }
            if (craft.Text("unlockSource") is { } source) recipe.Unlock.Add(new RecipeUnlock("blueprint", Reference.Item(Id(source))));
            Add(recipe);
        }

        /// <summary>Juntar itens sem profissão: 5 motes viram um fragmento; o pacote perdido mais o conteúdo, o completo.</summary>
        private void AddCombination(string extId, JsonElement package, bool consumesItself)
        {
            var recipe = new RecipeDoc { ExtId = "combine." + extId };
            if (consumesItself) recipe.Inputs.Add(new Requirement(Reference.Item(extId), 1));
            foreach (JsonElement need in package.Items("require"))
                recipe.Inputs.Add(new Requirement(Reference.Item(Id(need.Text("kind"))), Math.Max(1, need.Int("amount"))));
            foreach (JsonElement reward in package.Items("reward"))
                recipe.Outputs.Add(new RecipeOutput(Reference.Item(Id(reward.Text("kind"))), Math.Max(1, reward.Int("amount"))));
            Add(recipe);
        }

        /// <summary>Receita editada no site não é reenviada.</summary>
        private void Add(RecipeDoc recipe)
        {
            if (!_site.Recipes.Contains(recipe.ExtId)) _dataset.Add(recipe);
        }
    }
}
