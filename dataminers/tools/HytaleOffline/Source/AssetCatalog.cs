using System;
using System.Collections.Generic;
using System.Text.Json.Nodes;

namespace GamePlanner.Hytale.Source
{
    /// <summary>
    /// Os assets de uma pasta do servidor (ex.: Server/Item/Items), indexados pelo id (nome do arquivo). Com
    /// <c>inherits</c>, o campo "Parent" aponta outro asset da mesma pasta e o filho herda tudo que não
    /// redefine: objetos se mesclam campo a campo, listas e valores simples são trocados inteiros. É o que o
    /// codec do jogo faz com itens e modelos. Em outras pastas "Parent" quer dizer outra coisa (nas coberturas
    /// do gerador é a máscara de blocos), por isso a herança é opcional.
    /// </summary>
    public sealed class AssetCatalog
    {
        public readonly string Folder;
        public readonly bool Inherits;

        /// <summary>
        /// Campos que o jogo não herda do Parent (no codec de Item do servidor, só estes dois não são
        /// "appendInherited"): sem isso a armadura de ônix sairia com a receita da de ferro, e todo item de um
        /// Template_* com a qualidade "Template".
        /// </summary>
        private static readonly string[] NotInherited = { "Quality", "Recipe" };

        /// <summary>
        /// Objetos que o filho herda inteiros ou troca inteiros, sem mesclar campo a campo: os mapas e os objetos
        /// cujos campos o codec do jogo não herda. Mesclar daria ao telhado de bronze a coleta do de pedra, e
        /// nova colheita ao trigo.
        /// </summary>
        private static readonly string[][] Replaced =
        {
            new[] { "Armor" }, new[] { "InteractionVars" }, new[] { "State" },
            new[] { "BlockType", "Gathering" }, new[] { "BlockType", "Farming" }, new[] { "BlockType", "State" },
        };

        /// <summary>Caminho no zip de cada id.</summary>
        public readonly Dictionary<string, string> Paths = new Dictionary<string, string>(StringComparer.Ordinal);

        private readonly Dictionary<string, JsonObject> _raw = new Dictionary<string, JsonObject>(StringComparer.Ordinal);
        private readonly Dictionary<string, JsonObject> _resolved = new Dictionary<string, JsonObject>(StringComparer.Ordinal);

        public AssetCatalog(AssetArchive archive, string folder, bool inherits, List<string> warnings)
        {
            Folder = folder;
            Inherits = inherits;
            foreach (string path in archive.List(folder))
            {
                string id = AssetArchive.IdOf(path);
                JsonObject json = archive.ReadObject(path, out string error);
                if (json == null)
                {
                    warnings.Add("JSON inválido, ignorado: " + (error ?? path));
                    continue;
                }
                if (_raw.ContainsKey(id))
                {
                    warnings.Add($"Id repetido em {folder}: {id} ({Paths[id]} e {path}); vale o primeiro");
                    continue;
                }
                _raw[id] = json;
                Paths[id] = path;
            }
        }

        public int Count => _raw.Count;
        public IEnumerable<string> Ids => _raw.Keys;
        public bool Contains(string id) => id != null && _raw.ContainsKey(id);

        /// <summary>Caminho relativo à pasta, sem o nome do arquivo: "Weapon/Axe" para Weapon_Axe_Bone.</summary>
        public string SubFolder(string id)
        {
            string path = Paths[id];
            int start = Folder.Length, end = path.LastIndexOf('/');
            return end > start ? path[start..end] : "";
        }

        /// <summary>O asset com a herança aplicada (cópia: pode alterar). Null se o id não existe.</summary>
        public JsonObject Get(string id)
        {
            if (id == null || !_raw.ContainsKey(id)) return null;
            return Resolve(id, new HashSet<string>(StringComparer.Ordinal));
        }

        private JsonObject Resolve(string id, HashSet<string> chain)
        {
            if (_resolved.TryGetValue(id, out JsonObject done)) return done;
            JsonObject raw = _raw[id];
            JsonObject result;
            string parent = Inherits ? Json.Str(raw, "Parent") : null;
            if (parent != null && _raw.ContainsKey(parent) && chain.Add(id))
            {
                result = (JsonObject)Resolve(parent, chain).DeepClone();
                foreach (string field in NotInherited) result.Remove(field);
                foreach (string[] path in Replaced)
                {
                    JsonObject from = path.Length == 1 ? raw : Json.Obj(raw, path[0]);
                    JsonObject into = path.Length == 1 ? result : Json.Obj(result, path[0]);
                    if (from != null && from.ContainsKey(path[^1])) into?.Remove(path[^1]);
                }
                Merge(result, raw);
            }
            else result = (JsonObject)raw.DeepClone();
            _resolved[id] = result;
            return result;
        }

        /// <summary>Asset que não tem arquivo próprio (estado de um item), na pasta do asset de que saiu.</summary>
        public void AddDerived(string id, string baseId, JsonObject json)
        {
            _raw[id] = json;
            _resolved[id] = json;
            Paths[id] = Paths[baseId];
        }

        public static void Merge(JsonObject into, JsonObject over)
        {
            foreach (KeyValuePair<string, JsonNode> field in over)
            {
                if (field.Value is JsonObject child && into[field.Key] is JsonObject existing)
                    Merge(existing, child);
                else
                    into[field.Key] = field.Value?.DeepClone();
            }
        }
    }
}
