using System.Collections.Generic;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace GamePlanner.Hytale.Source
{
    /// <summary>Leitura tolerante dos JSON do jogo: campo ausente ou de outro tipo vira null, sem exceção.</summary>
    public static class Json
    {
        public static string Str(JsonNode node, string key) =>
            node is JsonObject o && o[key] is JsonValue v && v.GetValueKind() == JsonValueKind.String ? v.GetValue<string>() : null;

        public static double? Num(JsonNode node, string key) =>
            node is JsonObject o && o[key] is JsonValue v && v.GetValueKind() == JsonValueKind.Number ? v.GetValue<double>() : null;

        public static bool Bool(JsonNode node, string key) =>
            node is JsonObject o && o[key] is JsonValue v && v.GetValueKind() == JsonValueKind.True;

        public static JsonObject Obj(JsonNode node, string key) => node is JsonObject o ? o[key] as JsonObject : null;

        public static IEnumerable<JsonNode> Arr(JsonNode node, string key)
        {
            if (node is JsonObject o && o[key] is JsonArray a)
                foreach (JsonNode item in a)
                    if (item != null) yield return item;
        }

        /// <summary>Campo que o jogo aceita como texto único ou lista de textos ("Node", "Prefab").</summary>
        public static IEnumerable<string> Strings(JsonNode node, string key)
        {
            if (node is not JsonObject o) yield break;
            JsonNode value = o[key];
            if (value is JsonValue v && v.GetValueKind() == JsonValueKind.String) yield return v.GetValue<string>();
            else if (value is JsonArray a)
                foreach (JsonNode item in a)
                    if (item is JsonValue iv && iv.GetValueKind() == JsonValueKind.String) yield return iv.GetValue<string>();
        }

        /// <summary>Todo valor de texto, em qualquer profundidade, de campos com este nome.</summary>
        public static void Collect(JsonNode node, string key, ICollection<string> into)
        {
            switch (node)
            {
                case JsonObject o:
                    foreach (KeyValuePair<string, JsonNode> field in o)
                    {
                        if (field.Key == key)
                            foreach (string s in Strings(o, key)) into.Add(s);
                        Collect(field.Value, key, into);
                    }
                    break;
                case JsonArray a:
                    foreach (JsonNode item in a) Collect(item, key, into);
                    break;
            }
        }

        /// <summary>Todo objeto, em qualquer profundidade, que tem um campo (de qualquer tipo) com este nome.</summary>
        public static IEnumerable<JsonObject> ObjectsWithKey(JsonNode node, string key)
        {
            switch (node)
            {
                case JsonObject o:
                    if (o.ContainsKey(key)) yield return o;
                    foreach (KeyValuePair<string, JsonNode> field in o)
                        foreach (JsonObject found in ObjectsWithKey(field.Value, key)) yield return found;
                    break;
                case JsonArray a:
                    foreach (JsonNode item in a)
                        foreach (JsonObject found in ObjectsWithKey(item, key)) yield return found;
                    break;
            }
        }

        /// <summary>Todo objeto, em qualquer profundidade, que tem um campo de texto com este nome.</summary>
        public static IEnumerable<JsonObject> ObjectsWith(JsonNode node, string key)
        {
            switch (node)
            {
                case JsonObject o:
                    if (Str(o, key) != null) yield return o;
                    foreach (KeyValuePair<string, JsonNode> field in o)
                        foreach (JsonObject found in ObjectsWith(field.Value, key)) yield return found;
                    break;
                case JsonArray a:
                    foreach (JsonNode item in a)
                        foreach (JsonObject found in ObjectsWith(item, key)) yield return found;
                    break;
            }
        }
    }
}
