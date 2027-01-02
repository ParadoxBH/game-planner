using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;

namespace GamePlanner.Farever.Source
{
    /// <summary>
    /// O que está posto nas fases (Level/POI, em res.levels.pak) e no mundo aberto (Level/World, em res.map.pak), na ordem
    /// em que o jogo carrega. O Códice é montado nessa ordem.
    /// </summary>
    public sealed class Levels
    {
        private const string PackedFolder = ".dat";
        private const string Gameplay = "gameplayData/";

        /// <summary>
        /// Um registro do jogo posto na fase: Type é a planilha dele (spawner, activity, element). X e Y, no mundo aberto,
        /// estão nas coordenadas do mapa do site; Source é o prefab de onde ele veio, que guarda o que o registro não repete.
        /// </summary>
        public readonly record struct Placed(string Level, string Type, JsonElement Props, string Source, double X, double Y, bool World);

        /// <summary>Do jogo para o mapa do site: conferido com os pontos do MetaForge, a 0,05 de distância.</summary>
        private const double Scale = 16.0 / 9;
        private const double OffsetX = 4096;
        private const double OffsetY = 6144;

        public readonly List<Placed> All = new List<Placed>();

        public Levels(string gameFolder)
        {
            Load(Path.Combine(gameFolder, "res.levels.pak"), "Level/POI/", false);
            Load(Path.Combine(gameFolder, "res.map.pak"), "Level/World/", true);
            LoadPrefabs(Path.Combine(gameFolder, "res.pak"));
            if (All.Count == 0) throw new InvalidDataException("Nenhuma fase encontrada: o jogo mudou as pastas.");
        }

        /// <summary>O registro do prefab de onde o elemento veio; nulo quando ele não veio de um.</summary>
        public JsonElement? Prefab(Placed placed) =>
            placed.Source != null && _prefabs.TryGetValue(placed.Source, out JsonElement record) ? record : null;

        private readonly Dictionary<string, JsonElement> _prefabs = new Dictionary<string, JsonElement>();

        private void LoadPrefabs(string path)
        {
            using var pak = new PakFile(path);
            foreach (string source in All.Where(placed => placed.World && placed.Type == "element").Select(placed => placed.Source)
                         .Where(source => source != null && source.EndsWith(".prefab", StringComparison.Ordinal)).Distinct())
                if (pak.Read(source) is { } bytes && Record(Hbson.Parse(bytes)) is { } record) _prefabs[source] = record;
        }

        /// <summary>O primeiro registro do jogo no prefab.</summary>
        private static JsonElement? Record(JsonElement node)
        {
            if (node.Get("props") is { } props && props.Text("$cdbtype") != null) return props;
            foreach (JsonElement child in node.Items("children"))
                if (Record(child) is { } found) return found;
            return null;
        }

        private void Load(string path, string root, bool world)
        {
            using var pak = new PakFile(path);
            foreach (string entry in Order(pak.Entries.Where(entry => entry.StartsWith(root, StringComparison.Ordinal)).ToList(), root.Length))
                Walk(Hbson.Parse(pak.Read(entry)), LevelName(entry), world, 0, 0, 0, 1);
        }

        /// <summary>Em cada pasta, primeiro os .prefab dela e depois as subpastas; de X.dat só interessa gameplayData.</summary>
        private static IEnumerable<string> Order(List<string> entries, int prefix)
        {
            foreach (string entry in entries)
                if (entry.IndexOf('/', prefix) < 0 && entry.EndsWith(".prefab", StringComparison.Ordinal)) yield return entry;
            foreach (IGrouping<string, string> folder in entries.Where(entry => entry.IndexOf('/', prefix) >= 0)
                         .GroupBy(entry => entry.Substring(prefix, entry.IndexOf('/', prefix) - prefix)))
            {
                int inner = prefix + folder.Key.Length + 1;
                List<string> inside = folder.ToList();
                if (folder.Key.EndsWith(PackedFolder, StringComparison.Ordinal))
                {
                    inside = inside.Where(entry => string.CompareOrdinal(entry, inner, Gameplay, 0, Gameplay.Length) == 0).ToList();
                    inner += Gameplay.Length;
                }
                foreach (string entry in Order(inside, inner)) yield return entry;
            }
        }

        private static string LevelName(string entry)
        {
            int packed = entry.IndexOf(PackedFolder + "/", StringComparison.Ordinal);
            return Path.GetFileNameWithoutExtension(packed < 0 ? entry : entry.Substring(0, packed));
        }

        /// <summary>O que está desativado no editor não é criado, nem o que há dentro dele.</summary>
        private void Walk(JsonElement node, string level, bool world, double x, double y, double angle, double scale)
        {
            if (node.Get("enabled") is { ValueKind: JsonValueKind.False }) return;
            double dx = (node.Number("x") ?? 0) * scale, dy = (node.Number("y") ?? 0) * scale;
            x += dx * Math.Cos(angle) - dy * Math.Sin(angle);
            y += dx * Math.Sin(angle) + dy * Math.Cos(angle);
            angle += (node.Number("rotationZ") ?? 0) * Math.PI / 180;
            scale *= node.Number("scaleX") ?? 1;
            // O Y do site é o do MetaForge com o sinal trocado.
            if (node.Get("props") is { } props && props.Text("$cdbtype") is { } type)
                All.Add(new Placed(level, type, props, node.Text("source"), x * Scale + OffsetX, -(y * Scale + OffsetY), world));
            foreach (JsonElement child in node.Items("children")) Walk(child, level, world, x, y, angle, scale);
        }
    }
}
