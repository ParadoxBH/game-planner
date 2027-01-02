using System;
using System.Collections.Generic;
using System.Linq;
using GamePlanner.Farever.Creatures;
using GamePlanner.Farever.Items;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Translations
{
    /// <summary>
    /// Descrições de itens e criaturas nos idiomas do jogo. A do site é montada com trechos do banco (texto, habilidades):
    /// cada trecho é achado nela e trocado pelo do idioma. A que foi reescrita no site tem trecho que não é do jogo e fica
    /// sem tradução.
    /// </summary>
    public sealed class DescriptionTranslations
    {
        private sealed class Texts
        {
            private readonly ItemDatasetBuilder _items;
            private readonly CreatureDatasetBuilder _creatures;
            public readonly GameWords Words;

            public Texts(GameData data)
            {
                _items = new ItemDatasetBuilder(data, null, null, null);
                _creatures = new CreatureDatasetBuilder(data, null, null, null);
                Words = GameWords.Of(data.Locale);
            }

            public List<Passage> Of(string sheet, IEnumerable<string> ids) =>
                ids.SelectMany(id => sheet == "item" ? _items.Passages(id) : _creatures.Passages(id)).ToList();
        }

        private readonly Texts _english;
        private readonly Dictionary<string, Texts> _languages;
        private readonly Action<string, string, string, string> _add;

        public readonly List<string> Report = new List<string>();

        /// <param name="languages">O banco em cada idioma, sem o inglês.</param>
        /// <param name="add">Recebe idioma, tipo, código e descrição.</param>
        public DescriptionTranslations(GameData english, Dictionary<string, GameData> languages, Action<string, string, string, string> add)
        {
            _english = new Texts(english);
            _languages = languages.ToDictionary(pair => pair.Key, pair => new Texts(pair.Value));
            _add = add;
        }

        /// <param name="idsOf">Registros do jogo que podem estar na descrição deste conteúdo.</param>
        public void Build(string kind, string sheet, IEnumerable<(string ExtId, string Name, string Description)> contents, Func<(string ExtId, string Name), IEnumerable<string>> idsOf)
        {
            int total = 0, partial = 0;
            var missing = new SortedSet<string>(StringComparer.Ordinal);
            foreach ((string extId, string name, string description) in contents)
            {
                if (string.IsNullOrWhiteSpace(description)) continue;
                total++;
                List<string> ids = idsOf((extId, name)).ToList();
                if (Split(description.Replace("\r\n", "\n").Trim(), _english.Of(sheet, ids)) is not { } found)
                {
                    missing.Add(name ?? extId);
                    continue;
                }
                bool whole = true;
                foreach ((string locale, Texts texts) in _languages)
                {
                    ILookup<string, Passage> byKey = texts.Of(sheet, ids).ToLookup(passage => passage.Key);
                    string text = string.Concat(found.Select(piece =>
                    {
                        if (piece.From is not { } from) return piece.Text.Replace(_english.Words.Skills, texts.Words.Skills);
                        Passage translated = byKey[from.Key].FirstOrDefault();
                        if (translated.Text != null && (translated.Whole || !from.Whole)) return translated.Text;
                        whole = false;
                        return from.Text;
                    }));
                    _add(locale, kind, extId, text);
                }
                if (!whole) partial++;
            }
            Report.Add($"{kind}: {total - missing.Count} de {total} descrições" + (partial == 0 ? "" : $", {partial} com trecho em inglês em algum idioma") +
                       (missing.Count == 0 ? "" : "; diferente do jogo: " + string.Join(", ", missing.Take(40)) + (missing.Count > 40 ? "..." : "")));
        }

        /// <summary>Os trechos do jogo na ordem do texto e, entre eles, só quebra de linha e o título da lista; nulo se há algo mais.</summary>
        private List<(string Text, Passage? From)> Split(string text, List<Passage> passages)
        {
            var pieces = new List<(string Text, Passage? From)>();
            string heading = _english.Words.Skills + "\n";
            bool any = false;
            for (int at = 0; at < text.Length;)
            {
                string rest = text.Substring(at);
                Passage passage = passages.Where(each => rest.StartsWith(each.Text, StringComparison.Ordinal)).OrderByDescending(each => each.Text.Length).FirstOrDefault();
                string piece = passage.Text ?? (rest[0] == '\n' ? "\n" : rest.StartsWith(heading, StringComparison.Ordinal) ? heading : null);
                if (piece == null) return null;
                pieces.Add((piece, passage.Text == null ? null : passage));
                any |= passage.Text != null;
                at += piece.Length;
            }
            return any ? pieces : null;
        }
    }
}
