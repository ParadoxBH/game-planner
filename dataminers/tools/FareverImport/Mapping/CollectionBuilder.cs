using System.Collections.Generic;
using System.Linq;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Mapping
{
    /// <summary>
    /// Conjuntos do site. Nome e textos mudados lá ficam; a ordem é a daqui, e o membro acrescentado à mão vai para o fim do
    /// grupo dele.
    /// </summary>
    public sealed class CollectionBuilder
    {
        private readonly SiteContent _site;
        private readonly MinedDataset _dataset;

        public CollectionBuilder(SiteContent site, MinedDataset dataset)
        {
            _site = site;
            _dataset = dataset;
        }

        /// <summary>groups na ordem de exibição; o vazio não entra.</summary>
        public void Add(string extId, string name, string description, IEnumerable<(string Id, string Name, List<Reference> Members)> groups)
        {
            CollectionDoc saved = _site.Collections.GetValueOrDefault(extId);
            _dataset.Add(saved ?? new CollectionDoc(extId, name) { Description = description });

            int ordinal = 0;
            foreach ((string id, string title, List<Reference> members) in groups.Where(group => group.Members.Count > 0))
            {
                string groupId = extId + "." + id;
                CollectionGroupDoc group = _site.CollectionGroups.GetValueOrDefault(groupId)
                                           ?? new CollectionGroupDoc { ExtId = groupId, Name = title, Collections = { extId } };
                var added = group.Members.Where(member => !members.Any(ours => ours.Kind == member.Kind && ours.ExtId == member.ExtId)).ToList();
                group.Members = members.Concat(added).ToList();
                group.Ordinal = ordinal++;
                _dataset.Add(group);
            }
        }
    }
}
