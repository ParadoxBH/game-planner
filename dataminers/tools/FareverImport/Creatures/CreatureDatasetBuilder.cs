using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Farever.Items;
using GamePlanner.Farever.Mapping;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Creatures
{
    /// <summary>
    /// Loot e status das criaturas, somados às entidades que o site já tem (casadas pelo nome), mais os chefes e as
    /// criaturas de masmorra, do Códice e invocadas por Soulstone, que não estão no mapa.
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

        private readonly SiteContent _site;
        private readonly MinedDataset _dataset;
        private readonly LootTables _loot;
        private readonly Bestiary _bestiary;
        private readonly Dictionary<string, JsonElement> _items;
        private readonly Portraits _portraits;
        private readonly GameText _text;
        private readonly GameWords _words;

        /// <summary>Tipo da criatura no jogo -> família no site. Tipo fora daqui fica sem família.</summary>
        private static readonly Dictionary<string, string> Families = new Dictionary<string, string>
        {
            ["Bagon"] = "family-bagon", ["Bat"] = "family-blackbird", ["Bee"] = "family-bee", ["Boar"] = "family-boar", ["Coyote"] = "family-wolf",
            ["Crab"] = "family-crab", ["Crimson"] = "family-crimson", ["Critter"] = "critter", ["Demon"] = "family-demon", ["Feline"] = "family-feline",
            ["Kobold"] = "family-kobold", ["Manfish"] = "family-manfish", ["Ogre"] = "family-crimson", ["Skunk"] = "family-skunk", ["Slime"] = "family-slime",
            ["Spirit"] = "family-spirit", ["Sprouts"] = "family-sprout", ["Swarowl"] = "family-blackbird", ["Ursid"] = "family-bear", ["Wolf"] = "family-wolf",
            ["Worm"] = "family-worm",
        };

        private readonly Dictionary<string, Bestiary.Unit> _units;
        private IReadOnlySet<string> _placed = new HashSet<string>();
        private readonly Dictionary<string, string> _entityByName = new Dictionary<string, string>();

        /// <summary>Itens citados nos drops.</summary>
        public readonly HashSet<string> UsedItems = new HashSet<string>();

        public CreatureDatasetBuilder(GameData data, SiteContent site, MinedDataset dataset, Portraits portraits)
        {
            _site = site;
            _dataset = dataset;
            _portraits = portraits;
            _text = new GameText(data);
            _words = GameWords.Of(data.Locale);
            _bestiary = new Bestiary(data);
            _units = _bestiary.Named().ToDictionary(unit => unit.Id);
            _loot = new LootTables(data);
            _items = data.Lines("item");
        }

        /// <summary>Nulo para criatura sem nome.</summary>
        public Bestiary.Unit Unit(string id) => _units.GetValueOrDefault(id);

        /// <summary>Entidade do site que representa a criatura; vale depois do Build.</summary>
        public string EntityOf(string unit) => Unit(unit) is { } known ? _entityByName.GetValueOrDefault(Key(known.Name)) : null;

        /// <summary>Criaturas do jogo com esse nome, sem ligar para maiúsculas e espaços.</summary>
        public IEnumerable<Bestiary.Unit> Named(string name) => _units.Values.Where(unit => Key(unit.Name) == Key(name));

        /// <summary>placed: criaturas de masmorra, do Códice ou invocadas; todas precisam de entidade.</summary>
        public void Build(IReadOnlySet<string> placed)
        {
            _placed = placed;
            foreach (AttributeDefinitionDoc definition in Definitions)
                if (!_site.Attributes.Contains(definition.Key)) _dataset.Define(definition);
            ILookup<string, Bestiary.Unit> units = _units.Values.ToLookup(unit => Key(unit.Name));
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
                if (bosses.Count == 0)
                {
                    if (group.Any(unit => placed.Contains(unit.Id))) AddMissing(group.ToList());
                    continue;
                }
                if (!_site.Categories.Contains(Bosses) && !_dataset.Contains("categories", Bosses)) _dataset.Add(new CategoryDoc(Bosses, "Chefes", CategoryDoc.ForEntity));
                Add(new EntityDoc
                {
                    ExtId = "creature." + FareverDatasetBuilder.Slug(bosses[0].Name),
                    Name = bosses[0].Name,
                    Categories = { MarkerCatalog.Creatures, Bosses },
                }, bosses);
            }
        }

        /// <summary>Há nome com espaço dobrado no jogo.</summary>
        internal static string Key(string name) => Regex.Replace(name.Trim(), @"\s+", " ").Replace('’', '\'').ToLowerInvariant();

        private void AddMissing(List<Bestiary.Unit> named)
        {
            List<Bestiary.Unit> units = OnMap(named, elite: false);
            var entity = new EntityDoc
            {
                ExtId = "creature." + FareverDatasetBuilder.Slug(units[0].Name),
                Name = Regex.Replace(units[0].Name, @"\s+", " "),
                Categories = { MarkerCatalog.Creatures },
            };
            string group = units.All(unit => unit.Flags.Contains("Elite")) ? Elite : Family(units[0]);
            if (group != null) entity.Categories.Add(group);
            Add(entity, units);
        }

        /// <summary>Os tipos de golem juntam golens e elementais; o código diz qual é.</summary>
        private static string Family(Bestiary.Unit unit) =>
            unit.Id.StartsWith("Elemental", StringComparison.Ordinal) ? "family-elemental"
            : unit.Id.StartsWith("Golem", StringComparison.Ordinal) ? "family-golem"
            : Families.GetValueOrDefault(unit.Line.Text("type") ?? "");

        private static List<Bestiary.Unit> DungeonBosses(IEnumerable<Bestiary.Unit> units) =>
            units.Where(unit => unit.Flags.Contains("Boss") && unit.Name.Any(char.IsLetter) && !unit.Flags.Contains("NoLoot")
                                && unit.LootTables().Any()).ToList();

        /// <summary>Com mais de uma criatura do mesmo nome, ficam as que estão postas em algum lugar e, delas, as do mapa.</summary>
        private List<Bestiary.Unit> OnMap(List<Bestiary.Unit> units, bool elite)
        {
            units = Prefer(units, unit => _placed.Contains(unit.Id));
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
            if (string.IsNullOrWhiteSpace(entity.Description)) entity.Description = Description(units);
            if (!_site.HasIcon(entity)) entity.IconImage = units.Select(unit => _portraits.Of(unit.Line)).FirstOrDefault(icon => icon != null);
            _dataset.Add(entity);
            _entityByName[Key(units[0].Name)] = entity.ExtId;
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

        /// <summary>O texto da primeira que tem e as habilidades com nome de todas.</summary>
        private string Description(List<Bestiary.Unit> units)
        {
            List<Passage> all = units.SelectMany(unit => Passages(unit.Id)).ToList();
            return Passage.Join(all.Where(passage => !passage.Skill).Take(1).Concat(all.Where(passage => passage.Skill).DistinctBy(skill => skill.Text)), _words);
        }

        /// <summary>Os trechos da descrição de uma criatura. Só usa o banco do jogo: vale num GameData traduzido, sem site nem dataset.</summary>
        public IEnumerable<Passage> Passages(string id)
        {
            if (Unit(id) is not { } unit) yield break;
            if (_text.Plain(unit.Line.Get("texts")?.Text("desc")) is { } text) yield return new Passage("unit:" + id, text);
            foreach (string skill in unit.Skills())
                if (_text.SkillPassage(skill) is { } passage) yield return passage;
        }

        /// <summary>Todo valor que Rank devolve.</summary>
        public static readonly string[] Ranks = { "Chefe", "Subchefe", "Elite", "Único", "Comum" };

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
            var best = new Dictionary<(string Item, string Condition), LootChance>();
            foreach (Bestiary.Unit unit in units)
            {
                for (int level = unit.Level; level <= unit.MaxLevel; level++)
                {
                    foreach (((string Item, string Condition) item, LootChance drop) in _loot.Of(unit, level))
                    {
                        best[item] = best.TryGetValue(item, out LootChance other)
                            ? new LootChance(Math.Max(other.Chance, drop.Chance), Math.Min(other.Min, drop.Min), Math.Max(other.Max, drop.Max))
                            : drop;
                    }
                }
            }

            WriteDrops(entity.Drops, best);
        }

        /// <summary>Troca os drops de itens do jogo; o que o site tem além deles fica.</summary>
        public void WriteDrops(List<Drop> drops, Dictionary<(string Item, string Condition), LootChance> best)
        {
            HashSet<string> ours = _items.Keys.Select(ItemDatasetBuilder.Id).ToHashSet();
            drops.RemoveAll(drop => drop.Target.Kind == ContentKinds.Item && ours.Contains(drop.Target.ExtId));
            foreach (((string item, string condition), LootChance drop) in best.OrderBy(pair => pair.Key.Condition != null)
                         .ThenByDescending(pair => pair.Value.Chance).ThenBy(pair => pair.Key.Item, StringComparer.Ordinal))
            {
                if (!_items.ContainsKey(item)) continue;
                UsedItems.Add(item);
                drops.Add(new Drop(Reference.Item(ItemDatasetBuilder.Id(item)), drop.Min, drop.Max > drop.Min ? drop.Max : null, Math.Round(drop.Chance, 6)) { Condition = condition });
            }
        }
    }
}
