using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Mapping
{
    /// <summary>
    /// Zonas viram locais com área, nomes de lugar viram locais em ponto, e cada marcador vira um ponto de surgimento
    /// com posição, ligado à zona. É a ligação com a zona que faz a tela do local listar o que há nela.
    /// </summary>
    public sealed class FareverDatasetBuilder
    {
        public const string DefaultGameId = "farever";

        /// <summary>
        /// O quadrado que a arte do mapa do jogo cobre: com ele nos limites, a imagem de fundo cai alinhada com os
        /// pontos.
        /// </summary>
        private static readonly MapBounds WorldBounds = new MapBounds(-1536, -11264, 12800, 3072);

        private readonly MetaForgeSource _source;
        private readonly MinedDataset _dataset;
        private readonly bool _hasBackground;
        private readonly ZoneMap _zones;
        private readonly Dictionary<string, EntityDoc> _entities = new Dictionary<string, EntityDoc>();
        private readonly Dictionary<string, int> _spawnIds = new Dictionary<string, int>();
        private readonly HashSet<string> _unknown = new HashSet<string>();
        private int _offshore;

        private FareverDatasetBuilder(MetaForgeSource source, string gameId, bool hasBackground)
        {
            _hasBackground = hasBackground;
            _source = source;
            _dataset = new MinedDataset(gameId, "Farever");
            _zones = new ZoneMap(source.Borders);
        }

        public static MinedDataset Build(MetaForgeSource source, string gameId, bool hasBackground) =>
            new FareverDatasetBuilder(source, gameId, hasBackground).Build();

        private MinedDataset Build()
        {
            foreach ((string id, string name) in MarkerCatalog.PrimaryCategories)
                _dataset.Add(new CategoryDoc(id, name, CategoryDoc.ForEntity, primary: true));
            foreach ((string id, string name) in MarkerCatalog.SubCategories)
                _dataset.Add(new CategoryDoc(id, name, CategoryDoc.ForEntity));
            foreach (KeyValuePair<string, string> group in MarkerCatalog.CreatureGroups)
                _dataset.Add(new CategoryDoc(group.Key, group.Value, CategoryDoc.ForEntity));

            _dataset.Add(new MapDoc
            {
                ExtId = MetaForgeSource.MapId,
                Name = "Siagarta",
                Description = "Dados do mapa: MetaForge (https://metaforge.app).",
                // Sem a arte, o procedural desenha as zonas sobre o mar.
                MapType = _hasBackground ? "single" : MapDoc.Procedural,
                DefaultView = "map",
                AvailableViews = { "map", "dashboard" },
                Bounds = WorldBounds,
                MinZoom = 2,
                MaxZoom = 8,
                // São mais de 6 mil pontos: abre só com as zonas e os coletáveis, e o resto se liga no filtro.
                DefaultFilters = new MapFilters { Types = { "spawn", "zone" }, Categories = { MarkerCatalog.Collectibles } },
            });

            AddLocations();
            Dictionary<string, string> quests = QuestNames();
            foreach (Marker marker in _source.Markers) AddMarker(marker, quests);

            foreach (EntityDoc entity in _entities.Values) _dataset.Add(entity);
            if (_offshore > 0) _dataset.Warn(_offshore + " pontos fora das fronteiras ficaram na zona mais próxima");
            return _dataset;
        }

        // ------------------------------------------------------------------ locais

        private void AddLocations()
        {
            foreach (KeyValuePair<string, NetTopologySuite.Geometries.Geometry> zone in _zones.Zones)
            {
                _dataset.Add(new LocationDoc
                {
                    ExtId = ZoneId(zone.Key),
                    Name = Title(zone.Key),
                    LocationType = "zone",
                    Map = MetaForgeSource.MapId,
                    Area = zone.Value.AsText(),
                });
            }

            List<Marker> dungeons = _source.Markers.Where(marker => marker.Subcategory == "dungeon-entrance").ToList();
            foreach (Marker dungeon in dungeons) AddPlace("dungeon." + Slug(dungeon.Name), dungeon.Name, "dungeon", dungeon.X, dungeon.Y);
            var dungeonNames = new HashSet<string>(dungeons.Select(dungeon => Slug(dungeon.Name)));
            foreach (Place place in _source.Places)
                if (!dungeonNames.Contains(Slug(place.Name))) AddPlace("place." + Slug(place.Name), place.Name, "poi", place.X, place.Y);
        }

        private void AddPlace(string extId, string name, string type, double x, double y)
        {
            string zone = _zones.Find(x, y, out _);
            _dataset.Add(new LocationDoc
            {
                ExtId = extId,
                Name = name,
                LocationType = type,
                Parent = zone == null ? null : ZoneId(zone),
                Map = MetaForgeSource.MapId,
                Area = Wkt(x, y),
            });
        }

        // ------------------------------------------------------------------ marcadores

        private void AddMarker(Marker marker, Dictionary<string, string> quests)
        {
            string name = marker.Name;
            EntityDoc entity;
            switch (marker.Category)
            {
                case "creature":
                    if (!MarkerCatalog.CreatureGroups.ContainsKey(marker.Subcategory)) WarnUnknown(marker);
                    entity = Entity("creature." + Slug(name), name, MarkerCatalog.Creatures,
                        MarkerCatalog.CreatureGroups.ContainsKey(marker.Subcategory) ? marker.Subcategory : null);
                    break;
                case "orb-chest":
                    // "Hot Treasure: Magic Orb 1/3" e "Hot Treasure (Chest: Collect 3 Magic Orbs)".
                    entity = name.Contains("(Chest:")
                        ? Entity("orb-chest", "Orb Chest", MarkerCatalog.Collectibles)
                        : Entity("magic-orb", "Magic Orb", MarkerCatalog.Collectibles);
                    break;
                case "quest":
                    bool start = name.StartsWith("Quest Start: ", StringComparison.Ordinal);
                    entity = start
                        ? Entity("quest-start", "Quest Start", MarkerCatalog.Quests)
                        : Entity("quest-objective", "Quest Objective", MarkerCatalog.Quests);
                    name = start ? name.Substring("Quest Start: ".Length)
                        : quests.TryGetValue(marker.Subcategory, out string quest) ? quest + " — " + name : name;
                    break;
                default:
                    if (MarkerCatalog.Entities.TryGetValue(marker.Subcategory, out (string Name, string[] Categories) known))
                    {
                        entity = Entity(marker.Subcategory, known.Name, known.Categories);
                    }
                    else
                    {
                        WarnUnknown(marker);
                        entity = Entity(marker.Subcategory, Title(marker.Subcategory), MarkerCatalog.Points);
                    }
                    break;
            }

            string zone = _zones.Find(marker.X, marker.Y, out bool inside);
            if (!inside) _offshore++;
            _dataset.Add(new SpawnPointDoc
            {
                ExtId = SpawnId(marker),
                Name = string.Equals(name, entity.Name, StringComparison.OrdinalIgnoreCase) ? null : name,
                Map = MetaForgeSource.MapId,
                Location = zone == null ? null : ZoneId(zone),
                Position = Wkt(marker.X, marker.Y),
                Occupants = { new Occupant(entity.ToReference()) },
            });
        }

        /// <summary>A mesma criatura pode estar em dois grupos (família e elite): fica uma entidade com os dois.</summary>
        private EntityDoc Entity(string extId, string name, params string[] categories)
        {
            if (!_entities.TryGetValue(extId, out EntityDoc entity))
                _entities[extId] = entity = new EntityDoc { ExtId = extId, Name = name };
            foreach (string category in categories)
                if (category != null && !entity.Categories.Contains(category)) entity.Categories.Add(category);
            return entity;
        }

        /// <summary>Id pela posição, e não pela ordem na resposta: marcador novo não desloca os ids dos outros.</summary>
        private string SpawnId(Marker marker)
        {
            string id = marker.Subcategory + "." +
                        ExtId.Fingerprint(marker.Name + "|" + Number(marker.X) + "|" + Number(-marker.Y));
            _spawnIds.TryGetValue(id, out int repeated);
            _spawnIds[id] = repeated + 1;
            return repeated == 0 ? id : id + "." + (repeated + 1);
        }

        /// <summary>Subcategoria -> nome da missão, tirado do ponto em que ela começa.</summary>
        private Dictionary<string, string> QuestNames()
        {
            var names = new Dictionary<string, string>();
            foreach (Marker marker in _source.Markers.Where(marker => marker.Category == "quest"))
            {
                Match match = Regex.Match(marker.Name, @"^Quest Start: (.+?) \(Talk to .+\)$");
                if (match.Success) names[marker.Subcategory] = match.Groups[1].Value;
            }
            return names;
        }

        private void WarnUnknown(Marker marker)
        {
            if (_unknown.Add(marker.Subcategory))
                _dataset.Warn("Subcategoria nova no MetaForge: " + marker.Category + "/" + marker.Subcategory + " (inclua em MarkerCatalog)");
        }

        // ------------------------------------------------------------------ texto

        private static string ZoneId(string key) => "zone." + key;

        private static string Title(string key) => CultureInfo.InvariantCulture.TextInfo.ToTitleCase(key.Replace('-', ' '))
            .Replace("Bel Etir", "Bel-Etir");

        internal static string Slug(string text)
        {
            var plain = new StringBuilder();
            foreach (char c in text.Normalize(NormalizationForm.FormD))
                if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark && c != '\'' && c != '’') plain.Append(char.ToLowerInvariant(c));
            return Regex.Replace(plain.ToString(), "[^a-z0-9]+", "-").Trim('-');
        }

        private static string Wkt(double x, double y) => "POINT (" + Number(x) + " " + Number(y) + ")";

        private static string Number(double value) => value.ToString("0.###", CultureInfo.InvariantCulture);
    }
}
