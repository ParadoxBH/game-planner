using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace GamePlanner.Hytale.Source
{
    /// <summary>
    /// O Assets.zip do Hytale, só leitura. Os assets do servidor ficam em Server/ (JSON), os do cliente em
    /// Common/ (modelos, texturas, ícones). O id de um asset é o nome do arquivo sem a extensão: o jogo
    /// referencia "Weapon_Axe_Bone", não o caminho.
    ///
    /// ZipArchive não é seguro entre threads: quem lê em paralelo abre uma cópia por thread com <see cref="Fork"/>.
    /// </summary>
    public sealed class AssetArchive : IDisposable
    {
        public static readonly JsonDocumentOptions DocumentOptions = new JsonDocumentOptions
        {
            AllowTrailingCommas = true,
            CommentHandling = JsonCommentHandling.Skip,
        };

        private static readonly JsonNodeOptions NodeOptions = new JsonNodeOptions { PropertyNameCaseInsensitive = false };

        public readonly string Path;
        private readonly ZipArchive _zip;
        private readonly Dictionary<string, ZipArchiveEntry> _entries;

        public AssetArchive(string path)
        {
            Path = path;
            _zip = ZipFile.OpenRead(path);
            _entries = new Dictionary<string, ZipArchiveEntry>(StringComparer.Ordinal);
            foreach (ZipArchiveEntry entry in _zip.Entries)
                if (entry.FullName.Length > 0 && !entry.FullName.EndsWith('/'))
                    _entries[entry.FullName] = entry;
        }

        public AssetArchive Fork() => new AssetArchive(Path);

        public int Count => _entries.Count;

        public bool Contains(string path) => _entries.ContainsKey(path);

        public long Size(string path) => _entries.TryGetValue(path, out ZipArchiveEntry e) ? e.Length : 0;

        /// <summary>Caminhos sob o prefixo (com a barra final) que terminam com o sufixo, em ordem.</summary>
        public List<string> List(string prefix, string suffix = ".json") =>
            _entries.Keys.Where(k => k.StartsWith(prefix, StringComparison.Ordinal) &&
                                     k.EndsWith(suffix, StringComparison.OrdinalIgnoreCase))
                .OrderBy(k => k, StringComparer.Ordinal).ToList();

        public IEnumerable<string> AllPaths => _entries.Keys;

        public byte[] ReadBytes(string path)
        {
            ZipArchiveEntry entry = _entries[path];
            using Stream stream = entry.Open();
            var buffer = new byte[entry.Length];
            int read = 0;
            while (read < buffer.Length)
            {
                int n = stream.Read(buffer, read, buffer.Length - read);
                if (n == 0) break;
                read += n;
            }
            return buffer;
        }

        public string ReadText(string path) => System.Text.Encoding.UTF8.GetString(StripBom(ReadBytes(path)));

        /// <summary>JSON do arquivo, ou null se não for JSON válido (o motivo vai em <paramref name="error"/>).</summary>
        public JsonObject ReadObject(string path, out string error)
        {
            error = null;
            try
            {
                using JsonDocument document = JsonDocument.Parse(StripBom(ReadBytes(path)), DocumentOptions);
                return ToNode(document.RootElement) as JsonObject;
            }
            catch (JsonException e)
            {
                error = path + ": " + e.Message;
                return null;
            }
        }

        /// <summary>
        /// Como JsonNode.Parse, mas aceita campo repetido no mesmo objeto (há assets do jogo assim): vale o último.
        /// JsonNode só reclamaria ao percorrer o objeto, longe de onde dá para saber o arquivo.
        /// </summary>
        private static JsonNode ToNode(JsonElement element)
        {
            switch (element.ValueKind)
            {
                case JsonValueKind.Object:
                    var o = new JsonObject(NodeOptions);
                    foreach (JsonProperty field in element.EnumerateObject()) o[field.Name] = ToNode(field.Value);
                    return o;
                case JsonValueKind.Array:
                    var a = new JsonArray(NodeOptions);
                    foreach (JsonElement item in element.EnumerateArray()) a.Add(ToNode(item));
                    return a;
                case JsonValueKind.Null:
                    return null;
                default:
                    return JsonValue.Create(element.Clone(), NodeOptions);
            }
        }

        public static byte[] StripBom(byte[] bytes) =>
            bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF ? bytes[3..] : bytes;

        /// <summary>"Server/Item/Items/Weapon/Axe/Weapon_Axe_Bone.json" -> "Weapon_Axe_Bone".</summary>
        public static string IdOf(string path)
        {
            string name = path.Substring(path.LastIndexOf('/') + 1);
            if (name.EndsWith(".prefab.json", StringComparison.OrdinalIgnoreCase)) return name[..^".prefab.json".Length];
            int dot = name.LastIndexOf('.');
            return dot > 0 ? name[..dot] : name;
        }

        public void Dispose() => _zip.Dispose();

        /// <summary>Instalação padrão do launcher oficial.</summary>
        public static string DefaultPath() => System.IO.Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            "Hytale", "install", "release", "package", "game", "latest", "Assets.zip");
    }
}
