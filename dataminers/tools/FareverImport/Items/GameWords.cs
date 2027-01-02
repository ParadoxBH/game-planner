using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace GamePlanner.Farever.Items
{
    /// <summary>
    /// O que esta ferramenta escreve dentro de um texto do jogo, no idioma dele: o título da lista de habilidades, o nome do
    /// dano e da cura, que saem sem número, as unidades de tempo e o separador decimal.
    /// </summary>
    public sealed class GameWords
    {
        public const string English = "en";

        /// <summary>Lugar do dano e da cura no texto, até as regras do idioma passarem por ele.</summary>
        public const string Damage = "\uE000", Health = "\uE001";

        private static readonly Dictionary<string, GameWords> ByLocale = new Dictionary<string, GameWords>
        {
            [English] = new GameWords("Skills:", "damage", "health", "h", "min", "s", "."),
            ["pt-BR"] = new GameWords("Habilidades:", "dano", "vida", "h", "min", "s", ",",
                ("D de dano", "D"), (@"H d[ea] (?=\[Health\])", ""), (" (?:em|por) H", "")),
            ["de"] = new GameWords("Fertigkeiten:", "Schaden", "Leben", " Std.", " Min.", " Sek.", ",",
                ("D Schaden", "D"), (@"H (?=\[Health\]|Heilung)", ""), (" um H", ""), ("Heilt H", "Heilt")),
            ["es"] = new GameWords("Habilidades:", "daño", "vida", " h", " min", " s", ",",
                ("D del? daño", "D"), ("H de salud", "H"), (@"H de (?=\[Health\])", ""),
                (@"(aliados(?: cercanos| dentro del área| en el área)?|cercano|\b[Tt]e cur\w+|curarte) H", "$1")),
            ["fr"] = new GameWords("Compétences :", "des dégâts", "de la vie", " h", " min", " s", ",",
                ("D (?:points de|de|des) dégâts", "D"), (" de D", " de dégâts"), (@"H (?=\[Health\])", ""), ("rend de H", "rend H"),
                (",? (?:à hauteur de|équivalents à|de) H", "")),
            ["ja"] = new GameWords("スキル:", "ダメージ", "体力", "時間", "分", "秒", ".",
                ("D分のダメージ", "D"), ("をH回復", "を回復"), ("H回復", "Hを回復")),
            ["ko"] = new GameWords("기술:", "피해", "생명력", "시간", "분", "초", ".",
                ("D의 피해", "D"), (@"H의 (?=\[Health\])", ""), ("H ?(?:만큼|씩)? ?치유", "치유")),
            ["pl"] = new GameWords("Umiejętności:", "obrażenia", "zdrowie", " godz.", " min", " s", ",",
                ("D obrażeń magicznych", "D magiczne"), ("D obrażeń obszarowych", "D obszarowe"), ("D obrażeń", "D"), ("H zdrowia", "H"), ("przywrócenie H", "przywrócenie zdrowia"),
                (@" o H|: H| \(H\)", "")),
            ["ru"] = new GameWords("Навыки:", "урон", "здоровье", " ч", " мин", " с", ",",
                ("D магического урона", "магический урон"), (@"D(?: ед\.)? урона", "D"), (@"H ед\. здоровья", "H"), (@"H ед\. параметра ", ""),
                (@"H (?=\[Health\])", ""), (@" (?:на|в размере) H ед\.", "."), (" (?:на|в размере) H", ""), ("исцеляющий вам H", "исцеляющий вас"),
                (@"([Ии]сцеля\w+|злечива\w+) H", "$1")),
            ["zh"] = new GameWords("技能：", "伤害", "生命值", "小时", "分钟", "秒", ".",
                ("D点?(魔法)?伤害", "$1D"), ("D(?=持续毒伤)", ""), ("H点?生命值", "H"), ("H点治疗", "治疗"), (@"H层?(?=\[Health\])", ""), ("治疗H", "治疗")),
        };

        private readonly string _damage, _health;
        private readonly (Regex Pattern, string Replacement)[] _rules;

        public readonly string Skills, Hour, Minute, Second, Decimal;

        /// <param name="rules">
        /// D é o dano e H a cura: sem o número, "causa D de dano" e "cura aliados em H" repetem a palavra ou perdem o sentido.
        /// </param>
        private GameWords(string skills, string damage, string health, string hour, string minute, string second, string separator,
            params (string Pattern, string Replacement)[] rules)
        {
            (Skills, _damage, _health, Hour, Minute, Second, Decimal) = (skills, damage, health, hour, minute, second, separator);
            _rules = rules.Select(rule => (new Regex(Mark(rule.Pattern)), Mark(rule.Replacement))).ToArray();
        }

        private static string Mark(string rule) => Regex.Replace(rule, "[DH]", match => match.Index + 1 < rule.Length && char.IsAsciiLetterLower(rule[match.Index + 1])
            ? match.Value : match.Value == "D" ? Damage : Health);

        public static GameWords Of(string locale) => ByLocale[locale];

        /// <summary>Põe as palavras no lugar de Damage e Health. Os [marcadores] ainda estão no texto.</summary>
        public string Write(string text) =>
            _rules.Aggregate(text, (current, rule) => rule.Pattern.Replace(current, rule.Replacement)).Replace(Damage, _damage).Replace(Health, _health);
    }
}
