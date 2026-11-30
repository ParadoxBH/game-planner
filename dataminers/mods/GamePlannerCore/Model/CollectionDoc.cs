using System.Collections.Generic;
using GamePlanner.Core.Json;

namespace GamePlanner.Core.Model
{
    /// <summary>
    /// Coleção (no site: "Conjuntos"), como "Armas" ou "Monstros". Os membros ficam nos grupos
    /// (<see cref="CollectionGroupDoc"/>), que apontam para a coleção pelo código.
    /// </summary>
    public sealed class CollectionDoc : ContentDoc
    {
        public override string Resource => "collections";
        public override string Kind => ContentKinds.Collection;

        public CollectionDoc() { }

        public CollectionDoc(string extId, string name, string summary = null)
        {
            ExtId = extId; Name = name; Summary = summary;
        }

        protected override void WriteSpecific(JsonWriter w) { }
    }

    /// <summary>
    /// Grupo de uma coleção, como "Espadas" dentro de "Armas". Members são os alvos, de qualquer tipo, na ordem
    /// de exibição e sem repetição. Ordinal é a posição do grupo dentro da coleção (nulo = fim, alfabético).
    /// </summary>
    public sealed class CollectionGroupDoc : ContentDoc
    {
        public List<string> Collections = new List<string>();
        public List<Reference> Members = new List<Reference>();
        public int? Ordinal;

        public override string Resource => "collection-groups";
        public override string Kind => ContentKinds.CollectionGroup;

        protected override void WriteSpecific(JsonWriter w)
        {
            w.Field("collections", Collections)
                .Field("members", Members)
                .Field("ordinal", Ordinal);
        }
    }
}
