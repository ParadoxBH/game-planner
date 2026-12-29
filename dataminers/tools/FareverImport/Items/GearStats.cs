using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Items
{
    /// <summary>
    /// Atributos e preço de venda dos equipamentos num nível. As curvas (aptitude.atbScaling), as proporções por peça
    /// (itemType.atbRatio) e as constantes são do data.cdb; a conta é do código do jogo e foi refeita aqui, conferida
    /// contra os valores que o MetaForge publica.
    /// </summary>
    public sealed class GearStats
    {
        private const double CurveSteps = 49; // níveis 1 a 50
        private const double HealthPerVitality = 3;
        private const string DefaultFaction = "World";

        /// <summary>Quanto o fator da raridade pesa no preço. Não está no banco: 1 + 0,2 × fator bate nas cinco raridades.</summary>
        private const double RarityPriceWeight = 0.2;

        private static readonly string[] Rarities = { "Common", "Uncommon", "Rare", "Epic", "Legendary" };

        private readonly Dictionary<string, JsonElement> _types;
        private readonly Dictionary<string, JsonElement> _aptitudes;
        private readonly Dictionary<string, JsonElement> _rarities;
        private readonly string[] _groups;
        private readonly double _ratioStart, _ratioEnd, _severalAptitudes, _expectedReduction, _priceBase;
        private readonly JsonElement _armorCurve;

        public readonly int MaxLevel;

        public GearStats(GameData data)
        {
            _types = data.Lines("itemType");
            _aptitudes = data.Lines("aptitude");
            _rarities = data.Lines("rarity");
            _groups = data.FlagNames("aptitude@atbScaling", "statGroup");
            Dictionary<string, JsonElement> constants = data.Lines("constant");
            double Constant(string id) => constants[id].Get("v")?.Number("float") ?? throw new InvalidOperationException("Constante sem valor: " + id);
            double[] bounds = constants["GearStatsRatio_Scaling_Bounds"].Get("v").Value.Items("floats").Select(value => value.Number("v").Value).ToArray();
            (_ratioStart, _ratioEnd) = (bounds[0], bounds[1]);
            _severalAptitudes = Constant("GearStats_BiAptitudesScale");
            _expectedReduction = Constant("Armor_ExpectedReduction");
            MaxLevel = (int)Constant("MaxLevel");
            _priceBase = constants["SellPrice"].Get("v").Value.Items("group").First(value => value.Text("id") == "LootBase").Get("v").Value.Number("int").Value;
            // A curva de armadura de referência é a da classe com a redução esperada; as outras são proporcionais.
            _armorCurve = _aptitudes.Values.Where(line => line.Get("props")?.Number("armorReduction") == _expectedReduction)
                .SelectMany(line => Scalings(line, "Armor")).First();
        }

        /// <summary>Atributo do jogo -> valor, já arredondado. Vazio para o que não tem atributos.</summary>
        public Dictionary<string, double> Of(JsonElement item, int level)
        {
            var stats = new Dictionary<string, double>();
            List<JsonElement> aptitudes = item.Items("aptitudes").Select(aptitude => aptitude.Text("ref"))
                .Where(id => id != null && _aptitudes.ContainsKey(id)).Select(id => _aptitudes[id]).ToList();
            string rarity = item.Text("rarity");
            if (aptitudes.Count == 0 || !_rarities.TryGetValue(rarity ?? "", out JsonElement rarityLine)) return stats;

            double step = level - 1 + (rarityLine.Get("props")?.Number("iLevelBonus") ?? 0) / 10;
            double overall = Exponential(_ratioStart, _ratioEnd, step);
            string faction = item.Text("faction") ?? DefaultFaction;
            List<double> reductions = aptitudes.Select(line => line.Get("props")?.Number("armorReduction")).OfType<double>().ToList();
            bool classGear = reductions.Count > 0;
            void Add(JsonElement scaling, double value)
            {
                string attribute = scaling.Text("sourceAtb") ?? scaling.Text("endAtb");
                stats[attribute] = stats.GetValueOrDefault(attribute) + value;
            }

            // Uncommon de classe tem um dos dois: de uma classe, vitalidade; de duas, os atributos principais.
            bool uncommon = classGear && rarity == "Uncommon";
            double primary = uncommon && aptitudes.Count == 1 ? 0 : Ratio(item, "primary", rarity);
            double vitality = uncommon && aptitudes.Count > 1 ? 0 : Ratio(item, "vitality", rarity);
            double ratings = Ratio(item, "ratings", rarity);

            List<JsonElement> health = aptitudes.SelectMany(line => Applicable(line, "Vitality", rarity, faction).Take(1)).ToList();
            foreach (JsonElement scaling in health) Add(scaling, Curve(scaling, step) / HealthPerVitality * overall * vitality / health.Count);
            foreach (JsonElement line in aptitudes)
            {
                foreach (JsonElement scaling in Applicable(line, "Primary", rarity, faction))
                    Add(scaling, Curve(scaling, step) * overall * primary * (aptitudes.Count > 1 ? _severalAptitudes : 1));
                foreach (JsonElement scaling in Applicable(line, "Ratings", rarity, faction).Take(1))
                    Add(scaling, Curve(scaling, step) * ratings / aptitudes.Count);
            }
            if (classGear)
            {
                double start = _armorCurve.Number("start").Value, end = _armorCurve.Number("end").Value;
                Add(_armorCurve, (start + (end - start) * step / CurveSteps) * Ratio(item, "armor", rarity)
                                 * Weight(reductions.Average()) / Weight(_expectedReduction));
            }
            return stats.Select(pair => (pair.Key, Value: Math.Round(pair.Value, MidpointRounding.AwayFromZero)))
                .Where(pair => pair.Value > 0).ToDictionary(pair => pair.Key, pair => pair.Value);
        }

        /// <summary>Nulo quando a peça não tem fator de preço.</summary>
        public double? SellPrice(JsonElement item, int level)
        {
            double? type = Lineage(item).Select(line => line.Get("props")?.Number("sellPriceFactor")).FirstOrDefault(value => value != null);
            if (type == null || !_rarities.TryGetValue(item.Text("rarity") ?? "", out JsonElement rarity)) return null;
            return Math.Floor(_priceBase * level * type.Value * (1 + RarityPriceWeight * (rarity.Get("props")?.Number("sellPriceFactor") ?? 1)) + 1e-9);
        }

        private static double Weight(double reduction) => reduction / (1 - reduction);

        private static double Curve(JsonElement scaling, double step) => Exponential(scaling.Number("start").Value, scaling.Number("end").Value, step);

        private static double Exponential(double start, double end, double step) => start * Math.Pow(end / start, step / CurveSteps);

        private IEnumerable<JsonElement> Scalings(JsonElement aptitude, string group) =>
            aptitude.Items("atbScaling").Where(scaling => _groups[scaling.Int("statGroup")] == group);

        private IEnumerable<JsonElement> Applicable(JsonElement aptitude, string group, string rarity, string faction) =>
            Scalings(aptitude, group).Where(scaling =>
            {
                JsonElement? conditions = scaling.Get("conds");
                if (conditions?.Text("minRarity") is { } min && Array.IndexOf(Rarities, rarity) < Array.IndexOf(Rarities, min)) return false;
                List<string> factions = conditions?.Items("factions").Select(line => line.Text("ref")).ToList();
                return factions == null || factions.Count == 0 || factions.Contains(faction);
            });

        /// <summary>A proporção da peça ou do tipo de que ela herda, com a exceção da raridade.</summary>
        private double Ratio(JsonElement item, string field, string rarity)
        {
            foreach (JsonElement type in Lineage(item))
            {
                JsonElement? exception = (type.Get("props")?.Items("rarities") ?? Enumerable.Empty<JsonElement>())
                    .Where(line => line.Text("rarity") == rarity).Select(line => line.Get("atbRatio")).FirstOrDefault();
                if ((exception?.Number(field) ?? type.Get("atbRatio")?.Number(field)) is { } value) return value;
            }
            return 0;
        }

        private IEnumerable<JsonElement> Lineage(JsonElement item)
        {
            for (string id = item.Text("type"); id != null && _types.TryGetValue(id, out JsonElement type); id = type.Text("inherit")) yield return type;
        }
    }
}
