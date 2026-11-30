using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using PugTilemap;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Minera o Core Keeper a partir do PugDatabase: a lista de prefabs (IEntityMonoBehaviourData) que o
    /// ECSManager monta ao abrir o jogo, cada um com seu ObjectInfo e os componentes de authoring (bancada,
    /// ingrediente, comida, efeitos ao comer). Como o banco nasce no menu, dá para minerar sem entrar num mundo.
    ///
    /// Ids são os nomes do enum ObjectID ("CopperBar"), os mesmos da wiki. A culinária não vira receita (são
    /// centenas de pares de ingredientes): os ingredientes levam os dados da fórmula em atributos e a exportação
    /// grava cooking.json para a calculadora do site.
    /// </summary>
    internal sealed class CoreKeeperDataMiner : IDataMiner
    {
        public string DefaultGameId => "core-keeper";
        public string GameName => "Core Keeper";

        /// <summary>Dados de culinária da última mineração, para a exportação.</summary>
        public CookingData LastCooking { get; private set; }

        public bool CanMine(out string reason)
        {
            if (!PugDatabase.inited || PugDatabase.entityMonobehaviours == null || PugDatabase.entityMonobehaviours.Count == 0)
            {
                reason = "O banco de objetos do jogo ainda não carregou. Espere o menu principal aparecer.";
                return false;
            }
            reason = null;
            return true;
        }

        public IEnumerator Mine(MinedDataset dataset, MiningContext context)
        {
            var kit = new MiningKit(dataset, context);
            kit.AddRarities();

            context.Status("Minerando itens...");
            yield return ItemMiner.Mine(kit);

            context.Status("Minerando receitas das bancadas...");
            yield return RecipeMiner.Mine(kit);

            context.Status("Minerando inimigos, chefes, baús e drops...");
            yield return EnemyMiner.Mine(kit);

            context.Status("Montando o mapa: biomas e surgimentos...");
            yield return WorldMiner.Mine(kit);

            context.Status("Minerando lojas dos mercadores...");
            yield return ShopMiner.Mine(kit);

            context.Status("Montando conjuntos...");
            CollectionMiner.Mine(kit);

            LastCooking = kit.Cooking;

            var summary = new System.Text.StringBuilder("Mineração concluída:");
            foreach (var documents in dataset.Resources())
                if (documents.Count > 0) summary.Append(' ').Append(documents.Count).Append(' ').Append(documents[0].Resource).Append(',');
            summary.Append(' ').Append(kit.Cooking.Ingredients.Count).Append(" ingredientes, ")
                .Append(dataset.Images.Count).Append(" imagens, ").Append(dataset.Warnings.Count).Append(" avisos.");
            context.Status(summary.ToString());
            foreach (string warning in dataset.Warnings) context.Log.Warn(warning);
        }
    }

    internal sealed class FishingSpot
    {
        public readonly string EntityId;
        public readonly List<Biome> Biomes;
        public readonly List<Tileset> Waters;

        public FishingSpot(string entityId, List<Biome> biomes, List<Tileset> waters)
        {
            EntityId = entityId; Biomes = biomes; Waters = waters;
        }
    }

    /// <summary>O que todos os mineradores compartilham.</summary>
    internal sealed class MiningKit
    {
        private const long FrameBudgetMilliseconds = 25;

        /// <summary>Moeda dos preços de venda e dos mercadores.</summary>
        public const ObjectID Currency = ObjectID.AncientCoin;

        public readonly MinedDataset Dataset;
        public readonly MiningContext Context;
        public readonly CkCategories Categories;
        public readonly SpriteImageCollector Icons;
        public readonly CookingData Cooking = new CookingData();

        /// <summary>Pontos de pesca minerados, para o WorldMiner pôr no bioma.</summary>
        public readonly List<FishingSpot> FishingSpots = new List<FishingSpot>();

        /// <summary>ObjectID -> id do item minerado. Só entra quem virou item.</summary>
        public readonly Dictionary<ObjectID, string> ItemIds = new Dictionary<ObjectID, string>();

        private readonly Stopwatch _frame = Stopwatch.StartNew();

        public MiningKit(MinedDataset dataset, MiningContext context)
        {
            Dataset = dataset;
            Context = context;
            Categories = new CkCategories(dataset);
            // Ícones do jogo são pixel art de 16 px: ampliados sem suavizar até MaxImageSize (128 = 8x).
            Icons = new SpriteImageCollector(dataset, context) { PixelArtSize = context.MaxImageSize };
        }

        public bool ShouldYield()
        {
            if (_frame.ElapsedMilliseconds < FrameBudgetMilliseconds) return false;
            _frame.Restart();
            return true;
        }

        /// <summary>Todos os prefabs do jogo, sem os nulos.</summary>
        public static IEnumerable<IEntityMonoBehaviourData> Prefabs()
        {
            foreach (IEntityMonoBehaviourData data in PugDatabase.entityMonobehaviours)
                if (data != null && data.ObjectInfo != null && data.GameObject != null) yield return data;
        }

        /// <summary>Nome do enum; null para ids sem nome (objetos de mod, que não têm entrada no enum).</summary>
        public static string IdOf(ObjectID id)
        {
            if (id == ObjectID.None) return null;
            string name = id.ToString();
            return name.Length > 0 && char.IsDigit(name[0]) ? null : ExtId.Sanitize(name);
        }

        public static string RarityCode(Rarity rarity) => ExtId.SnakeCase(rarity.ToString());

        public Reference Item(ObjectID id) => ItemIds.TryGetValue(id, out string ext) ? Reference.Item(ext) : null;

        /// <summary>Raridades do jogo com as cores do jogo, nome traduzido quando existe.</summary>
        public void AddRarities()
        {
            Add(Rarity.Poor, "Ruim", "#9D9D9D", 0);
            Add(Rarity.Common, "Comum", "#FFFFFF", 1);
            Add(Rarity.Uncommon, "Incomum", "#5DD55D", 2);
            Add(Rarity.Rare, "Raro", "#4C9DF0", 3);
            Add(Rarity.Epic, "Épico", "#B565F2", 4);
            Add(Rarity.Legendary, "Lendário", "#F2A23C", 5);
        }

        private void Add(Rarity rarity, string fallbackName, string color, int ordinal) =>
            Dataset.Add(new RarityDoc(RarityCode(rarity), CkNames.Rarity(rarity) ?? fallbackName, color, ordinal));
    }
}
