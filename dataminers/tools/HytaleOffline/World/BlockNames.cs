using System;
using System.Collections.Generic;
using GamePlanner.Hytale.Source;

namespace GamePlanner.Hytale.World
{
    /// <summary>
    /// Do nome de bloco no mundo ao item. Quase todo bloco é um item com o mesmo id; um bloco num estado
    /// (canto de cerca, estágio de planta) vem como "*Base_State_Definitions_Estado" e conta como o item Base;
    /// propriedades depois de "|" (rotação) não mudam o item.
    /// "Empty" é ar; os blocos de spawner são marcadores do editor e somem na geração.
    /// </summary>
    public sealed class BlockNames
    {
        private const string StateMarker = "_State_Definitions_";

        private static readonly HashSet<string> NotResources = new HashSet<string>(StringComparer.Ordinal)
        {
            "Empty", "Block_Spawner_Block", "Prefab_Spawner_Block",
        };

        private readonly AssetCatalog _items;
        private readonly Dictionary<string, string> _cache = new Dictionary<string, string>(StringComparer.Ordinal);

        /// <summary>Nomes que não viraram item, com quantas vezes apareceram (para o relatório).</summary>
        public readonly Dictionary<string, int> Unknown = new Dictionary<string, int>(StringComparer.Ordinal);

        public BlockNames(AssetCatalog items) { _items = items; }

        /// <summary>Id do item do bloco, ou null se não é recurso (ar, spawner) ou não há item.</summary>
        public string ItemOf(string block)
        {
            if (block == null || NotResources.Contains(block)) return null;
            if (_cache.TryGetValue(block, out string cached))
            {
                if (cached == null) Unknown[block] = Unknown.TryGetValue(block, out int n) ? n + 1 : 1;
                return cached;
            }
            string name = block.TrimStart('*');
            int props = name.IndexOf('|');
            if (props > 0) name = name[..props]; // "Plant_Moss_Cave_Green|Pitch=180": bloco girado
            int state = name.IndexOf(StateMarker, StringComparison.Ordinal);
            if (state > 0) name = name[..state];
            else if (block.StartsWith('*') && name.IndexOf("_State_", StringComparison.Ordinal) is int shortState && shortState > 0)
                name = name[..shortState]; // "*Deco_Tankard_State_Filled_Water"
            string item = _items.Contains(name) ? name : null;
            _cache[block] = item;
            if (item == null) Unknown[block] = 1;
            return item;
        }
    }
}
