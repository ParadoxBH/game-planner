using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using GamePlanner.Core.Json;
using GamePlanner.Core.Model;
using GamePlanner.Farever.Mapping;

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
        /// <summary>Itens que alguma receita do site produz ou alguma loja vende.</summary>
        public readonly HashSet<string> Supplied = new HashSet<string>();
        public readonly HashSet<string> Shops;
        public readonly List<SpawnPointDoc> DungeonEntrances;
        public readonly List<SpawnPointDoc> DungeonBosses;
        public readonly List<SpawnPointDoc> SummoningStones;
        /// <summary>Baús e atividades.</summary>
        public readonly List<SpawnPointDoc> Rewards;
        public readonly List<SpawnPointDoc> Merchants;
        public readonly Dictionary<string, CollectionDoc> Collections;
        public readonly Dictionary<string, CollectionGroupDoc> CollectionGroups;
        public readonly HashSet<string> Categories;
        public readonly HashSet<string> Rarities;
        public readonly HashSet<string> Attributes;

        private readonly HashSet<string> _withIcon = new HashSet<string>();
        private readonly HashSet<string> _edited = new HashSet<string>();

        private SiteContent(HttpClient http, string root)
        {
            Entities = Query(http, root + "/entities").Select(Entity).ToList();
            Items = Query(http, root + "/items").Select(Item).ToDictionary(item => item.ExtId);
            List<Dictionary<string, object>> recipes = Query(http, root + "/recipes");
            Recipes = recipes.Select(doc => doc.GetString("extId")).ToHashSet();
            foreach (Dictionary<string, object> output in recipes.SelectMany(doc => Objects(doc.GetArray("outputs")))) Supplied.Add(Target(output).ExtId);
            Shops = Query(http, root + "/shops").Select(doc => doc.GetString("extId")).ToHashSet();
            foreach (Dictionary<string, object> offer in Query(http, root + "/shop-categories").SelectMany(doc => Objects(doc.GetArray("items")))) Supplied.Add(Target(offer).ExtId);
            DungeonEntrances = PointsOf(http, root, "dungeon-entrance");
            DungeonBosses = PointsOf(http, root, "dungeon-boss");
            SummoningStones = PointsOf(http, root, MarkerCatalog.SummoningStone);
            Rewards = MarkerCatalog.Rewards.SelectMany(entity => PointsOf(http, root, entity)).GroupBy(point => point.ExtId).Select(same => same.First()).ToList();
            Merchants = MarkerCatalog.Merchants.SelectMany(entity => PointsOf(http, root, entity)).ToList();
            Collections = Query(http, root + "/collections").Select(doc => Common(new CollectionDoc(), doc)).ToDictionary(doc => doc.ExtId);
            CollectionGroups = Query(http, root + "/collection-groups").Select(CollectionGroup).ToDictionary(doc => doc.ExtId);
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

        /// <summary>Código e nome original de tudo o que tem nome num recurso da API.</summary>
        public static List<(string ExtId, string Name)> Names(string api, string gameId, string resource) =>
            Texts(api, gameId, resource).Select(row => (row.ExtId, row.Name)).ToList();

        /// <summary>Com a descrição original, que pode ser nula.</summary>
        public static List<(string ExtId, string Name, string Description)> Texts(string api, string gameId, string resource)
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(1) };
            return Query(http, api + "/api/v1/games/" + Uri.EscapeDataString(gameId) + "/" + resource)
                .Select(doc => (doc.GetString("extId"), doc.GetString("name"), doc.GetString("description"))).Where(row => !string.IsNullOrWhiteSpace(row.Item2)).ToList();
        }

        /// <summary>Uma lista da API que não é paginada: atributos, raridades, layouts do mapa.</summary>
        public static List<Dictionary<string, object>> List(string api, string gameId, string resource)
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(1) };
            return Objects(JsonReader.Parse(Send(http, HttpMethod.Get, api + "/api/v1/games/" + Uri.EscapeDataString(gameId) + "/" + resource, null)) as List<object>).ToList();
        }

        private List<SpawnPointDoc> PointsOf(HttpClient http, string root, string entity) =>
            Query(http, root + "/spawn-points",
                "{\"type\":\"group\",\"operator\":\"and\",\"rules\":[{\"type\":\"rule\",\"field\":\"occupant\",\"operator\":\"equal\",\"value\":\"entity:" + entity + "\"}],\"groups\":[]}")
                .Select(SpawnPoint).ToList();

        private static List<Dictionary<string, object>> Query(HttpClient http, string resource, string filter = Everything)
        {
            var all = new List<Dictionary<string, object>>();
            for (int page = 0; ; page++)
            {
                Dictionary<string, object> result = JsonReader.ParseObject(
                    Send(http, HttpMethod.Post, resource + "/query?size=" + PageSize + "&page=" + page, filter));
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
                entity.Drops.Add(DropRow(row));
            foreach (Dictionary<string, object> row in Objects(doc.GetArray("requirements")))
                entity.Requirements.Add(new Requirement(Target(row), Number(row, "amount") ?? 1, row.GetBool("notConsumed"),
                    row.GetInt("level"), row.GetString("levelOperator")));
            return Track(entity, doc);
        }

        private static T Common<T>(T doc, Dictionary<string, object> source) where T : ContentDoc
        {
            doc.ExtId = source.GetString("extId");
            doc.Name = source.GetString("name");
            doc.Summary = source.GetString("summary");
            doc.Description = source.GetString("description");
            doc.Events = Strings(source, "events");
            return doc;
        }

        private static CollectionGroupDoc CollectionGroup(Dictionary<string, object> doc) => Common(new CollectionGroupDoc
        {
            Collections = Strings(doc, "collections"),
            Members = Objects(doc.GetArray("members")).Select(member => new Reference(member.GetString("kind"), member.GetString("extId"))).ToList(),
            Ordinal = doc.GetInt("ordinal"),
        }, doc);

        private SpawnPointDoc SpawnPoint(Dictionary<string, object> doc)
        {
            return Track(Common(new SpawnPointDoc
            {
                Map = doc.GetString("map"),
                Location = doc.GetString("location"),
                Position = doc.GetString("position"),
                RespawnMode = doc.GetString("respawnMode"),
                RespawnDelayMinutes = doc.GetInt("respawnDelayMinutes"),
                Occupants = Objects(doc.GetArray("occupants")).Select(row =>
                    new Occupant(Target(row), Number(row, "chance"), Number(row, "amount"), Number(row, "maxAmount"), row.GetInt("level"))).ToList(),
                Drops = Objects(doc.GetArray("drops")).Select(DropRow).ToList(),
                Conditions = Objects(doc.GetArray("conditions")).Select(Condition).ToList(),
            }, doc), doc);
        }

        private static SpawnConditionRow Condition(Dictionary<string, object> row) => new SpawnConditionRow(row.GetString("type"))
        {
            Value = row.GetString("value"),
            Target = row.GetObject("target") == null ? null : Target(row),
            Min = Number(row, "min"),
            Max = Number(row, "max"),
            Negated = row.GetBool("negated"),
        };

        private static Drop DropRow(Dictionary<string, object> row) =>
            new Drop(Target(row), Number(row, "amount") ?? 1, Number(row, "maxAmount"), Number(row, "chance")) { Condition = row.GetString("condition") };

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
