using System.Collections.Generic;

namespace GamePlanner.Farever.Mapping
{
    /// <summary>Categorias do site e o que cada subcategoria do MetaForge vira. Para renomear algo, é aqui.</summary>
    public static class MarkerCatalog
    {
        public const string Collectibles = "coletaveis";
        public const string Plants = "plantas";
        public const string Ores = "minerios";
        public const string Resources = "recursos";
        public const string Points = "pontos-de-interesse";
        public const string Challenges = "desafios";
        public const string Services = "servicos";
        public const string Traversal = "travessia";
        public const string Creatures = "criaturas";
        public const string Quests = "missoes";

        /// <summary>Entidade dos pontos em que se usa uma Soulstone.</summary>
        public const string SummoningStone = "summoning-stone";

        /// <summary>Entidades cujos pontos dão loot: o que cada um dá está nas fases do jogo.</summary>
        public static readonly string[] Rewards =
        {
            "world-chest", "vault-chest", "recipe-chest", "orb-chest", "elite-encounter", "enemy-camp", "fight-arena", "timed-run",
            "plant-encounter", "ascension",
        };

        public static readonly string[] Merchants =
            { "npc-mounttamer", "npc-guild-merchant", "npc-demon-huntress", "npc-glory-merchant", "npc-quartermaster" };

        /// <summary>Recurso do mapa -> tabela de loot dele.</summary>
        public static readonly Dictionary<string, string> Gatherables = new Dictionary<string, string>
        {
            ["ore-copper"] = "Ore_Copper", ["ore-tin"] = "Ore_Tin", ["ore-iron"] = "Ore_Iron", ["ore-tungstene"] = "Tungstene",
            ["ore-frostite"] = "Frostite", ["madrigold"] = "Madrigold", ["lavendula"] = "Lavendula", ["ancientthyme"] = "AncientThyme",
            ["zealotus"] = "Zealotus", ["everweiss"] = "Everweiss", ["tulipear"] = "Tulipear", ["birdock"] = "Birdock",
        };

        /// <summary>As principais abrem listagem própria no site.</summary>
        public static readonly (string Id, string Name)[] PrimaryCategories =
        {
            (Collectibles, "Coletáveis"),
            (Resources, "Recursos"),
            (Points, "Pontos de interesse"),
            (Creatures, "Criaturas"),
            (Quests, "Missões"),
        };

        public static readonly (string Id, string Name)[] SubCategories =
        {
            (Plants, "Plantas"),
            (Ores, "Minérios"),
            (Challenges, "Desafios"),
            (Services, "NPCs e estações"),
            (Traversal, "Travessia"),
        };

        /// <summary>Subcategoria -> nome da entidade e categorias. Todo ponto da subcategoria é a mesma entidade.</summary>
        public static readonly Dictionary<string, (string Name, string[] Categories)> Entities =
            new Dictionary<string, (string, string[])>
            {
                ["red-orb"] = ("Red Orb", new[] { Collectibles }),
                ["secret-orb"] = ("Secret Orb", new[] { Collectibles }),
                ["recipe-chest"] = ("Recipe Chest", new[] { Collectibles }),
                ["world-chest"] = ("World Chest", new[] { Collectibles }),
                ["vault-chest"] = ("Vault Chest", new[] { Collectibles }),

                ["ancientthyme"] = ("Ancient Thyme", new[] { Resources, Plants }),
                ["birdock"] = ("Birdock", new[] { Resources, Plants }),
                ["everweiss"] = ("Everweiss", new[] { Resources, Plants }),
                ["lavendula"] = ("Lavendula", new[] { Resources, Plants }),
                ["madrigold"] = ("Madrigold", new[] { Resources, Plants }),
                ["rare-plant"] = ("Rare Plant", new[] { Resources, Plants }),
                ["tulipear"] = ("Tulipear", new[] { Resources, Plants }),
                ["zealotus"] = ("Zealotus", new[] { Resources, Plants }),
                ["ore-copper"] = ("Copper Ore", new[] { Resources, Ores }),
                ["ore-frostite"] = ("Frostite Ore", new[] { Resources, Ores }),
                ["ore-iron"] = ("Iron Ore", new[] { Resources, Ores }),
                ["ore-tin"] = ("Tin Ore", new[] { Resources, Ores }),
                ["ore-tungstene"] = ("Tungsten Ore", new[] { Resources, Ores }),

                ["obelisk"] = ("Obelisk", new[] { Points }),
                ["respawn-point"] = ("Respawn Point", new[] { Points }),
                ["dungeon-entrance"] = ("Dungeon Entrance", new[] { Points }),
                ["dungeon-boss"] = ("Dungeon Boss", new[] { Points }),
                ["rift"] = ("Nightling Rift", new[] { Points }),
                [SummoningStone] = ("Summoning Stone", new[] { Points }),
                ["ascension"] = ("Ascension", new[] { Points, Challenges }),
                ["elite-encounter"] = ("Elite Encounter", new[] { Points, Challenges }),
                ["enemy-camp"] = ("Enemy Camp", new[] { Points, Challenges }),
                ["fight-arena"] = ("Fight Arena", new[] { Points, Challenges }),
                ["plant-encounter"] = ("Plant Encounter", new[] { Points, Challenges }),
                ["puzzle-piston"] = ("Piston Puzzle", new[] { Points, Challenges }),
                ["timed-run"] = ("Timed Run", new[] { Points, Challenges }),
                ["npc-demon-huntress"] = ("Demon Huntress", new[] { Points, Services }),
                ["npc-glory-merchant"] = ("Glory Merchant", new[] { Points, Services }),
                ["npc-guild-merchant"] = ("Guild Merchant", new[] { Points, Services }),
                ["npc-mounttamer"] = ("Mount Tamer", new[] { Points, Services }),
                ["npc-quartermaster"] = ("Quartermaster", new[] { Points, Services }),
                ["npc-trainer"] = ("Profession Trainer", new[] { Points, Services }),
                ["station-blacksmith"] = ("Blacksmith", new[] { Points, Services }),
                ["station-infusion"] = ("Infusion Table", new[] { Points, Services }),
                ["station-scrap"] = ("Scrap Station", new[] { Points, Services }),
                ["station-soulwell"] = ("Soulwell", new[] { Points, Services }),
                ["station-upgrade"] = ("Upgrade Station", new[] { Points, Services }),
                ["traversal-bee-platform"] = ("Bee Platform", new[] { Points, Traversal }),
                ["traversal-bumper"] = ("Bumper", new[] { Points, Traversal }),
                ["traversal-geyser"] = ("Geyser", new[] { Points, Traversal }),
                ["traversal-grapple"] = ("Grapple", new[] { Points, Traversal }),
                ["traversal-spark-rail"] = ("Spark Rail", new[] { Points, Traversal }),
            };

        /// <summary>Subcategoria de criatura -> nome da sub-categoria. A entidade é a própria criatura, pelo nome.</summary>
        public static readonly Dictionary<string, string> CreatureGroups = new Dictionary<string, string>
        {
            ["elite"] = "Elites",
            ["critter"] = "Bichinhos",
            ["creature-sparkle"] = "Sparkling",
            ["family-bagon"] = "Bagons",
            ["family-bear"] = "Ursos",
            ["family-bee"] = "Abelhas",
            ["family-blackbird"] = "Blackbirds",
            ["family-boar"] = "Javalis",
            ["family-crab"] = "Caranguejos",
            ["family-crimson"] = "Crimson",
            ["family-demon"] = "Demônios",
            ["family-elemental"] = "Elementais",
            ["family-feline"] = "Felinos",
            ["family-golem"] = "Golems",
            ["family-kobold"] = "Kobolds",
            ["family-manfish"] = "Homens-peixe",
            ["family-skunk"] = "Gambás",
            ["family-slime"] = "Slimes",
            ["family-spirit"] = "Espíritos",
            ["family-sprout"] = "Brotos",
            ["family-wolf"] = "Lobos",
            ["family-worm"] = "Vermes",
        };
    }
}
