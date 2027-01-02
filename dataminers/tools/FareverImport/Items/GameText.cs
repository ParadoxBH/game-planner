using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Items
{
    /// <summary>
    /// Troca os marcadores dos textos do jogo: [Strength] cita outro registro e ::var1%:: é um número. Texto com
    /// marcador que não se resolve volta nulo, para não mostrar código nem inventar valor.
    /// </summary>
    public sealed class GameText
    {
        /// <summary>Planilhas que um [marcador] pode citar.</summary>
        private static readonly string[] Named =
            { "attribute", "zone", "job", "gameTerm", "statusType", "skill", "unit", "item", "gameBeat", "affinity", "itemType" };

        private readonly Dictionary<string, JsonElement>[] _named;
        private readonly Dictionary<string, JsonElement> _skills;
        private readonly Dictionary<string, JsonElement> _items;

        public GameText(GameData data)
        {
            _named = Named.Select(data.Lines).ToArray();
            _skills = data.Lines("skill");
            _items = data.Lines("item");
        }

        /// <summary>O nome fica na coluna name ou em texts.name, como texto ou como { v, plural }.</summary>
        public static string Name(JsonElement line)
        {
            foreach (JsonElement? holder in new[] { line.Get("texts"), line })
            {
                string name = holder?.Text("name") ?? holder?.Get("name")?.Text("v");
                if (!string.IsNullOrWhiteSpace(name)) return name.Trim();
            }
            return null;
        }

        public string SkillName(string id) =>
            id != null && _skills.TryGetValue(id, out JsonElement skill) ? Resolve(Name(skill), token => SkillToken(skill, token)) : null;

        /// <summary>Campo de texto do item, herdado de texts.inherit quando ele não tem o seu.</summary>
        public string ItemText(JsonElement item, string field)
        {
            for (int depth = 0; depth < 5; depth++)
            {
                if (item.Get("texts") is not { } texts) return null;
                if (texts.Text(field) is { } text && !string.IsNullOrWhiteSpace(text)) return text.Trim();
                if (texts.Text("inherit") is not { } parent || !_items.TryGetValue(parent, out item)) return null;
            }
            return null;
        }

        public string Item(JsonElement item, string field) => Resolve(ItemText(item, field), token => ItemToken(item, token));

        /// <summary>Texto só com [marcadores].</summary>
        public string Plain(string text) => Resolve(text, _ => null);

        /// <summary>Descrição da habilidade; dano e cura dependem do personagem e saem sem número.</summary>
        public string Skill(string id) =>
            _skills.TryGetValue(id, out JsonElement skill) ? Resolve(skill.Get("texts")?.Text("desc"), token => SkillToken(skill, token)) : null;

        private string Resolve(string text, Func<string, string> token)
        {
            if (string.IsNullOrWhiteSpace(text)) return null;
            bool failed = false;
            string Replace(string value)
            {
                if (value == null) failed = true;
                return value ?? "";
            }
            text = Regex.Replace(text, "::(.+?)::", match => Replace(token(match.Groups[1].Value)));
            text = Regex.Replace(text, @"\[(\w+)\]", match => Replace(Reference(match.Groups[1].Value)));
            return failed || text.Contains("::") ? null : text.Trim();
        }

        private string Reference(string id)
        {
            foreach (Dictionary<string, JsonElement> sheet in _named)
                if (sheet.TryGetValue(id, out JsonElement line) && Name(line) is { } name) return name;
            return null;
        }

        private string ItemToken(JsonElement item, string token)
        {
            JsonElement affix = item.Items("affixes").ElementAtOrDefault(token.StartsWith("afx_atb", StringComparison.Ordinal) &&
                                                                          int.TryParse(token.AsSpan(7), out int index) ? index : 0);
            JsonElement effect = item.Get("props")?.Items("effects").FirstOrDefault() ?? default;
            JsonElement resource = effect.Items("resource").FirstOrDefault();
            if (token.StartsWith("afx_atb", StringComparison.Ordinal))
                return affix.Get("target")?.Text("attribute") is { } attribute ? Reference(attribute) : null;
            switch (token)
            {
                case "afx_val": return Number(affix.Number("val"));
                case "status_dur": return Duration(effect.Items("status").FirstOrDefault().Number("duration"));
                case "effect_val": return Number(resource.Number("amount"));
                case "effect_atb": return resource.Text("res") is { } id ? Reference(id) : null;
                case "effect_dur": return Duration(resource.Number("duration"));
                case "ref_skill": return SkillName(item.Get("props")?.Get("ref")?.Text("skill"));
                default: return null;
            }
        }

        private string SkillToken(JsonElement skill, string token)
        {
            Match reference = Regex.Match(token, @"^(ref\d?)_(.+)$");
            if (reference.Success)
            {
                string id = skill.Get("texts")?.Get("refs")?.Text(reference.Groups[1].Value);
                return id != null && _skills.TryGetValue(id, out JsonElement target) ? SkillToken(target, reference.Groups[2].Value) : null;
            }
            if (token == "name") return Name(skill);
            if (Regex.IsMatch(token, @"^dmgs?\d?$")) return "damage";
            if (token == "heal") return "health";
            if (token == "duration") return Duration(skill.Number("duration"));

            bool percent = token.EndsWith('%');
            string key = token.TrimEnd('%');
            double? value = skill.Get("vars")?.Number(key);
            if (value == null && Regex.Match(key, @"^val(\d?)$") is { Success: true } affixToken)
            {
                int index = affixToken.Groups[1].Length == 0 ? 0 : affixToken.Groups[1].Value[0] - '1';
                JsonElement affix = skill.Items("affixes").ElementAtOrDefault(Math.Max(0, index));
                // Os outros afixos guardam o valor como multiplicador, não como o número que o texto mostra.
                if (affix.Text("ref") is "TAttribute_Flat" or "TAttribute_ARatio") value = affix.Number("val");
            }
            if (value == null) return null;
            if (percent) return Number(value * 100) + "%";
            return key == "time" ? Duration(value) : Number(value);
        }

        private static string Number(double? value) => value?.ToString("0.##", CultureInfo.InvariantCulture);

        private static string Duration(double? seconds) =>
            seconds is not > 0 ? null
            : seconds >= 3600 && seconds % 3600 == 0 ? Number(seconds / 3600) + "h"
            : seconds >= 60 && seconds % 60 == 0 ? Number(seconds / 60) + "min"
            : Number(seconds) + "s";
    }
}
