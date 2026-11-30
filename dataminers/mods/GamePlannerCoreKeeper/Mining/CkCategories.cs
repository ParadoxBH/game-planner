using System.Collections.Generic;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Categorias de item. As do jogo vêm dos ObjectIDCategoryDataBlock (a mesma árvore do filtro da bancada:
    /// "Equipamento" > "Elmo"), com nome traduzido em ItemCategory/&lt;bloco&gt;. As de topo viram categoria
    /// principal no site. Algumas extras do minerador (ingrediente, comida cozida) completam o que o jogo não
    /// agrupa. Cada categoria só entra no dataset quando um item a usa.
    /// </summary>
    internal sealed class CkCategories
    {
        public const string Other = "other";
        public const string CookingIngredient = "cooking_ingredient";
        public const string CookedFood = "cooked_food";
        public const string GoldenIngredient = "golden_ingredient";
        public const string CraftingStation = "crafting_station";
        public const string Boss = "boss";
        public const string LootContainer = "loot_container";
        public const string FishingSpot = "fishing_spot";

        private static readonly Dictionary<string, string> ExtraNames = new Dictionary<string, string>
        {
            { Other, "Outros" },
            { CookingIngredient, "Ingredientes de culinária" },
            { CookedFood, "Comidas cozidas" },
            { GoldenIngredient, "Ingredientes dourados" },
            { CraftingStation, "Bancadas de fabricação" },
            { Boss, "Chefes" },
            { LootContainer, "Baús e objetos com saque" },
            { FishingSpot, "Pontos de pesca" },
        };

        private readonly MinedDataset _dataset;

        /// <summary>ObjectID -> categorias do jogo (sub-categoria e a de topo dela).</summary>
        private readonly Dictionary<ObjectID, List<string>> _byObject = new Dictionary<ObjectID, List<string>>();

        private readonly Dictionary<string, CategoryDoc> _gameCategories = new Dictionary<string, CategoryDoc>();

        public CkCategories(MinedDataset dataset)
        {
            _dataset = dataset;
            LoadGameCategories();
        }

        private void LoadGameCategories()
        {
            IEnumerable<ObjectIDCategoryDataBlock> blocks;
            try { blocks = ObjectIDCategoryCache.Categories; }
            catch (System.Exception e)
            {
                _dataset.Warn("Categorias do jogo indisponíveis: " + e.Message);
                return;
            }
            if (blocks == null) return;

            foreach (ObjectIDCategoryDataBlock block in blocks)
            {
                if (block == null || string.IsNullOrEmpty(block.name)) continue;
                ObjectIDCategoryDataBlock parent = block.ParentCategory;
                string id = Register(block, parent == null);

                var chain = new List<string> { id };
                if (parent != null && !string.IsNullOrEmpty(parent.name)) chain.Add(Register(parent, true));

                foreach (ObjectID objectId in block.ObjectIds)
                {
                    if (!_byObject.TryGetValue(objectId, out List<string> list)) _byObject[objectId] = list = new List<string>();
                    foreach (string c in chain)
                        if (!list.Contains(c)) list.Add(c);
                }
            }
        }

        private string Register(ObjectIDCategoryDataBlock block, bool primary)
        {
            string id = ExtId.SnakeCase(block.name);
            if (!_gameCategories.ContainsKey(id))
            {
                string name = CkNames.Category(block.name) ?? CkNames.Humanize(block.name.Replace('_', ' '));
                _gameCategories[id] = new CategoryDoc(id, name, CategoryDoc.ForBoth, primary);
            }
            return id;
        }

        /// <summary>Categorias do jogo do objeto; Other quando ele não está em nenhuma.</summary>
        public void ApplyGame(ItemDoc doc, ObjectID id) => ApplyGame(doc.Categories, id);

        public void ApplyGame(EntityDoc doc, ObjectID id) => ApplyGame(doc.Categories, id);

        /// <summary>Categoria extra do minerador.</summary>
        public void Apply(ItemDoc doc, string code) => Apply(doc.Categories, code, CategoryDoc.ForItem);

        public void Apply(EntityDoc doc, string code) => Apply(doc.Categories, code, CategoryDoc.ForEntity);

        private void ApplyGame(List<string> categories, ObjectID id)
        {
            if (_byObject.TryGetValue(id, out List<string> ids))
            {
                foreach (string c in ids)
                {
                    if (!_dataset.Contains("categories", c)) _dataset.Add(_gameCategories[c]);
                    if (!categories.Contains(c)) categories.Add(c);
                }
            }
            else
            {
                Apply(categories, Other, CategoryDoc.ForBoth);
            }
        }

        private void Apply(List<string> categories, string code, string appliesTo)
        {
            if (!_dataset.Contains("categories", code))
                _dataset.Add(new CategoryDoc(code, ExtraNames.TryGetValue(code, out string name) ? name : code,
                    code == Other ? CategoryDoc.ForBoth : appliesTo, primary: code == Other || code == Boss || code == LootContainer || code == FishingSpot));
            if (!categories.Contains(code)) categories.Add(code);
        }
    }
}
