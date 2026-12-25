using System;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>Nome legível para o que o jogo não traduz (biomas, prefabs): "Tile_Forest_Birch" -> "Forest Birch".</summary>
    public static class Names
    {
        private static readonly string[] DroppedPrefixes = { "Tile_", "Custom_" };

        public static string Humanize(string id)
        {
            if (string.IsNullOrEmpty(id)) return id;
            string name = id;
            foreach (string prefix in DroppedPrefixes)
                if (name.StartsWith(prefix, StringComparison.Ordinal) && name.Length > prefix.Length) name = name[prefix.Length..];
            name = Regex.Replace(name, "(?<=[a-z])(?=[A-Z])", " ");
            name = string.Join(" ", name.Split(new[] { '_', '.', ' ' }, StringSplitOptions.RemoveEmptyEntries));
            return CultureInfo.InvariantCulture.TextInfo.ToTitleCase(name);
        }

        /// <summary>
        /// Nome de um grupo de prefabs pela referência: o último trecho que diz algo, com o anterior quando o último
        /// é genérico ("Large", "001", "Floor"): "Monuments.Encounter.Zone1.Tier1.Outpost.*" -> "Outpost".
        /// </summary>
        public static string PrefabGroup(string reference)
        {
            string[] parts = reference.Replace(".*", "").Split('.', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) return reference;
            int last = parts.Length - 1;
            string name = parts[last];
            if (last > 0 && IsGeneric(name)) name = parts[last - 1] + " " + name;
            return Humanize(name);
        }

        private static bool IsGeneric(string part) =>
            part.All(char.IsDigit) || part.Length <= 2 ||
            Regex.IsMatch(part, "^(Small|Medium|Large|Huge|Tiny|Floor|Ceiling|Wall|Stage_?\\d+|Tier\\d+|Zone\\d+|Variant\\w*|Type_?\\d+)$",
                RegexOptions.IgnoreCase);
    }
}
