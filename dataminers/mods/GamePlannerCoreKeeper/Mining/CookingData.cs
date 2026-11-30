using System.Collections.Generic;
using System.IO;
using System.Text;
using GamePlanner.Core.Json;
using GamePlanner.Core.Text;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Tudo que a fórmula da panela usa (CookedFoodCD e ConditionUIExtensions.GetConditionsOnConsume do jogo):
    ///
    /// 1. O prato é o turnsIntoFood do ingrediente primário. Primário é o único dos dois que for "sempre primário"
    ///    (planta dourada ou Starlight Nautilus); senão decide o sorteio fixo de FirstIngredientIsPrimary
    ///    (Unity.Mathematics.Random.CreateFromIndex com a semente id1*2+id2+87931 contra id2*2+id1+87931).
    /// 2. Efeitos = os conditionDataWhenCooked dos dois ingredientes; efeito repetido fica com o maior valor,
    ///    menos vida máxima permanente, que soma.
    /// 3. Efeito não permanente é multiplicado pela raridade do prato (comum 1, raro 1,25, épico 1,5) e por 1,15
    ///    quando os dois ingredientes são "sempre primários".
    ///
    /// Vai para a exportação como cooking.json; os mesmos dados também vão nos atributos dos itens.
    /// </summary>
    internal sealed class CookingData : IJsonWritable
    {
        public const int PrimarySeed = 87931;
        public const double RareMultiplier = 1.25;
        public const double EpicMultiplier = 1.5;
        public const double BothPrimaryMultiplier = 1.15;

        public readonly List<CookingIngredient> Ingredients = new List<CookingIngredient>();
        public readonly List<CookedFood> Foods = new List<CookedFood>();
        public readonly List<CookingCondition> Conditions = new List<CookingCondition>();

        /// <summary>Efeitos citados por algum item; preenche Conditions no fim da mineração.</summary>
        public readonly HashSet<ConditionID> UsedConditions = new HashSet<ConditionID>();

        public void WriteJson(JsonWriter w)
        {
            w.BeginObject();
            w.Name("formula").BeginObject()
                .Field("primarySeed", PrimarySeed)
                .Field("rareMultiplier", RareMultiplier)
                .Field("epicMultiplier", EpicMultiplier)
                .Field("bothPrimaryMultiplier", BothPrimaryMultiplier)
                .Field("summedConditions", new List<string> { ExtId.SnakeCase(ConditionID.IncreasedMaxHealthPermanent.ToString()) })
                .EndObject();
            w.Field("ingredients", Ingredients).Field("foods", Foods).Field("conditions", Conditions);
            w.EndObject();
        }
    }

    internal sealed class CookingIngredient : IJsonWritable
    {
        public string Id;
        public int ObjectId;
        public string Type;
        public string CooksInto;
        public bool AlwaysPrimary;
        public bool Obsolete;
        public readonly List<CookingEffect> Effects = new List<CookingEffect>();

        public void WriteJson(JsonWriter w) => w.BeginObject()
            .Field("id", Id)
            .Field("objectId", ObjectId)
            .Field("type", Type)
            .Field("cooksInto", CooksInto)
            .Field("alwaysPrimary", AlwaysPrimary)
            .Field("obsolete", Obsolete)
            .Field("effects", Effects)
            .EndObject();
    }

    internal sealed class CookingEffect : IJsonWritable
    {
        public readonly ConditionData Raw;
        public readonly ConditionData Cooked;

        public CookingEffect(ConditionData raw, ConditionData cooked) { Raw = raw; Cooked = cooked; }

        public void WriteJson(JsonWriter w)
        {
            w.BeginObject();
            Write(w, "raw", Raw);
            Write(w, "cooked", Cooked);
            w.EndObject();
        }

        private static void Write(JsonWriter w, string name, ConditionData data)
        {
            if (data.conditionID == ConditionID.None) return;
            // Duração ausente = efeito sem tempo (permanente ou instantâneo).
            w.Name(name).BeginObject()
                .Field("condition", ExtId.SnakeCase(data.conditionID.ToString()))
                .Field("value", data.value)
                .Field("duration", ItemMiner.HasDuration(data) ? data.duration : (double?)null)
                .EndObject();
        }
    }

    internal sealed class CookedFood : IJsonWritable
    {
        public string Id;
        public int ObjectId;
        public string Rare;
        public string Epic;

        public void WriteJson(JsonWriter w) => w.BeginObject()
            .Field("id", Id).Field("objectId", ObjectId).Field("rare", Rare).Field("epic", Epic).EndObject();
    }

    internal sealed class CookingCondition : IJsonWritable
    {
        public string Id;
        public string Label;
        public bool Permanent;
        public bool Negative;
        /// <summary>Valor em décimos no jogo (showDecimal); os valores deste arquivo são crus, como no jogo.</summary>
        public bool Decimal;

        public void WriteJson(JsonWriter w) => w.BeginObject()
            .Field("id", Id).Field("label", Label).Field("permanent", Permanent).Field("negative", Negative)
            .Field("decimal", Decimal).EndObject();
    }

    internal static class CookingExport
    {
        /// <summary>Grava cooking.json; null quando não há dados.</summary>
        public static string Write(CookingData data, string path)
        {
            if (data == null || data.Ingredients.Count == 0) return null;
            File.WriteAllText(path, JsonWriter.Serialize(data), new UTF8Encoding(false));
            return path;
        }
    }
}
