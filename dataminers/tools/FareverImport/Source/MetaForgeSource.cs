using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Text;
using GamePlanner.Core.Json;

namespace GamePlanner.Farever.Source
{
    /// <summary>Um marcador do mapa. X é o lng do MetaForge; Y é o lat com o sinal trocado (ver Load).</summary>
    public sealed record Marker(string Category, string Subcategory, string Name, double X, double Y);

    /// <summary>Um anel da fronteira de uma zona ("nescent-2"): contorno, pedaço solto ou buraco.</summary>
    public sealed record BorderRing(string Key, List<(double X, double Y)> Points);

    public sealed record Place(string Name, double X, double Y);

    /// <summary>
    /// Lê a API pública do MetaForge (https://metaforge.app/api-access/farever): são só duas requisições. A resposta
    /// fica em cache no disco, como o site pede, e só é buscada de novo depois de um dia ou com refresh.
    /// </summary>
    public sealed class MetaForgeSource
    {
        public const string MapId = "siagarta";

        private const string MarkersUrl = "https://metaforge.app/api/farever/map";
        private const string ZonesUrl = "https://metaforge.app/api/farever/map/zones/" + MapId;
        private const string UserAgent = "GameMapImporter/1.0";
        private static readonly TimeSpan CacheLifetime = TimeSpan.FromDays(1);

        public readonly List<Marker> Markers = new List<Marker>();
        public readonly List<BorderRing> Borders = new List<BorderRing>();
        public readonly List<Place> Places = new List<Place>();

        /// <summary>
        /// No Farever o Y cresce para o sul, e o site desenha o Y crescendo para cima: sem trocar o sinal, o mapa sai
        /// de cabeça para baixo. A troca é só aqui, na leitura.
        /// </summary>
        public static MetaForgeSource Load(string cacheDirectory, string placesFile, bool refresh)
        {
            Directory.CreateDirectory(cacheDirectory);
            var source = new MetaForgeSource();

            foreach (Dictionary<string, object> row in Rows(Read(MarkersUrl, Path.Combine(cacheDirectory, "markers.json"), refresh), "markers"))
            {
                if (row.GetString("map") != MapId) continue;
                source.Markers.Add(new Marker(row.GetString("category"), row.GetString("subcategory"),
                    row.GetString("instanceName")?.Trim(), Number(row, "lng"), -Number(row, "lat")));
            }
            foreach (Dictionary<string, object> row in Rows(Read(ZonesUrl, Path.Combine(cacheDirectory, "zones.json"), refresh), "borders"))
            {
                var points = new List<(double, double)>();
                foreach (Dictionary<string, object> point in Rows(row, "polygon")) points.Add((Number(point, "lng"), -Number(point, "lat")));
                source.Borders.Add(new BorderRing(row.GetString("key"), points));
            }
            foreach (object entry in (List<object>)JsonReader.Parse(File.ReadAllText(placesFile)))
            {
                var row = (Dictionary<string, object>)entry;
                source.Places.Add(new Place(row.GetString("name"), Number(row, "x"), -Number(row, "y")));
            }

            if (source.Markers.Count == 0 || source.Borders.Count == 0)
                throw new InvalidDataException("O MetaForge respondeu sem marcadores ou sem zonas: o formato da API mudou?");
            return source;
        }

        private static Dictionary<string, object> Read(string url, string cacheFile, bool refresh)
        {
            bool cached = File.Exists(cacheFile);
            if (cached && !refresh && DateTime.UtcNow - File.GetLastWriteTimeUtc(cacheFile) < CacheLifetime)
            {
                Console.WriteLine("Do cache: " + cacheFile);
                return JsonReader.ParseObject(File.ReadAllText(cacheFile));
            }
            try
            {
                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
                http.DefaultRequestHeaders.UserAgent.ParseAdd(UserAgent);
                using HttpResponseMessage response = http.GetAsync(url).GetAwaiter().GetResult();
                response.EnsureSuccessStatusCode();
                string body = response.Content.ReadAsStringAsync().GetAwaiter().GetResult();
                Dictionary<string, object> parsed = JsonReader.ParseObject(body);
                File.WriteAllText(cacheFile, body, new UTF8Encoding(false));
                Console.WriteLine("Baixado: " + url);
                return parsed;
            }
            catch (Exception e) when (cached && (e is HttpRequestException || e is OperationCanceledException || e is FormatException))
            {
                Console.WriteLine("Aviso: " + url + " falhou (" + e.Message + "); usando a cópia de " + File.GetLastWriteTime(cacheFile) + ".");
                return JsonReader.ParseObject(File.ReadAllText(cacheFile));
            }
        }

        private static IEnumerable<Dictionary<string, object>> Rows(Dictionary<string, object> obj, string key)
        {
            foreach (object row in obj.GetArray(key) ?? new List<object>())
                if (row is Dictionary<string, object> fields) yield return fields;
        }

        private static double Number(Dictionary<string, object> row, string key) =>
            row.TryGetValue(key, out object value) && value is double number
                ? number
                : throw new InvalidDataException("Campo numérico '" + key + "' ausente na resposta do MetaForge");
    }
}
