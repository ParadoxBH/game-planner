using System;
using System.Collections.Generic;
using System.Linq;
using GamePlanner.Hytale.Source;

namespace GamePlanner.Hytale.World
{
    /// <summary>
    /// Conteúdo de um prefab já com os prefabs encaixados (PrefabSpawner) somados, até <see cref="MaxDepth"/>
    /// níveis. Uma referência encaixada que escolhe entre várias variantes entra com a média delas.
    /// </summary>
    public sealed class Composition
    {
        public readonly Dictionary<string, double> Blocks = new Dictionary<string, double>(StringComparer.Ordinal);
        public readonly Dictionary<string, double> SpawnMarkers = new Dictionary<string, double>(StringComparer.Ordinal);
        public readonly Dictionary<string, double> Containers = new Dictionary<string, double>(StringComparer.Ordinal);
        public readonly Dictionary<string, double> BlockSpawners = new Dictionary<string, double>(StringComparer.Ordinal);
        public readonly Dictionary<string, double> ContainerDroplists = new Dictionary<string, double>(StringComparer.Ordinal);
        public int SizeX, SizeY, SizeZ;

        public void Add(Composition other, double factor)
        {
            AddAll(Blocks, other.Blocks, factor);
            AddAll(SpawnMarkers, other.SpawnMarkers, factor);
            AddAll(Containers, other.Containers, factor);
            AddAll(BlockSpawners, other.BlockSpawners, factor);
            AddAll(ContainerDroplists, other.ContainerDroplists, factor);
        }

        public static void AddAll(Dictionary<string, double> into, IEnumerable<KeyValuePair<string, double>> from, double factor)
        {
            foreach (KeyValuePair<string, double> pair in from)
                into[pair.Key] = (into.TryGetValue(pair.Key, out double n) ? n : 0) + pair.Value * factor;
        }
    }

    public sealed class PrefabComposer
    {
        public const int MaxDepth = 6;

        private readonly HytaleAssets _assets;
        private readonly Dictionary<string, PrefabInfo> _scanned = new Dictionary<string, PrefabInfo>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, Composition> _composed = new Dictionary<string, Composition>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, List<string>> _matches = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);

        /// <summary>Referências (do gerador ou de PrefabSpawner) que não acharam nenhum prefab.</summary>
        public readonly SortedSet<string> Unmatched = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);

        public int Parallelism = Environment.ProcessorCount;

        public PrefabComposer(HytaleAssets assets) { _assets = assets; }

        public IReadOnlyDictionary<string, PrefabInfo> Scanned => _scanned;

        public List<string> Match(string reference)
        {
            if (!_matches.TryGetValue(reference, out List<string> ids))
            {
                _matches[reference] = ids = _assets.MatchPrefabs(reference);
                if (ids.Count == 0) Unmatched.Add(reference);
            }
            return ids;
        }

        /// <summary>Lê os prefabs das referências e, em rodadas, os que eles encaixam.</summary>
        public void Load(IEnumerable<string> references, Action<string> log)
        {
            var pending = new HashSet<string>(references.SelectMany(Match), StringComparer.OrdinalIgnoreCase);
            for (int round = 0; pending.Count > 0 && round <= MaxDepth; round++)
            {
                List<string> paths = pending.Where(id => !_scanned.ContainsKey(id)).Select(id => _assets.Prefabs[id]).ToList();
                if (paths.Count == 0) break;
                long bytes = paths.Sum(p => _assets.Archive.Size(p));
                log($"  lendo {paths.Count} prefabs ({bytes / (1024 * 1024)} MB)...");
                Dictionary<string, PrefabInfo> read = PrefabScanner.ScanAll(_assets.Archive, paths, Parallelism,
                    (done, total) => Console.Write($"\r    {done}/{total}   "));
                Console.WriteLine();
                foreach (KeyValuePair<string, PrefabInfo> pair in read) _scanned[pair.Key] = pair.Value;
                pending = new HashSet<string>(read.Values.SelectMany(p => p.Children).Distinct(StringComparer.OrdinalIgnoreCase)
                    .SelectMany(Match).Where(id => !_scanned.ContainsKey(id)), StringComparer.OrdinalIgnoreCase);
            }
        }

        /// <summary>Conteúdo do prefab com os encaixados. Prefab não lido volta vazio.</summary>
        public Composition Compose(string prefabId) => Compose(prefabId, 0, new HashSet<string>(StringComparer.OrdinalIgnoreCase));

        private Composition Compose(string prefabId, int depth, HashSet<string> chain)
        {
            if (_composed.TryGetValue(prefabId, out Composition done)) return done;
            var result = new Composition();
            if (!_scanned.TryGetValue(prefabId, out PrefabInfo info) || !chain.Add(prefabId)) return result;

            Composition.AddAll(result.Blocks, info.Blocks.Select(p => new KeyValuePair<string, double>(p.Key, p.Value)), 1);
            Composition.AddAll(result.SpawnMarkers, info.SpawnMarkers.Select(p => new KeyValuePair<string, double>(p.Key, p.Value)), 1);
            Composition.AddAll(result.Containers, info.Containers.Select(p => new KeyValuePair<string, double>(p.Key, p.Value)), 1);
            Composition.AddAll(result.BlockSpawners, info.BlockSpawners.Select(p => new KeyValuePair<string, double>(p.Key, p.Value)), 1);
            Composition.AddAll(result.ContainerDroplists, info.ContainerDroplists.Select(p => new KeyValuePair<string, double>(p.Key, p.Value)), 1);
            result.SizeX = info.SizeX; result.SizeY = info.SizeY; result.SizeZ = info.SizeZ;

            if (depth < MaxDepth)
                foreach (string child in info.Children)
                {
                    List<string> variants = Match(child).Where(_scanned.ContainsKey).ToList();
                    foreach (string variant in variants)
                        result.Add(Compose(variant, depth + 1, chain), 1.0 / variants.Count);
                }
            chain.Remove(prefabId);
            _composed[prefabId] = result;
            return result;
        }
    }
}
