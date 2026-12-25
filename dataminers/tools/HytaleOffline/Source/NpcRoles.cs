using System;
using System.Collections.Generic;
using System.Text.Json.Nodes;

namespace GamePlanner.Hytale.Source
{
    /// <summary>
    /// Papéis de NPC (Server/NPC/Roles) com a herança do jogo, que não é a de "Parent":
    ///   Generic, Abstract, Component  campos no topo; "Parameters" dá valores com nome
    ///   Variant                       parte de outro papel ("Reference"); "Modify" troca parâmetros ou campos
    /// Um campo pode valer {"Compute": "Nome"}: é o parâmetro com esse nome, já com o que as variantes trocaram.
    /// </summary>
    public sealed class NpcRoles
    {
        private const int MaxDepth = 16;

        private readonly AssetCatalog _roles;
        private readonly Dictionary<string, Resolved> _cache = new Dictionary<string, Resolved>(StringComparer.Ordinal);

        public NpcRoles(AssetCatalog roles) { _roles = roles; }

        public sealed class Resolved
        {
            public string Id;
            public string Type;
            public readonly Dictionary<string, JsonNode> Fields = new Dictionary<string, JsonNode>(StringComparer.Ordinal);
            public readonly Dictionary<string, JsonNode> Parameters = new Dictionary<string, JsonNode>(StringComparer.Ordinal);

            /// <summary>Valor final do campo, com Compute resolvido; cai para o parâmetro de mesmo nome.</summary>
            public JsonNode Get(string key)
            {
                JsonNode value = Fields.TryGetValue(key, out JsonNode field) ? field
                    : Parameters.TryGetValue(key, out JsonNode parameter) ? parameter : null;
                for (int i = 0; i < 8 && value is JsonObject o && Json.Str(o, "Compute") is string name; i++)
                    value = Parameters.TryGetValue(name, out JsonNode computed) ? computed : null;
                return value;
            }

            public string Str(string key) => Get(key) is JsonValue v && v.TryGetValue(out string s) ? s : null;
            public double? Num(string key) => Get(key) is JsonValue v && v.TryGetValue(out double d) ? d : null;
            public bool Bool(string key) => Get(key) is JsonValue v && v.TryGetValue(out bool b) && b;
        }

        public Resolved Get(string id) => Resolve(id, 0);

        private Resolved Resolve(string id, int depth)
        {
            if (id == null) return null;
            if (_cache.TryGetValue(id, out Resolved done)) return done;
            JsonObject raw = _roles.Get(id);
            if (raw == null || depth > MaxDepth) return null;

            var result = new Resolved { Id = id, Type = Json.Str(raw, "Type") };
            if (result.Type == "Variant" && Resolve(Json.Str(raw, "Reference"), depth + 1) is Resolved parent)
            {
                foreach (var pair in parent.Fields) result.Fields[pair.Key] = pair.Value;
                foreach (var pair in parent.Parameters) result.Parameters[pair.Key] = pair.Value;
            }
            foreach (var field in raw)
                if (field.Key != "Parameters" && field.Key != "Modify" && field.Key != "Reference")
                    result.Fields[field.Key] = field.Value;
            if (Json.Obj(raw, "Parameters") is JsonObject parameters)
                foreach (var parameter in parameters)
                    result.Parameters[parameter.Key] = parameter.Value is JsonObject p && p.ContainsKey("Value") ? p["Value"] : parameter.Value;
            if (Json.Obj(raw, "Modify") is JsonObject modify)
            {
                // Compute dentro do Modify lê os parâmetros da própria variante: resolve agora, senão
                // "NameTranslationKey": {"Compute": "NameTranslationKey"} apontaria para si mesmo.
                var changes = new List<KeyValuePair<string, JsonNode>>();
                foreach (var change in modify)
                {
                    JsonNode value = change.Value;
                    if (value is JsonObject o && Json.Str(o, "Compute") is string name)
                        value = result.Parameters.TryGetValue(name, out JsonNode computed) ? computed : null;
                    changes.Add(new KeyValuePair<string, JsonNode>(change.Key, value));
                }
                // Modify troca o parâmetro de mesmo nome; se o modelo não tem o parâmetro, é campo direto.
                foreach (var change in changes)
                {
                    if (change.Value == null) continue;
                    if (result.Parameters.ContainsKey(change.Key)) result.Parameters[change.Key] = change.Value;
                    else result.Fields[change.Key] = change.Value;
                }
            }
            _cache[id] = result;
            return result;
        }
    }
}
