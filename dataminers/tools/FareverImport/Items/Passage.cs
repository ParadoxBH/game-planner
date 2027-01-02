using System.Collections.Generic;
using System.Linq;

namespace GamePlanner.Farever.Items
{
    /// <summary>
    /// Um trecho de descrição e o registro do jogo de onde ele vem, para achar o mesmo trecho em outro idioma. Whole é falso na
    /// habilidade que ficou só com o nome, porque a descrição dela tem marcador que não se resolve.
    /// </summary>
    public readonly record struct Passage(string Key, string Text, bool Skill = false, bool Whole = true)
    {
        /// <summary>A descrição do site: os parágrafos e, no fim, a lista de habilidades. Nulo sem nenhum trecho.</summary>
        public static string Join(IEnumerable<Passage> passages, GameWords words)
        {
            List<Passage> all = passages.ToList();
            List<string> parts = all.Where(passage => !passage.Skill).Select(passage => passage.Text).ToList();
            List<string> skills = all.Where(passage => passage.Skill).Select(passage => passage.Text).ToList();
            if (skills.Count > 0) parts.Add(words.Skills + "\n" + string.Join("\n", skills));
            return parts.Count == 0 ? null : string.Join("\n\n", parts);
        }
    }
}
