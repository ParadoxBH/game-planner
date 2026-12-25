using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace GamePlanner.Hytale.Source
{
    /// <summary>
    /// O que um prefab (Server/Prefabs/**/*.prefab.json) tem dentro, já contado. O arquivo traz cada bloco com
    /// posição ("blocks"), as entidades ("entities": o marcador de NPC é o que importa) e os fluidos.
    /// Componentes de bloco que interessam: PrefabSpawner (encaixa outro prefab ali), BlockSpawner (sorteia o
    /// bloco de uma lista) e ItemContainerBlock (baú, caixa: o conteúdo é sorteado na geração).
    /// </summary>
    public sealed class PrefabInfo
    {
        /// <summary>Caminho com pontos, como o gerador referencia: "Monuments.Encounter.Zone1.Tier1.Outpost.Outpost_001".</summary>
        public string Id;
        public string Path;
        public long FileSize;

        public readonly Dictionary<string, int> Blocks = new Dictionary<string, int>(StringComparer.Ordinal);
        public readonly Dictionary<string, int> Fluids = new Dictionary<string, int>(StringComparer.Ordinal);

        /// <summary>Marcador de NPC (Server/NPC/Spawn/Markers) -> quantos.</summary>
        public readonly Dictionary<string, int> SpawnMarkers = new Dictionary<string, int>(StringComparer.Ordinal);

        /// <summary>Bloco com inventário (baú, caixa, barril) -> quantos.</summary>
        public readonly Dictionary<string, int> Containers = new Dictionary<string, int>(StringComparer.Ordinal);

        /// <summary>Tabela de drop escrita no próprio baú (ItemContainerBlock.Droplist) -> quantos.</summary>
        public readonly Dictionary<string, int> ContainerDroplists = new Dictionary<string, int>(StringComparer.Ordinal);

        /// <summary>Id de BlockSpawner -> quantos.</summary>
        public readonly Dictionary<string, int> BlockSpawners = new Dictionary<string, int>(StringComparer.Ordinal);

        /// <summary>Prefabs encaixados (PrefabPath de cada PrefabSpawner), com repetição.</summary>
        public readonly List<string> Children = new List<string>();

        public int SizeX, SizeY, SizeZ;
        public string Error;

        public int BlockTotal => Blocks.Values.Sum();
    }

    public static class PrefabScanner
    {
        public const string Root = "Server/Prefabs/";
        public const string Suffix = ".prefab.json";

        /// <summary>"Server/Prefabs/Trees/Ash/X.prefab.json" -> "Trees.Ash.X".</summary>
        public static string IdOf(string path) =>
            path.Substring(Root.Length, path.Length - Root.Length - Suffix.Length).Replace('/', '.');

        /// <summary>Lê os prefabs em paralelo (um zip aberto por thread). Arquivo ruim volta com Error.</summary>
        public static Dictionary<string, PrefabInfo> ScanAll(AssetArchive archive, IReadOnlyList<string> paths,
                                                            int parallelism, Action<int, int> progress)
        {
            var results = new ConcurrentDictionary<string, PrefabInfo>(StringComparer.OrdinalIgnoreCase);
            int done = 0;
            var forks = new ConcurrentBag<AssetArchive>();
            var local = new ThreadLocal<AssetArchive>(() =>
            {
                AssetArchive fork = archive.Fork();
                forks.Add(fork);
                return fork;
            });
            try
            {
                Parallel.ForEach(paths, new ParallelOptions { MaxDegreeOfParallelism = parallelism }, path =>
                {
                    PrefabInfo info = Scan(local.Value, path);
                    results[info.Id] = info;
                    int n = Interlocked.Increment(ref done);
                    if (n % 500 == 0 || n == paths.Count) progress?.Invoke(n, paths.Count);
                });
            }
            finally
            {
                foreach (AssetArchive fork in forks) fork.Dispose();
                local.Dispose();
            }
            return new Dictionary<string, PrefabInfo>(results, StringComparer.OrdinalIgnoreCase);
        }

        public static PrefabInfo Scan(AssetArchive archive, string path)
        {
            var info = new PrefabInfo { Id = IdOf(path), Path = path, FileSize = archive.Size(path) };
            try
            {
                using JsonDocument doc = JsonDocument.Parse(AssetArchive.StripBom(archive.ReadBytes(path)), AssetArchive.DocumentOptions);
                Read(doc.RootElement, info);
            }
            catch (Exception e) when (e is JsonException || e is InvalidOperationException || e is KeyNotFoundException)
            {
                info.Error = e.Message;
            }
            return info;
        }

        private static void Read(JsonElement root, PrefabInfo info)
        {
            int minX = int.MaxValue, minY = int.MaxValue, minZ = int.MaxValue;
            int maxX = int.MinValue, maxY = int.MinValue, maxZ = int.MinValue;

            if (root.TryGetProperty("blocks", out JsonElement blocks) && blocks.ValueKind == JsonValueKind.Array)
            {
                foreach (JsonElement block in blocks.EnumerateArray())
                {
                    if (!block.TryGetProperty("name", out JsonElement nameEl) || nameEl.ValueKind != JsonValueKind.String) continue;
                    string name = nameEl.GetString();
                    Add(info.Blocks, name);

                    if (block.TryGetProperty("x", out JsonElement x) && block.TryGetProperty("y", out JsonElement y) &&
                        block.TryGetProperty("z", out JsonElement z) && x.TryGetInt32(out int bx) &&
                        y.TryGetInt32(out int by) && z.TryGetInt32(out int bz))
                    {
                        minX = Math.Min(minX, bx); maxX = Math.Max(maxX, bx);
                        minY = Math.Min(minY, by); maxY = Math.Max(maxY, by);
                        minZ = Math.Min(minZ, bz); maxZ = Math.Max(maxZ, bz);
                    }

                    if (!block.TryGetProperty("components", out JsonElement comps) ||
                        !comps.TryGetProperty("Components", out JsonElement components) ||
                        components.ValueKind != JsonValueKind.Object) continue;
                    foreach (JsonProperty component in components.EnumerateObject())
                    {
                        switch (component.Name)
                        {
                            case "ItemContainerBlock":
                                Add(info.Containers, name);
                                if (component.Value.ValueKind == JsonValueKind.Object &&
                                    component.Value.TryGetProperty("Droplist", out JsonElement droplist) &&
                                    droplist.ValueKind == JsonValueKind.String)
                                    Add(info.ContainerDroplists, droplist.GetString());
                                break;
                            case "PrefabSpawner":
                                if (component.Value.TryGetProperty("PrefabPath", out JsonElement prefab) &&
                                    prefab.ValueKind == JsonValueKind.String)
                                    info.Children.Add(prefab.GetString());
                                break;
                            case "BlockSpawner":
                                if (component.Value.TryGetProperty("BlockSpawnerId", out JsonElement spawner) &&
                                    spawner.ValueKind == JsonValueKind.String)
                                    Add(info.BlockSpawners, spawner.GetString());
                                break;
                        }
                    }
                }
            }
            if (minX != int.MaxValue)
            {
                info.SizeX = maxX - minX + 1;
                info.SizeY = maxY - minY + 1;
                info.SizeZ = maxZ - minZ + 1;
            }

            if (root.TryGetProperty("fluids", out JsonElement fluids) && fluids.ValueKind == JsonValueKind.Array)
                foreach (JsonElement fluid in fluids.EnumerateArray())
                    if (fluid.TryGetProperty("name", out JsonElement name) && name.ValueKind == JsonValueKind.String)
                        Add(info.Fluids, name.GetString());

            if (root.TryGetProperty("entities", out JsonElement entities) && entities.ValueKind == JsonValueKind.Array)
                foreach (JsonElement entity in entities.EnumerateArray())
                    if (entity.TryGetProperty("Components", out JsonElement components) &&
                        components.TryGetProperty("SpawnMarkerComponent", out JsonElement marker) &&
                        marker.TryGetProperty("SpawnMarker", out JsonElement id) && id.ValueKind == JsonValueKind.String)
                        Add(info.SpawnMarkers, id.GetString());
        }

        private static void Add(Dictionary<string, int> counts, string key) =>
            counts[key] = counts.TryGetValue(key, out int n) ? n + 1 : 1;
    }
}
