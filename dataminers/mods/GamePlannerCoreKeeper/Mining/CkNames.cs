using GamePlanner.Core.Text;
using I2.Loc;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Textos do jogo pelo I2 Localization, no idioma em que o jogo está (o pt-BR existe no jogo, embora não
    /// esteja no Localization.csv solto na pasta). Chaves usadas pelo próprio jogo:
    /// Items/&lt;ObjectID&gt;, Items/&lt;ObjectID&gt;Desc, ItemCategory/&lt;nome do bloco&gt;, Conditions/&lt;ConditionID&gt;.
    /// </summary>
    internal static class CkNames
    {
        /// <summary>Tradução da chave, sem rich text; null quando o termo não existe ou está vazio.</summary>
        public static string Translate(string term)
        {
            if (string.IsNullOrEmpty(term)) return null;
            try
            {
                if (!LocalizationManager.TryGetTranslation(term, out string text)) return null;
                return RichText.Strip(text);
            }
            catch
            {
                return null;
            }
        }

        public static string Item(ObjectID id) => Translate("Items/" + id);

        public static string ItemDescription(ObjectID id) => Translate("Items/" + id + "Desc");

        public static string Category(string blockName) => Translate("ItemCategory/" + blockName);

        public static string Rarity(Rarity rarity) => Translate("Rarity/" + rarity);

        /// <summary>
        /// Texto do efeito com o valor trocado por N ("+{0}% de dano" -> "+N% de dano"). Serve de rótulo do atributo.
        /// </summary>
        public static string Condition(ConditionID id)
        {
            string text = Translate("Conditions/" + id);
            return text?.Replace("{0}", "N").Replace("{1}", "N");
        }

        /// <summary>"CopperBar" -> "Copper Bar", para o que o jogo não traduz.</summary>
        public static string Humanize(string id)
        {
            if (string.IsNullOrEmpty(id)) return id;
            var sb = new System.Text.StringBuilder(id.Length + 8);
            for (int i = 0; i < id.Length; i++)
            {
                char c = id[i];
                if (i > 0 && char.IsUpper(c) && (char.IsLower(id[i - 1]) || char.IsDigit(id[i - 1]))) sb.Append(' ');
                sb.Append(c == '_' ? ' ' : c);
            }
            return sb.ToString();
        }
    }
}
