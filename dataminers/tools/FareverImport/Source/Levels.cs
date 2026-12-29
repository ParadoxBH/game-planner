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

        /// <summary>Um registro do jogo posto na fase: Type é a planilha dele (spawner, activity, element).</summary>
        public readonly record struct Placed(string Level, string Type, JsonElement Props);

        public readonly List<Placed> All = new List<Placed>();

        public Levels(string gameFolder)
        {
            Load(Path.Combine(gameFolder, "res.levels.pak"), "Level/POI/");
            Load(Path.Combine(gameFolder, "res.map.pak"), "Level/World/");
            if (All.Count == 0) throw new InvalidDataException("Nenhuma fase encontrada: o jogo mudou as pastas.");
        }

        private void Load(string path, string root)
        {
            using var pak = new PakFile(path);
            foreach (string entry in Order(pak.Entries.Where(entry => entry.StartsWith(root, StringComparison.Ordinal)).ToList(), root.Length))
                Walk(Hbson.Parse(pak.Read(entry)), LevelName(entry));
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
        private void Walk(JsonElement node, string level)
        {
            if (node.Get("enabled") is { ValueKind: JsonValueKind.False }) return;
            if (node.Get("props") is { } props && props.Text("$cdbtype") is { } type) All.Add(new Placed(level, type, props));
            foreach (JsonElement child in node.Items("children")) Walk(child, level);
        }
    }
}
