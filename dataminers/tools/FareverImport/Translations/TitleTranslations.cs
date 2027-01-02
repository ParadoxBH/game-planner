using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using GamePlanner.Core.Json;
using GamePlanner.Farever.Creatures;
using GamePlanner.Farever.Items;
using GamePlanner.Farever.Mapping;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Translations
{
    /// <summary>
    /// Os títulos em volta do conteúdo: categorias, conjuntos e grupos, atributos e os valores deles, raridades,
    /// desbloqueio de receita e filtro do mapa. Vale o nome do jogo quando existe; senão, a tabela de SiteTitles.
    /// Título em português não leva tradução pt-BR: nele o site mostra o próprio texto, e editar vale na hora.
    /// </summary>
    public sealed class TitleTranslations
    {
        public static readonly string[] Sheets = { "itemType", "unitType", "attribute", "aptitude", "rarity", "faction", "job", "zone" };

        private const string English = "en", Portuguese = "pt-BR";

        /// <summary>Categoria -> linha do jogo, além das de ItemCategories.Secondary.</summary>
        private static readonly Dictionary<string, (string Sheet, string Id)> Categories = new Dictionary<string, (string Sheet, string Id)>
        {
            ["item-consumables"] = ("itemType", "Consumable"), ["item-food"] = ("itemType", "Food"), ["item-gear"] = ("itemType", "Gear"),
            ["item-gliders"] = ("itemType", "GearGlider"), ["item-misc"] = ("itemType", "Misc"), ["item-mounts"] = ("unitType", "Mount"),
            ["item-recipes"] = ("itemType", "Recipe"), ["item-tools"] = ("itemType", "GearTool"), ["item-weapons"] = ("itemType", "Weapon"),
            ["critter"] = ("unitType", "Critter"),
            ["family-bagon"] = ("unitType", "Bagon"), ["family-bear"] = ("unitType", "Ursid"), ["family-bee"] = ("unitType", "Bee"),
            ["family-blackbird"] = ("faction", "Swarowl"), ["family-boar"] = ("unitType", "Boar"), ["family-crab"] = ("unitType", "Crab"),
            ["family-crimson"] = ("unitType", "Crimson"), ["family-demon"] = ("unitType", "Demon"), ["family-feline"] = ("unitType", "Feline"),
            ["family-golem"] = ("unitType", "Golem"), ["family-kobold"] = ("unitType", "Kobold"), ["family-manfish"] = ("unitType", "Manfish"),
            ["family-skunk"] = ("unitType", "Skunk"), ["family-slime"] = ("unitType", "Slime"), ["family-spirit"] = ("unitType", "Spirit"),
            ["family-sprout"] = ("unitType", "Sprouts"), ["family-wolf"] = ("unitType", "Wolf"), ["family-worm"] = ("unitType", "Worm"),
        };

        private readonly Dictionary<string, Dictionary<string, Dictionary<string, string>>> _names;
        private readonly Action<string, string, string, string> _add;

        public readonly List<string> Report = new List<string>();

        /// <param name="names">Idioma (com o inglês) -> planilha -> código -> nome.</param>
        /// <param name="add">Recebe idioma, tipo, código e texto.</param>
        public TitleTranslations(Dictionary<string, Dictionary<string, Dictionary<string, string>>> names, Action<string, string, string, string> add)
        {
            _names = names;
            _add = add;
        }

        public void Build(GameData data, string api, string gameId)
        {
            List<(string ExtId, string Name)> categories = SiteContent.Names(api, gameId, "categories");
            Dictionary<string, (string Sheet, string Id)> ofCategory = ItemCategories.Secondary
                .ToDictionary(type => type.Value.Id, type => ("itemType", type.Key)).Concat(Categories).ToDictionary(pair => pair.Key, pair => pair.Value);
            Titles("category", categories, extId => ofCategory.TryGetValue(extId, out var line) ? line : null);

            // gear.<classe>.<peça> e codex.<região>.<tipo>: a última parte é o código do jogo.
            Dictionary<string, string> pieces = BySlug("itemType", id => id), types = BySlug("unitType", id => id);
            Titles("collection_group", SiteContent.Names(api, gameId, "collection-groups"), extId =>
            {
                string last = extId.Substring(extId.LastIndexOf('.') + 1);
                return extId.StartsWith("gear.", StringComparison.Ordinal) && pieces.TryGetValue(last, out string piece) ? ("itemType", piece)
                    : extId.StartsWith("codex.", StringComparison.Ordinal) && types.TryGetValue(last, out string type) ? ("unitType", type) : null;
            });
            Collections(SiteContent.Names(api, gameId, "collections"));
            Openings(SiteContent.Names(api, gameId, "recipes"));

            List<Dictionary<string, object>> attributes = SiteContent.List(api, gameId, "attributes");
            Titles("attribute", attributes.Select(doc => (doc.GetString("key"), doc.GetString("label"))), key =>
                ItemDatasetBuilder.GameAttribute(key) is { } id ? ("attribute", id) : null);
            Titles("attribute_group", attributes.Select(doc => doc.GetString("group")).Where(group => group != null).Distinct().Select(group => (group, group)), _ => null);
            Titles("rarity", SiteContent.List(api, gameId, "rarities").Select(doc => (doc.GetString("code"), doc.GetString("name"))), code =>
                _names[English]["rarity"].ContainsKey(code) ? ("rarity", code) : null);

            Values("item_type", data.Lines("item").Values.Select(item => item.Text("type")).Where(type => type != null).Distinct().Select(type => new[] { type }), "itemType");
            Values("item_faction", _names[English]["faction"].Keys.Select(faction => new[] { faction }), "faction");
            Values("item_class", data.Lines("item").Values.Select(item => item.Items("aptitudes").Select(aptitude => aptitude.Text("ref")).ToArray()), "aptitude");
            Titles("attribute_value", CreatureDatasetBuilder.Ranks.Select(rank => ("rank=" + rank, rank)), _ => null);
            Unlocks(data);

            // O nó do filtro costuma ter o nome de uma categoria: fica com a tradução dela.
            Dictionary<string, string> categoryByName = categories.GroupBy(category => category.Name).ToDictionary(same => same.Key, same => same.First().ExtId);
            Titles("map_filter", SiteContent.List(api, gameId, "map-layouts").SelectMany(layout => Labels(layout.GetArray("nodes"))).Distinct().Select(label => (label, label)),
                label => categoryByName.TryGetValue(label, out string category) && ofCategory.TryGetValue(category, out var line) ? line : null);
        }

        private void Titles(string kind, IEnumerable<(string ExtId, string Name)> titles, Func<string, (string Sheet, string Id)?> lineOf)
        {
            int total = 0;
            var missing = new SortedSet<string>(StringComparer.Ordinal);
            foreach ((string extId, string name) in titles)
            {
                total++;
                if (lineOf(extId) is { } line && _names[English][line.Sheet].TryGetValue(line.Id, out string english))
                    foreach ((string locale, Dictionary<string, Dictionary<string, string>> sheets) in _names)
                    {
                        string text = sheets[line.Sheet].GetValueOrDefault(line.Id);
                        // Em português, só o que no site está com o nome em inglês.
                        if (locale != Portuguese || Same(name, english) && text != null && !Same(name, text)) _add(locale, kind, extId, text);
                    }
                else if (SiteTitles.Texts.TryGetValue(name, out string[] texts))
                    for (int i = 0; i < texts.Length; i++) _add(SiteTitles.Columns[i], kind, extId, texts[i]);
                else missing.Add(name);
            }
            Summarize(kind, total, missing);
        }

        /// <summary>"Equipamentos para Mage" e "Códice 2: Ramburg": a parte do jogo entra traduzida no título.</summary>
        private void Collections(List<(string ExtId, string Name)> collections)
        {
            var missing = new SortedSet<string>(StringComparer.Ordinal);
            foreach ((string extId, string name) in collections)
            {
                Match codex = Regex.Match(name, @"^Códice (\d+): (.+)$"), gear = Regex.Match(name, "^Equipamentos para (.+)$");
                (string title, string sheet, string part) = codex.Success ? ("Códice", "zone", codex.Groups[2].Value) : ("Equipamentos para", "aptitude", gear.Groups[1].Value);
                string id = _names[English][sheet].FirstOrDefault(line => line.Value == part).Key;
                if (id == null)
                {
                    missing.Add(name);
                    continue;
                }
                string[] texts = SiteTitles.Texts[title];
                for (int i = 0; i < texts.Length; i++)
                    _add(SiteTitles.Columns[i], "collection", extId,
                        string.Format(texts[i], _names[SiteTitles.Columns[i]][sheet].GetValueOrDefault(id) ?? part, codex.Groups[1].Value));
            }
            Summarize("collection", collections.Count, missing);
        }

        /// <summary>"Abrir Mysterious Cache", de ItemSources. As outras receitas não têm nome: mostram o do produto.</summary>
        private void Openings(List<(string ExtId, string Name)> recipes)
        {
            Dictionary<string, string> items = _names[English]["item"].Keys.GroupBy(ItemDatasetBuilder.Id).ToDictionary(same => "open." + same.Key, same => same.First());
            List<(string ExtId, string Name)> openings = recipes.Where(recipe => recipe.ExtId.StartsWith("open.", StringComparison.Ordinal)).ToList();
            var missing = new SortedSet<string>(StringComparer.Ordinal);
            string[] texts = SiteTitles.Texts["Abrir"];
            foreach ((string extId, string name) in openings)
                if (items.TryGetValue(extId, out string id) && name == "Abrir " + _names[English]["item"][id])
                    for (int i = 0; i < texts.Length; i++)
                        _add(SiteTitles.Columns[i], "recipe", extId, string.Format(texts[i], _names[SiteTitles.Columns[i]]["item"].GetValueOrDefault(id) ?? _names[English]["item"][id]));
                else missing.Add(name);
            Summarize("recipe", openings.Count, missing);
        }

        /// <summary>Valores de atributo que vêm do jogo em inglês; mais de um código é lista ("Mage, Priest").</summary>
        private void Values(string attribute, IEnumerable<string[]> values, string sheet)
        {
            string Join(string locale, string[] ids) =>
                string.Join(", ", ids.Select(id => _names[locale][sheet].GetValueOrDefault(id) ?? _names[English][sheet].GetValueOrDefault(id)).Where(text => text != null));
            List<IGrouping<string, string[]>> byText = values.GroupBy(ids => Join(English, ids)).Where(same => same.Key.Length > 0).ToList();
            foreach (IGrouping<string, string[]> same in byText)
                foreach (string locale in _names.Keys) _add(locale, "attribute_value", attribute + "=" + same.Key, Join(locale, same.First()));
            Report.Add($"attribute_value {attribute}: {byText.Count} valores");
        }

        /// <summary>"Blacksmith 3", como ItemDatasetBuilder grava.</summary>
        private void Unlocks(GameData data)
        {
            List<(string Job, int Level)> crafts = data.Rows("craft").Select(craft => (craft.Text("job"), Math.Max(1, craft.Int("level"))))
                .Where(craft => craft.Item1 != null && _names[English]["job"].ContainsKey(craft.Item1)).Distinct().ToList();
            foreach ((string job, int level) in crafts)
                foreach (string locale in _names.Keys)
                    if (_names[locale]["job"].TryGetValue(job, out string text)) _add(locale, "unlock", _names[English]["job"][job] + " " + level, text + " " + level);
            Report.Add($"unlock: {crafts.Count} valores");
        }

        private Dictionary<string, string> BySlug(string sheet, Func<string, string> text) =>
            _names[English][sheet].Keys.GroupBy(id => FareverDatasetBuilder.Slug(text(id))).ToDictionary(same => same.Key, same => same.First());

        private static IEnumerable<string> Labels(List<object> nodes) =>
            (nodes ?? new List<object>()).OfType<Dictionary<string, object>>().SelectMany(node => Labels(node.GetArray("children")).Prepend(node.GetString("label")));

        /// <summary>O mesmo nome, a menos do plural: "Golems" e "Golem".</summary>
        private static bool Same(string a, string b) => CreatureDatasetBuilder.Key(a).TrimEnd('s') == CreatureDatasetBuilder.Key(b).TrimEnd('s');

        private void Summarize(string kind, int total, SortedSet<string> missing) =>
            Report.Add($"{kind}: {total - missing.Count} de {total} títulos" + (missing.Count == 0 ? "" : "; sem tradução: " + string.Join(", ", missing)));
    }
}
