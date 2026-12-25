using System;
using System.Collections.Generic;
using System.Text;

namespace GamePlanner.Hytale.Source
{
    /// <summary>
    /// Textos do Server/Languages/&lt;idioma&gt;/*.lang: linhas "chave = valor"; uma barra invertida no fim continua o
    /// valor na linha seguinte. Nos assets a chave vem com o prefixo do arquivo ("server.items.X.name"); no .lang,
    /// sem ("items.X.name"). <see cref="Get"/> aceita as duas formas. O que falta no idioma cai para o en-US.
    /// </summary>
    public sealed class LangTable
    {
        public const string Fallback = "en-US";

        private readonly Dictionary<string, string> _texts = new Dictionary<string, string>(StringComparer.Ordinal);
        private readonly Dictionary<string, string> _fallback = new Dictionary<string, string>(StringComparer.Ordinal);

        public readonly string Locale;
        public int Count => _texts.Count;

        private LangTable(string locale) { Locale = locale; }

        public static LangTable Load(AssetArchive archive, string locale)
        {
            var table = new LangTable(locale);
            Read(archive, Fallback, table._fallback);
            if (!string.Equals(locale, Fallback, StringComparison.OrdinalIgnoreCase)) Read(archive, locale, table._texts);
            return table;
        }

        private static void Read(AssetArchive archive, string locale, Dictionary<string, string> into)
        {
            foreach (string path in archive.List("Server/Languages/" + locale + "/", ".lang"))
            {
                string file = AssetArchive.IdOf(path); // "server", "wordlists"...
                Parse(archive.ReadText(path), file, into);
            }
        }

        private static void Parse(string text, string file, Dictionary<string, string> into)
        {
            string[] lines = text.Replace("\r\n", "\n").Split('\n');
            for (int i = 0; i < lines.Length; i++)
            {
                string line = lines[i];
                if (line.Length == 0 || line[0] == '#') continue;
                int eq = line.IndexOf('=');
                if (eq <= 0) continue;
                string key = line[..eq].Trim();
                var value = new StringBuilder(line[(eq + 1)..].TrimStart());
                while (value.Length > 0 && value[^1] == '\\' && i + 1 < lines.Length)
                {
                    value.Length--;
                    value.Append('\n').Append(lines[++i]);
                }
                string final = value.ToString().Replace("\\n", "\n").Trim();
                into[key] = final;
                into[file + "." + key] = final;
            }
        }

        /// <summary>Texto da chave no idioma, ou en-US, ou null.</summary>
        public string Get(string key)
        {
            if (string.IsNullOrEmpty(key)) return null;
            if (_texts.TryGetValue(key, out string text) && text.Length > 0) return text;
            return _fallback.TryGetValue(key, out text) && text.Length > 0 ? text : null;
        }

        /// <summary>Só no idioma pedido (sem cair para o en-US): serve para contar o que falta traduzir.</summary>
        public bool HasOwn(string key) => key != null && _texts.ContainsKey(key);
    }
}
