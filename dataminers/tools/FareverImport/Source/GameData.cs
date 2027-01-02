using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using GamePlanner.Farever.Items;
using Microsoft.Win32;

namespace GamePlanner.Farever.Source
{
    /// <summary>O data.cdb do jogo instalado (CastleDB, JSON puro): planilhas de criaturas, loot, itens e regras.</summary>
    public sealed class GameData
    {
        private const string SteamAppId = "3672400";
        private const string Pak = "res.light.pak";
        private const string Entry = "data.cdb";

        private readonly Dictionary<string, JsonElement> _sheets;

        public readonly string Folder;

        /// <summary>Idioma dos textos, com o código que a API usa.</summary>
        public readonly string Locale;

        private GameData(string folder, string locale, Dictionary<string, JsonElement> sheets)
        {
            Folder = folder;
            Locale = locale;
            _sheets = sheets;
        }

        /// <summary>folder nulo: acha a instalação pela Steam.</summary>
        public static GameData Load(string folder)
        {
            folder ??= FindInstall() ?? throw new InvalidDataException("Farever não encontrado na Steam. Informe a pasta com --game-dir.");
            using var pak = new PakFile(Path.Combine(folder, Pak));
            byte[] json = pak.Read(Entry) ?? throw new InvalidDataException(Entry + " não está em " + Pak + ".");
            try
            {
                JsonElement root = JsonDocument.Parse(json).RootElement;
                return new GameData(folder, GameWords.English, root.GetProperty("sheets").EnumerateArray()
                    .ToDictionary(sheet => sheet.GetProperty("name").GetString()));
            }
            catch (Exception e) when (e is JsonException || e is KeyNotFoundException)
            {
                throw new InvalidDataException("data.cdb em formato inesperado: " + e.Message, e);
            }
        }

        /// <summary>O mesmo banco com os textos de um idioma no lugar dos em inglês; o que não foi traduzido continua em inglês.</summary>
        public GameData In(LangFile language)
        {
            var sheets = new Dictionary<string, JsonElement>(_sheets);
            foreach (string name in language.Sheets.Where(_sheets.ContainsKey))
            {
                JsonNode sheet = JsonNode.Parse(_sheets[name].GetRawText());
                foreach (JsonObject line in (sheet["lines"] as JsonArray ?? new JsonArray()).OfType<JsonObject>())
                    if (line["id"] is JsonValue id && id.TryGetValue(out string key))
                        foreach ((string path, string text) in language.Texts(name, key)) Replace(line, path.Split('.'), text);
                sheets[name] = JsonSerializer.SerializeToElement(sheet);
            }
            return new GameData(Folder, language.Locale, sheets);
        }

        /// <summary>Só troca texto que existe na linha, menos as formas do nome (caso e plural), que o inglês não tem.</summary>
        private static void Replace(JsonObject line, string[] path, string text)
        {
            foreach (string step in path.SkipLast(1))
            {
                if (line[step] is not JsonObject inner) return;
                line = inner;
            }
            if (line[path[^1]] is JsonValue || path.Length > 1 && path[^2] == "name") line[path[^1]] = text;
        }

        /// <summary>Linhas da planilha pelo id, na ordem do arquivo.</summary>
        public Dictionary<string, JsonElement> Lines(string sheet)
        {
            var lines = new Dictionary<string, JsonElement>();
            foreach (JsonElement line in Rows(sheet))
                if (line.Text("id") is { Length: > 0 } id) lines[id] = line;
            return lines;
        }

        public IEnumerable<JsonElement> Rows(string sheet) => Sheet(sheet).Items("lines");

        /// <summary>Nomes das opções de uma coluna de flags, na ordem dos bits (o tipo vem como "10:A,B,C").</summary>
        public string[] FlagNames(string sheet, string column)
        {
            foreach (JsonElement candidate in Sheet(sheet).Items("columns"))
                if (candidate.Text("name") == column) return candidate.Text("typeStr").Split(':', 2)[1].Split(',');
            throw new InvalidDataException("data.cdb sem a coluna " + sheet + "." + column);
        }

        private JsonElement Sheet(string name) =>
            _sheets.TryGetValue(name, out JsonElement sheet) ? sheet : throw new InvalidDataException("data.cdb sem a planilha " + name);

        private static string FindInstall()
        {
            foreach (string library in SteamLibraries())
            {
                string manifest = Path.Combine(library, "steamapps", "appmanifest_" + SteamAppId + ".acf");
                if (!File.Exists(manifest)) continue;
                Match folder = Regex.Match(File.ReadAllText(manifest), "\"installdir\"\\s+\"([^\"]+)\"");
                if (folder.Success) return Path.Combine(library, "steamapps", "common", folder.Groups[1].Value);
            }
            return null;
        }

        private static IEnumerable<string> SteamLibraries()
        {
            if (!OperatingSystem.IsWindows()) yield break;
            if (Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) is not string steam) yield break;
            yield return steam;
            string index = Path.Combine(steam, "steamapps", "libraryfolders.vdf");
            if (!File.Exists(index)) yield break;
            foreach (Match match in Regex.Matches(File.ReadAllText(index), "\"path\"\\s+\"([^\"]+)\""))
                yield return match.Groups[1].Value.Replace(@"\\", @"\");
        }
    }

    /// <summary>Leitura tolerante: no CastleDB campo vazio some do JSON ou vem nulo.</summary>
    public static class CdbExtensions
    {
        public static JsonElement? Get(this JsonElement line, string field) =>
            line.ValueKind == JsonValueKind.Object && line.TryGetProperty(field, out JsonElement value) && value.ValueKind != JsonValueKind.Null
                ? value : null;

        public static string Text(this JsonElement line, string field) =>
            line.Get(field) is { ValueKind: JsonValueKind.String } value ? value.GetString() : null;

        public static double? Number(this JsonElement line, string field) =>
            line.Get(field) is { ValueKind: JsonValueKind.Number } value ? value.GetDouble() : null;

        public static int Int(this JsonElement line, string field) => (int)(line.Number(field) ?? 0);

        public static bool Bool(this JsonElement line, string field) => line.Get(field) is { ValueKind: JsonValueKind.True };

        public static IEnumerable<JsonElement> Items(this JsonElement line, string field) =>
            line.Get(field) is { ValueKind: JsonValueKind.Array } value ? value.EnumerateArray() : Enumerable.Empty<JsonElement>();
    }
}
