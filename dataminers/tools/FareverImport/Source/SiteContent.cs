using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text;
using GamePlanner.Core.Json;
using GamePlanner.Core.Model;

namespace GamePlanner.Farever.Source
{
    /// <summary>
    /// O que já está no site, lido sem login. O envio troca o documento inteiro, então as criaturas partem do que o site
    /// tem hoje, para as edições feitas lá não se perderem.
    /// </summary>
    public sealed class SiteContent
    {
        private const int PageSize = 200;
        private const string Everything = "{\"type\":\"group\",\"operator\":\"and\",\"rules\":[],\"groups\":[]}";

        public readonly List<EntityDoc> Entities;
        public readonly Dictionary<string, ItemDoc> Items;
        public readonly HashSet<string> Recipes;
        public readonly HashSet<string> Categories;
        public readonly HashSet<string> Rarities;
        public readonly HashSet<string> Attributes;

        private readonly HashSet<string> _withIcon = new HashSet<string>();
        private readonly HashSet<string> _edited = new HashSet<string>();

        private SiteContent(HttpClient http, string root)
        {
            Entities = Query(http, root + "/entities").Select(Entity).ToList();
            Items = Query(http, root + "/items").Select(Item).ToDictionary(item => item.ExtId);
            Recipes = Query(http, root + "/recipes").Select(doc => doc.GetString("extId")).ToHashSet();
            Categories = Query(http, root + "/categories").Select(doc => doc.GetString("extId")).ToHashSet();
            Rarities = Objects(JsonReader.Parse(Send(http, HttpMethod.Get, root + "/rarities", null)) as List<object>)
                .Select(doc => doc.GetString("code")).ToHashSet();
            Attributes = Objects(JsonReader.Parse(Send(http, HttpMethod.Get, root + "/attributes", null)) as List<object>)
                .Select(doc => doc.GetString("key")).ToHashSet();
        }

        public static SiteContent Load(string api, string gameId)
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(1) };
            return new SiteContent(http, api + "/api/v1/games/" + Uri.EscapeDataString(gameId));
        }

        private static List<Dictionary<string, object>> Query(HttpClient http, string resource)
        {
            var all = new List<Dictionary<string, object>>();
            for (int page = 0; ; page++)
            {
                Dictionary<string, object> result = JsonReader.ParseObject(
                    Send(http, HttpMethod.Post, resource + "/query?size=" + PageSize + "&page=" + page, Everything));
                all.AddRange(Objects(result.GetArray("content")));
                if (page + 1 >= (result.GetInt("totalPages") ?? 0)) return all;
            }
        }

        private static string Send(HttpClient http, HttpMethod method, string url, string body)
        {
            using var request = new HttpRequestMessage(method, url);
            if (body != null) request.Content = new StringContent(body, Encoding.UTF8, "application/json");
            using HttpResponseMessage response = http.Send(request);
            response.EnsureSuccessStatusCode();
            return response.Content.ReadAsStringAsync().GetAwaiter().GetResult();
        }

        public bool HasIcon(ContentDoc doc) => _withIcon.Contains(doc.Kind + "/" + doc.ExtId);

        /// <summary>Tem mais de uma versão no site: nome, descrição e preço de lá valem mais que os daqui.</summary>
        public bool IsEdited(ContentDoc doc) => _edited.Contains(doc.Kind + "/" + doc.ExtId);

        /// <summary>Media fica nulo de propósito: assim o servidor mantém as imagens ligadas.</summary>
        private T Track<T>(T doc, Dictionary<string, object> source) where T : ContentDoc
        {
            string key = doc.Kind + "/" + doc.ExtId;
            if (Objects(source.GetArray("media")).Any(media => media.GetString("usage") == "icon")) _withIcon.Add(key);
            if ((source.GetObject("meta")?.GetInt("revision") ?? 1) > 1) _edited.Add(key);
            return doc;
        }

        private ItemDoc Item(Dictionary<string, object> doc) => Track(new ItemDoc
        {
            ExtId = doc.GetString("extId"),
            Name = doc.GetString("name"),
            Summary = doc.GetString("summary"),
            Description = doc.GetString("description"),
            RarityCode = doc.GetString("rarityCode"),
            Level = doc.GetInt("level"),
            BaseBuyPrice = Number(doc, "baseBuyPrice"),
            BaseSellPrice = Number(doc, "baseSellPrice"),
            Currency = doc.GetObject("currency") is { } currency ? new Reference(currency.GetString("kind"), currency.GetString("extId")) : null,
            VariantOf = doc.GetString("variantOf"),
            Attributes = doc.GetObject("attributes") ?? new Dictionary<string, object>(),
            Categories = Strings(doc, "categories"),
            Events = Strings(doc, "events"),
        }, doc);

        private EntityDoc Entity(Dictionary<string, object> doc)
        {
            var entity = new EntityDoc
            {
                ExtId = doc.GetString("extId"),
                Name = doc.GetString("name"),
                Summary = doc.GetString("summary"),
                Description = doc.GetString("description"),
                RarityCode = doc.GetString("rarityCode"),
                Level = doc.GetInt("level"),
                RespawnDelayMinutes = doc.GetInt("respawnDelayMinutes"),
                BaseBuyPrice = Number(doc, "baseBuyPrice"),
                BaseSellPrice = Number(doc, "baseSellPrice"),
                VariantOf = doc.GetString("variantOf"),
                Attributes = doc.GetObject("attributes") ?? new Dictionary<string, object>(),
                Categories = Strings(doc, "categories"),
                Events = Strings(doc, "events"),
            };
            foreach (Dictionary<string, object> row in Objects(doc.GetArray("drops")))
                entity.Drops.Add(new Drop(Target(row), Number(row, "amount") ?? 1, Number(row, "maxAmount"), Number(row, "chance")) { Condition = row.GetString("condition") });
            foreach (Dictionary<string, object> row in Objects(doc.GetArray("requirements")))
                entity.Requirements.Add(new Requirement(Target(row), Number(row, "amount") ?? 1, row.GetBool("notConsumed"),
                    row.GetInt("level"), row.GetString("levelOperator")));
            return Track(entity, doc);
        }

        private static Reference Target(Dictionary<string, object> row)
        {
            Dictionary<string, object> target = row.GetObject("target");
            return new Reference(target.GetString("kind"), target.GetString("extId"));
        }

        private static double? Number(Dictionary<string, object> doc, string key) =>
            doc.TryGetValue(key, out object value) && value != null ? Convert.ToDouble(value) : null;

        private static List<string> Strings(Dictionary<string, object> doc, string key) =>
            (doc.GetArray(key) ?? new List<object>()).OfType<string>().ToList();

        private static IEnumerable<Dictionary<string, object>> Objects(List<object> values) =>
            (values ?? new List<object>()).OfType<Dictionary<string, object>>();
    }
}
