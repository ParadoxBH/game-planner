using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Xml;
using System.Xml.Linq;

namespace GamePlanner.Farever.Source
{
    /// <summary>
    /// Textos de um idioma: lang/export_&lt;idioma&gt;.xml do res.pak, com uma seção por planilha do data.cdb, um elemento
    /// por linha (o id dela) e um por campo ("texts.name"). O inglês não tem arquivo: é o próprio data.cdb. Campo de
    /// lista (árvores de talento) fica de fora.
    /// </summary>
    public sealed class LangFile
    {
        private const string Pak = "res.pak";

        /// <summary>Os idiomas do jogo além do inglês, com o código que a API usa, igual ao do arquivo.</summary>
        private static readonly string[] Locales = { "pt-BR", "de", "es", "fr", "ja", "ko", "pl", "ru", "zh" };

        private readonly Dictionary<string, Dictionary<string, List<(string Path, string Text)>>> _sheets =
            new Dictionary<string, Dictionary<string, List<(string Path, string Text)>>>();

        public readonly string Locale;

        public static Dictionary<string, LangFile> LoadAll(string gameFolder)
        {
            using var pak = new PakFile(Path.Combine(gameFolder, Pak));
            return Locales.ToDictionary(locale => locale, locale =>
            {
                string entry = "lang/export_" + locale + ".xml";
                return new LangFile(locale, pak.Read(entry) ?? throw new InvalidDataException(entry + " não está em " + Pak + "."), entry);
            });
        }

        private LangFile(string locale, byte[] xml, string entry)
        {
            Locale = locale;
            try
            {
                using var stream = new MemoryStream(xml);
                foreach (XElement sheet in XDocument.Load(stream).Root.Elements("sheet"))
                {
                    var lines = _sheets[(string)sheet.Attribute("name")] = new Dictionary<string, List<(string Path, string Text)>>();
                    foreach (XElement line in sheet.Elements())
                        lines[line.Name.LocalName] = line.Elements().Where(field => field.Elements().All(inner => inner.Name == "br") && !string.IsNullOrWhiteSpace(field.Value))
                            .Select(field => (field.Name.LocalName, Text(field))).ToList();
                }
            }
            catch (XmlException e)
            {
                throw new InvalidDataException(entry + " em formato inesperado: " + e.Message, e);
            }
        }

        /// <summary>A quebra de linha vem como &lt;br/&gt;.</summary>
        private static string Text(XElement field) =>
            string.Concat(field.Nodes().Select(node => node is XElement ? "\n" : (node as XText)?.Value));

        public IEnumerable<string> Sheets => _sheets.Keys;

        /// <summary>Campos traduzidos de uma linha; vazio quando não há.</summary>
        public IEnumerable<(string Path, string Text)> Texts(string sheet, string id) =>
            _sheets[sheet].TryGetValue(id, out List<(string Path, string Text)> texts) ? texts : Enumerable.Empty<(string, string)>();
    }
}
