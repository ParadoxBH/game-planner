using System;
using System.Collections.Generic;
using System.Linq;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Hytale.Source;
using GamePlanner.Hytale.World;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>O que os mapeadores compartilham: assets, dataset, tabelas resolvidas e o que vai para o relatório.</summary>
    public sealed class HytaleContext
    {
        public readonly HytaleAssets Assets;
        public readonly MinedDataset Dataset;
        public readonly BlockNames Blocks;
        public readonly DropTables Drops;
        public readonly NpcRoles Roles;
        public readonly SortedSet<string> MissingMarkers = new SortedSet<string>(StringComparer.Ordinal);
        public readonly SortedSet<string> MissingSpawners = new SortedSet<string>(StringComparer.Ordinal);

        /// <summary>Itens citados por receita, drop ou local: o mapeador de itens inclui mesmo os que filtraria.</summary>
        public readonly HashSet<string> ReferencedItems = new HashSet<string>(StringComparer.Ordinal);

        /// <summary>NPCs citados por marcador, spawn ou estrutura.</summary>
        public readonly HashSet<string> ReferencedNpcs = new HashSet<string>(StringComparer.Ordinal);

        public HytaleContext(HytaleAssets assets, MinedDataset dataset)
        {
            Assets = assets;
            Dataset = dataset;
            Blocks = new BlockNames(assets.Items);
            Drops = new DropTables(assets.Drops, assets.Items);
            Roles = new NpcRoles(assets.NpcRoles);
            Time = new GameTime(assets.GameplayConfigs.Get("Default"));
        }

        public LangTable Lang => Assets.Lang;

        public readonly GameTime Time;

        /// <summary>"*Fish_Bluegill_Item_State_Rare" -> "Fish_Bluegill_Item_State_Rare".</summary>
        public static string ItemExtId(string itemId) => ExtId.Sanitize(itemId.TrimStart('*'));

        /// <summary>Atributos que outros mapeadores descobrem; o de itens e o de NPCs, que rodam por último, aplicam.</summary>
        public readonly Dictionary<string, Dictionary<string, object>> ItemAttributes = new Dictionary<string, Dictionary<string, object>>(StringComparer.Ordinal);
        public readonly Dictionary<string, Dictionary<string, object>> NpcAttributes = new Dictionary<string, Dictionary<string, object>>(StringComparer.Ordinal);

        public void ItemAttribute(string item, string key, object value) => Put(ItemAttributes, item, key, value);
        public void NpcAttribute(string npc, string key, object value) => Put(NpcAttributes, npc, key, value);

        private static void Put(Dictionary<string, Dictionary<string, object>> map, string id, string key, object value)
        {
            if (!map.TryGetValue(id, out Dictionary<string, object> values)) map[id] = values = new Dictionary<string, object>();
            values.TryAdd(key, value);
        }

        private readonly HashSet<string> _addedRecipes = new HashSet<string>(StringComparer.Ordinal);

        /// <summary>Papéis fundidos dão a mesma receita: vale a primeira.</summary>
        public void AddOnce(RecipeDoc doc)
        {
            if (_addedRecipes.Add(doc.ExtId)) Dataset.Add(doc);
        }

        /// <summary>Linhas de drop como produtos de receita: quantidade média, com a chance.</summary>
        public List<RecipeOutput> ToOutputs(IEnumerable<DropRow> rows) =>
            rows.Where(r => Assets.Items.Contains(r.ItemId) && r.Max > 0).Select(r => new RecipeOutput(Item(r.ItemId),
                Math.Max(0.01, Math.Round(r.Max > r.Min ? (r.Min + r.Max) / 2 : r.Min, 2)))
            {
                Chance = r.Chance < 0.9995 ? Math.Max(0.000001, Math.Round(r.Chance, 6)) : null,
            }).ToList();

        public Reference Item(string itemId)
        {
            // Receita ou drop que cita um bloco num estado ("*Deco_Tankard_State_Filled_Water") quer o item base.
            // Estado que é item por si só (peixe raro, balde com leite) fica como está.
            if (itemId.StartsWith('*') && !Assets.Items.Contains(itemId) && Blocks.ItemOf(itemId) is string baseItem) itemId = baseItem;
            ReferencedItems.Add(itemId);
            return Reference.Item(ItemExtId(itemId));
        }

        /// <summary>
        /// Papéis que são o mesmo bicho com outro comportamento (Tamed_X, X_Patrol, X_Wander): mesmo nome, visual, vida e
        /// drops. Apontam para o papel base, preenchido por NpcMapper.Prepare antes de qualquer local citar NPC.
        /// </summary>
        public readonly Dictionary<string, string> NpcAliases = new Dictionary<string, string>(StringComparer.Ordinal);

        public string CanonicalNpc(string roleId) => NpcAliases.TryGetValue(roleId, out string target) ? target : roleId;

        public Reference Npc(string roleId)
        {
            roleId = CanonicalNpc(roleId);
            ReferencedNpcs.Add(roleId);
            return Reference.Entity(roleId);
        }

        /// <summary>Linhas de drop no formato da API. Chance 1 não vai; quantidades redondas a 2 casas.</summary>
        public List<Drop> ToDrops(IEnumerable<DropRow> rows, double factor = 1) =>
            rows.Where(r => Assets.Items.Contains(r.ItemId) && r.Max > 0).Select(r =>
            {
                double chance = Math.Min(1, r.Chance * factor);
                double min = Math.Max(0.01, Math.Round(r.Min, 2)), max = Math.Round(r.Max, 2); // a API exige amount > 0
                return new Drop(Item(r.ItemId), min, max > min ? max : null, chance >= 0.9995 ? null : Math.Round(chance, 4));
            }).ToList();

        /// <summary>Liga o ícone ao documento, se o PNG existe no zip.</summary>
        public void Icon(ContentDoc doc, string iconPath)
        {
            if (string.IsNullOrEmpty(iconPath)) return;
            string key = iconPath.Replace('\\', '/').Replace(".png", "", StringComparison.OrdinalIgnoreCase);
            if (!Dataset.Images.ContainsKey(key))
            {
                byte[] png = Assets.Image(iconPath);
                if (png == null) return;
                Dataset.Images[key] = png;
            }
            doc.IconImage = key;
        }
    }
}
