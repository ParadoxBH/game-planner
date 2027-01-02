using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using GamePlanner.Core.Api;
using GamePlanner.Core.Json;
using GamePlanner.Farever.Creatures;
using GamePlanner.Farever.Items;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Translations
{
    /// <summary>
    /// Nomes do site nos idiomas do jogo; os títulos em volta deles são de TitleTranslations. O conteúdo é casado pelo nome em inglês que tem no site: o que foi renomeado
    /// lá, ou nomeado por nós em português, não é nome do jogo e fica sem tradução.
    /// </summary>
    public sealed class NameTranslations
    {
        private const string English = "en";
        private const int BatchSize = 1000;

        private sealed class Translation : IJsonWritable
        {
            public string Kind, ExtId, Name;

            public void WriteJson(JsonWriter w) => w.BeginObject().Field("kind", Kind).Field("extId", ExtId).Field("name", Name).EndObject();
        }

        /// <summary>Recurso e tipo na API, e as planilhas do jogo em que o nome pode estar, na ordem de preferência.</summary>
        private static readonly (string Resource, string Kind, string[] Sheets)[] Sources =
        {
            ("items", "item", new[] { "item" }),
            ("entities", "entity", new[] { "unit", "item", "job" }),
            ("locations", "location", new[] { "zone", "activity" }),
            ("shops", "shop", new[] { "unit" }),
            ("spawn-points", "spawn_point", new[] { "zone", "activity", "unit" }),
        };

        private readonly SortedDictionary<string, List<Translation>> _byLocale = new SortedDictionary<string, List<Translation>>(StringComparer.Ordinal);

        /// <summary>Uma linha por tipo, e os nomes sem tradução.</summary>
        public readonly List<string> Report = new List<string>();

        public NameTranslations(GameData data, string api, string gameId)
        {
            Dictionary<string, Dictionary<string, string>> english = NamesIn(data);
            Dictionary<string, Dictionary<string, Dictionary<string, string>>> languages =
                LangFile.LoadAll(data.Folder).ToDictionary(pair => pair.Key, pair => NamesIn(data.In(pair.Value)));
            Dictionary<string, ILookup<string, string>> idsByName = english.ToDictionary(
                pair => pair.Key, pair => pair.Value.ToLookup(line => CreatureDatasetBuilder.Key(line.Value), line => line.Key));

            foreach ((string resource, string kind, string[] sheets) in Sources)
            {
                int matched = 0, named = 0;
                var missing = new SortedSet<string>(StringComparer.Ordinal);
                foreach ((string extId, string name) in SiteContent.Names(api, gameId, resource))
                {
                    named++;
                    string key = CreatureDatasetBuilder.Key(name);
                    string sheet = sheets.FirstOrDefault(candidate => idsByName[candidate].Contains(key));
                    if (sheet == null)
                    {
                        missing.Add(name);
                        continue;
                    }
                    matched++;
                    // Nome repetido no jogo: a linha de mesmo código, senão a primeira traduzida.
                    List<string> ids = idsByName[sheet][key].OrderByDescending(id => ItemDatasetBuilder.Id(id) == extId).ToList();
                    Add(English, kind, extId, name);
                    foreach ((string locale, Dictionary<string, Dictionary<string, string>> names) in languages)
                    {
                        List<string> texts = ids.Select(id => names[sheet].GetValueOrDefault(id)).Where(text => text != null).ToList();
                        Add(locale, kind, extId, texts.FirstOrDefault(text => CreatureDatasetBuilder.Key(text) != key) ?? texts.FirstOrDefault());
                    }
                }
                Report.Add($"{kind}: {matched} de {named} com nome do jogo" +
                           (missing.Count == 0 ? "" : "; sem par: " + string.Join(", ", missing.Take(40)) + (missing.Count > 40 ? "..." : "")));
            }
            var titles = new TitleTranslations(languages.Append(new KeyValuePair<string, Dictionary<string, Dictionary<string, string>>>(English, english))
                .ToDictionary(pair => pair.Key, pair => pair.Value), Add);
            titles.Build(data, api, gameId);
            Report.AddRange(titles.Report);
            foreach ((string locale, List<Translation> rows) in _byLocale) Report.Add(locale + ": " + rows.Count + " nomes");
        }

        /// <summary>Planilha -> código -> nome. O do item é montado como no envio dos itens (receita, pacote, criatura).</summary>
        private static Dictionary<string, Dictionary<string, string>> NamesIn(GameData data)
        {
            var items = new ItemDatasetBuilder(data, null, null, null);
            return Sources.SelectMany(source => source.Sheets).Concat(TitleTranslations.Sheets).Distinct().ToDictionary(sheet => sheet, sheet =>
                data.Lines(sheet).Select(line => (line.Key, Name: sheet == "item" ? items.Name(line.Key) : GameText.Name(line.Value)))
                    .Where(line => !string.IsNullOrWhiteSpace(line.Name)).ToDictionary(line => line.Key, line => line.Name));
        }

        private void Add(string locale, string kind, string extId, string name)
        {
            if (string.IsNullOrWhiteSpace(name)) return;
            if (!_byLocale.TryGetValue(locale, out List<Translation> rows)) _byLocale[locale] = rows = new List<Translation>();
            rows.Add(new Translation { Kind = kind, ExtId = extId, Name = Regex.Replace(name.Trim(), @"\s+", " ") });
        }

        /// <summary>Um JSON por idioma, para conferir.</summary>
        public void Export(string folder)
        {
            Directory.CreateDirectory(folder);
            foreach ((string locale, List<Translation> rows) in _byLocale)
                File.WriteAllText(Path.Combine(folder, locale + ".json"), new JsonWriter().Any(rows).ToString());
        }

        public void Upload(GamePlannerClient client, string gameId, CancellationToken cancel)
        {
            foreach ((string locale, List<Translation> rows) in _byLocale)
            {
                foreach (Translation[] batch in rows.Chunk(BatchSize))
                    client.Write("PUT", GamePlannerClient.ApiPrefix + "/games/" + GamePlannerClient.Segment(gameId) + "/translations/" + locale,
                        new JsonWriter().Any(batch).ToString(), cancel);
                Console.WriteLine(locale + ": enviado.");
            }
        }
    }
}
