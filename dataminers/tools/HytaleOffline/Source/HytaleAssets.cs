using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;

namespace GamePlanner.Hytale.Source
{
    /// <summary>
    /// Tudo que a ferramenta lê do Assets.zip, carregado uma vez. Os catálogos são as pastas de Server/ que o
    /// mapeamento usa; os prefabs ficam só listados aqui e são lidos sob demanda por <see cref="PrefabScanner"/>,
    /// porque somam ~2 GB de JSON.
    /// </summary>
    public sealed class HytaleAssets : IDisposable
    {
        public readonly AssetArchive Archive;
        public readonly LangTable Lang;
        public readonly List<string> Warnings = new List<string>();

        public readonly AssetCatalog Items;
        public readonly AssetCatalog Zones;
        public readonly AssetCatalog Biomes;
        public readonly AssetCatalog PrefabPatterns;
        public readonly AssetCatalog Covers;
        public readonly AssetCatalog Layers;
        public readonly AssetCatalog CaveTypes;
        public readonly AssetCatalog CaveNodes;
        public readonly AssetCatalog UniquePrefabs;
        public readonly AssetCatalog SpawnMarkers;
        public readonly AssetCatalog WorldSpawns;
        public readonly AssetCatalog BlockSpawners;
        public readonly AssetCatalog Recipes;
        public readonly AssetCatalog Drops;
        public readonly AssetCatalog Qualities;
        public readonly AssetCatalog ItemCategories;
        public readonly AssetCatalog NpcRoles;
        public readonly AssetCatalog NpcGroups;
        public readonly AssetCatalog BarterShops;
        public readonly AssetCatalog Coops;
        public readonly AssetCatalog GrowthModifiers;
        public readonly AssetCatalog GameplayConfigs;

        /// <summary>
        /// Estados de item que são outro item no inventário ("State": {"Rare": {"Variant": true, ...}}): o peixe raro,
        /// o balde com leite. Receitas e drops citam "*Fish_Bluegill_Item_State_Rare", que é o id deles em Items.
        /// </summary>
        public readonly Dictionary<string, (string Base, string State)> ItemStates =
            new Dictionary<string, (string, string)>(StringComparer.Ordinal);

        /// <summary>Id com pontos de cada prefab -> caminho no zip. Ids sem diferença de caixa, como no jogo.</summary>
        public readonly Dictionary<string, string> Prefabs = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private readonly List<string> _prefabIds;

        /// <summary>Pastas de prefab que são de teste ou ferramenta e não aparecem no mundo.</summary>
        private static readonly string[] IgnoredPrefabRoots = { "Testing.", "TestTree.", "_" };

        public HytaleAssets(string zipPath, string locale)
        {
            Archive = new AssetArchive(zipPath);
            Lang = LangTable.Load(Archive, locale);
            Items = new AssetCatalog(Archive, "Server/Item/Items/", true, Warnings);
            Zones = new AssetCatalog(Archive, "Server/WorldGen/Zones/", false, Warnings);
            Biomes = new AssetCatalog(Archive, "Server/WorldGen/Biomes/", false, Warnings);
            PrefabPatterns = new AssetCatalog(Archive, "Server/WorldGen/PrefabPatterns/", false, Warnings);
            Covers = new AssetCatalog(Archive, "Server/WorldGen/Covers/", false, Warnings);
            Layers = new AssetCatalog(Archive, "Server/WorldGen/Layers/", false, Warnings);
            CaveTypes = new AssetCatalog(Archive, "Server/WorldGen/CaveTypes/", false, Warnings);
            CaveNodes = new AssetCatalog(Archive, "Server/WorldGen/CaveNodes/", false, Warnings);
            UniquePrefabs = new AssetCatalog(Archive, "Server/WorldGen/UniquePrefabs/", false, Warnings);
            SpawnMarkers = new AssetCatalog(Archive, "Server/NPC/Spawn/Markers/", false, Warnings);
            WorldSpawns = new AssetCatalog(Archive, "Server/NPC/Spawn/World/", false, Warnings);
            BlockSpawners = new AssetCatalog(Archive, "Server/Item/Block/Spawners/", false, Warnings);
            Recipes = new AssetCatalog(Archive, "Server/Item/Recipes/", false, Warnings);
            Drops = new AssetCatalog(Archive, "Server/Drops/", false, Warnings);
            Qualities = new AssetCatalog(Archive, "Server/Item/Qualities/", false, Warnings);
            ItemCategories = new AssetCatalog(Archive, "Server/Item/Category/", false, Warnings);
            NpcRoles = new AssetCatalog(Archive, "Server/NPC/Roles/", false, Warnings);
            NpcGroups = new AssetCatalog(Archive, "Server/NPC/Groups/", false, Warnings);
            BarterShops = new AssetCatalog(Archive, "Server/BarterShops/", false, Warnings);
            Coops = new AssetCatalog(Archive, "Server/Farming/Coops/", false, Warnings);
            GrowthModifiers = new AssetCatalog(Archive, "Server/Farming/Modifiers/", false, Warnings);
            GameplayConfigs = new AssetCatalog(Archive, "Server/GameplayConfigs/", false, Warnings);
            AddItemStates();

            foreach (string path in Archive.List(PrefabScanner.Root, PrefabScanner.Suffix))
            {
                string id = PrefabScanner.IdOf(path);
                if (IgnoredPrefabRoots.Any(root => id.StartsWith(root, StringComparison.OrdinalIgnoreCase))) continue;
                Prefabs[id] = path;
            }
            _prefabIds = Prefabs.Keys.OrderBy(k => k, StringComparer.OrdinalIgnoreCase).ToList();
        }

        /// <summary>
        /// Prefabs que uma referência do gerador escolhe. "A.B.*" é tudo sob a pasta A/B (em qualquer
        /// profundidade); "A.B.C" é o arquivo, ou a pasta inteira se não houver arquivo com esse nome.
        /// </summary>
        public List<string> MatchPrefabs(string reference)
        {
            if (string.IsNullOrWhiteSpace(reference)) return new List<string>();
            string r = reference.Trim().Replace('/', '.');
            if (r.EndsWith(".*")) return UnderFolder(r[..^1]);
            if (r == "*") return new List<string>(_prefabIds);
            if (Prefabs.ContainsKey(r)) return new List<string> { Prefabs.Keys.First(k => k.Equals(r, StringComparison.OrdinalIgnoreCase)) };
            return UnderFolder(r + ".");
        }

        private List<string> UnderFolder(string prefix) =>
            _prefabIds.Where(id => id.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)).ToList();

        private void AddItemStates()
        {
            foreach (string id in Items.Ids.ToList())
            {
                if (id.StartsWith("Template_", StringComparison.Ordinal)) continue;
                if (Json.Obj(Items.Get(id), "State") is not JsonObject states) continue;
                foreach (var state in states)
                {
                    if (state.Value is not JsonObject over || !Json.Bool(over, "Variant")) continue;
                    var json = (JsonObject)Items.Get(id).DeepClone();
                    AssetCatalog.Merge(json, over);
                    // O bloco e a receita são do item base: repetidos aqui, virariam coleta e fabricação em dobro.
                    json.Remove("State");
                    json.Remove("Recipe");
                    json.Remove("BlockType");
                    string stateId = "*" + id + "_State_" + state.Key;
                    Items.AddDerived(stateId, id, json);
                    ItemStates[stateId] = (id, state.Key);
                }
            }
        }

        /// <summary>
        /// Nome traduzido do item, se o asset tem chave de tradução. Estado com o nome do item base (peixe raro)
        /// ganha a qualidade entre parênteses.
        /// </summary>
        public string ItemName(string itemId)
        {
            string name = OwnName(itemId);
            if (name == null || !ItemStates.TryGetValue(itemId, out var state) || name != OwnName(state.Base)) return name;
            string quality = Json.Str(Items.Get(itemId), "Quality");
            string label = quality == null ? null : Lang.Get(Json.Str(Qualities.Get(quality), "LocalizationKey"));
            return name + " (" + (label ?? state.State.Replace('_', ' ')) + ")";
        }

        private string OwnName(string itemId)
        {
            var item = Items.Get(itemId);
            JsonObject translation = Json.Obj(item, "TranslationProperties");
            string name = Lang.Get(Json.Str(translation, "Name")) ?? Lang.Get("server.items." + itemId + ".name");
            // "Receita: {itemName}", com NameArguments dizendo a chave de cada lacuna.
            if (name != null && Json.Obj(translation, "NameArguments") is JsonObject arguments)
                foreach (var argument in arguments)
                    if (Lang.Get(Json.Str(arguments, argument.Key)) is string value)
                        name = name.Replace("{" + argument.Key + "}", value);
            return name;
        }

        /// <summary>
        /// PNG de um caminho de ícone como os assets escrevem ("Icons/ItemsGenerated/X.png"), que fica em Common/.
        /// Null se não existe.
        /// </summary>
        public byte[] Image(string iconPath)
        {
            if (string.IsNullOrEmpty(iconPath)) return null;
            string path = iconPath.StartsWith("Common/", StringComparison.Ordinal) ? iconPath : "Common/" + iconPath;
            return Archive.Contains(path) ? Archive.ReadBytes(path) : null;
        }

        public void Dispose() => Archive.Dispose();
    }
}
