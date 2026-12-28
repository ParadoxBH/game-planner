using System.Collections.Generic;

namespace GamePlanner.Farever.Items
{
    /// <summary>Tipo de item do jogo -> categorias no site. Tipo fora daqui usa o do tipo de que herda.</summary>
    public static class ItemCategories
    {
        public static readonly (string Id, string Name) Miscellaneous = ("item-misc", "Diversos");

        /// <summary>Categorias principais, as que abrem a listagem.</summary>
        public static readonly Dictionary<string, (string Id, string Name)> Primary = new Dictionary<string, (string Id, string Name)>
        {
            { "CraftingComponent", ("item-materials", "Materiais") },
            { "UpgradeComponent", ("item-upgrades", "Aprimoramentos") },
            { "Augment", ("item-upgrades", "Aprimoramentos") },
            { "Mastery", ("item-upgrades", "Aprimoramentos") },
            { "InfusionPattern", ("item-upgrades", "Aprimoramentos") },
            { "Soulstone", ("item-upgrades", "Aprimoramentos") },
            { "Food", ("item-food", "Comidas") },
            { "Recipe", ("item-recipes", "Receitas") },
            { "Mount", ("item-mounts", "Montarias") },
            { "GearGlider", ("item-gliders", "Planadores") },
            { "Consumable", ("item-consumables", "Consumíveis") },
            { "Weapon", ("item-weapons", "Armas") },
            { "GearTool", ("item-tools", "Ferramentas") },
            { "CaptureNet", ("item-tools", "Ferramentas") },
            { "Gear", ("item-gear", "Equipamentos") },
        };

        /// <summary>Subcategorias, só onde a principal é grande demais.</summary>
        public static readonly Dictionary<string, (string Id, string Name)> Secondary = new Dictionary<string, (string Id, string Name)>
        {
            { "Head", ("item-type-head", "Cabeça") },
            { "Shoulders", ("item-type-shoulders", "Ombros") },
            { "Chest", ("item-type-chest", "Peito") },
            { "Hands", ("item-type-hands", "Mãos") },
            { "Waist", ("item-type-waist", "Cintura") },
            { "Legs", ("item-type-legs", "Pernas") },
            { "Feet", ("item-type-feet", "Pés") },
            { "Back", ("item-type-back", "Costas") },
            { "GearNeck", ("item-type-neck", "Colares") },
            { "GearFinger", ("item-type-ring", "Anéis") },
            { "GearTrinket", ("item-type-trinket", "Berloques") },
            { "Sword", ("item-type-sword", "Espadas") },
            { "Mace", ("item-type-mace", "Maças") },
            { "Axe", ("item-type-axe", "Machados") },
            { "DualSwords", ("item-type-dual-swords", "Espadas duplas") },
            { "DualMaces", ("item-type-dual-maces", "Maças duplas") },
            { "DualAxes", ("item-type-dual-axes", "Machados duplos") },
            { "Daggers", ("item-type-daggers", "Adagas") },
            { "Katana", ("item-type-katana", "Katanas") },
            { "Fists", ("item-type-fists", "Punhos") },
            { "GreatSword", ("item-type-great-sword", "Espadas de duas mãos") },
            { "GreatAxe", ("item-type-great-axe", "Machados de duas mãos") },
            { "GreatMace", ("item-type-great-mace", "Maças de duas mãos") },
            { "Spear", ("item-type-spear", "Lanças") },
            { "Crescent", ("item-type-crescent", "Crescentes") },
            { "Staff", ("item-type-staff", "Cajados") },
            { "Bow", ("item-type-bow", "Arcos") },
            { "Book", ("item-type-book", "Grimórios") },
            { "Halos", ("item-type-halos", "Halos") },
            { "Scepter", ("item-type-scepter", "Cetros") },
            { "Thrown", ("item-type-thrown", "Arremesso") },
            { "Shield", ("item-type-shield", "Escudos") },
        };
    }
}
