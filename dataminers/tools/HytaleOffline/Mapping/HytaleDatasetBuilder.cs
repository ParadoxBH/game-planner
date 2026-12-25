using System;
using System.Linq;
using GamePlanner.Core.Mining;
using GamePlanner.Hytale.Source;
using GamePlanner.Hytale.World;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>Monta o dataset do Hytale na ordem em que um passo depende do outro.</summary>
    public sealed class HytaleDatasetBuilder
    {
        public const string DefaultGameId = "hytale";
        public const string GameName = "Hytale";

        public HytaleContext Context { get; private set; }
        public WorldGraph Graph { get; private set; }
        public PrefabComposer Composer { get; private set; }
        public WorldMapper World { get; private set; }
        public ItemMapper Items { get; private set; }
        public RecipeMapper Recipes { get; private set; }
        public NpcMapper Npcs { get; private set; }
        public SpawnMapper Spawns { get; private set; }
        public FarmingMapper Farming { get; private set; }
        public LivestockMapper Livestock { get; private set; }

        public MinedDataset Build(HytaleAssets assets, string gameId, int parallelism, Action<string> log)
        {
            var dataset = new MinedDataset(gameId, GameName);
            Context = new HytaleContext(assets, dataset);

            // Itens e NPCs vão por último: entram os que algum local, receita, drop ou spawn citou, mesmo os
            // que o filtro deixaria de fora (depuração, modelo).
            Items = new ItemMapper(Context);
            Recipes = new RecipeMapper(Context);
            Npcs = new NpcMapper(Context);
            Items.DefineCatalog();
            Recipes.DefineCatalog();
            Npcs.DefineCatalog();
            Farming = new FarmingMapper(Context);
            Livestock = new LivestockMapper(Context);
            Farming.DefineCatalog();
            Livestock.DefineCatalog();
            Npcs.Prepare();

            log("Gerador de mundo...");
            Graph = WorldGraph.Build(assets);
            log($"  {Graph.Regions.Count} regiões, {Graph.Biomes.Count} biomas, {Graph.Caves.Count} tipos de caverna");

            log("Prefabs...");
            Composer = new PrefabComposer(assets) { Parallelism = parallelism };
            Composer.Load(WorldMapper.References(Graph).Concat(Farming.PrefabReferences()), log);

            log("Locais e recursos...");
            World = new WorldMapper(Context, Graph, Composer);
            World.Map();

            log("Receitas e bancadas...");
            Recipes.AddResourceTypes();
            Recipes.AddBenches();
            Recipes.AddRecipes();
            Recipes.AddGathering();

            log("Plantio, pesca, criação e lojas...");
            Farming.AddGrowth(Composer);
            Livestock.AddAll();
            new ShopMapper(Context).AddShops();

            log("Spawns de NPC...");
            Spawns = new SpawnMapper(Context, Graph);
            Spawns.AddSpawns();

            log("NPCs...");
            Npcs.AddNpcs();

            log("Itens...");
            Items.UseResourceTypes(Recipes.ResourceMembers);
            Items.AddItems();

            foreach (string warning in assets.Warnings) dataset.Warn(warning);
            if (Context.Blocks.Unknown.Count > 0)
                dataset.Warn($"{Context.Blocks.Unknown.Count} nomes de bloco sem item (lista no raw\\report.md)");
            if (Context.Drops.Missing.Count > 0)
                dataset.Warn($"{Context.Drops.Missing.Count} tabelas de drop citadas sem arquivo (lista no raw\\report.md)");
            if (Spawns.UnplacedRules.Count > 0)
                dataset.Warn($"{Spawns.UnplacedRules.Count} regras de spawn sem bioma ou caverna com o ambiente (lista no raw\\report.md)");
            if (Composer.Unmatched.Count > 0)
                dataset.Warn($"{Composer.Unmatched.Count} referências a prefab sem arquivo (lista no raw\\report.md)");
            return dataset;
        }
    }
}
