using System.Collections.Generic;
using System.Linq;
using GamePlanner.Core.Model;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Conjuntos (coleções do site) para o jogador achar as coisas por assunto, montados com o que os outros
    /// mineradores já puseram no dataset:
    /// - Monstros: um grupo por área do jogo, na ordem de progressão (nível da área), do mais fraco ao mais forte.
    /// - Armas, Armaduras, Acessórios, Mochilas e bolsas, Ferramentas: um grupo por sub-categoria do jogo
    ///   (Corpo a corpo, Elmo, Anel...), itens por nível e depois por nome.
    /// - Domáveis: animais de criação, montarias e pets.
    /// Roda por último: depende de itens e entidades já minerados.
    /// </summary>
    internal static class CollectionMiner
    {
        private static readonly (string Id, string Name, string[] Categories)[] ItemCollections =
        {
            ("armas", "Armas", new[] { "weapon_melee", "weapon_ranged", "weapon_magic", "weapon_summoning", "weapon_explosives" }),
            ("armaduras", "Armaduras", new[] { "equipment_helm", "equipment_breast_armor", "equipment_pants_armor" }),
            ("acessorios", "Acessórios", new[] { "equipment_ring", "equipment_necklace", "equipment_offhand", "equipment_lantern" }),
            ("mochilas_e_bolsas", "Mochilas e bolsas", new[] { "equipment_bag", "equipment_pouch" }),
            ("ferramentas", "Ferramentas", new[] { "tool_mining", "tool_digging", "tool_gardening", "tool_fishing", "tool_painting", "tool_other" }),
        };

        /// <summary>Áreas na ordem do jogo, com o bloco de categoria que dá o nome traduzido do bioma.</summary>
        private static readonly (AreaLevel Area, string Block, string Fallback)[] Areas =
        {
            (AreaLevel.StartArea, "Environment_DirtBiome", "Área inicial"),
            (AreaLevel.Slime, "Environment_SlimeBiome", "Slimes"),
            (AreaLevel.Clay, "Environment_ClayBiome", "Bioma de argila"),
            (AreaLevel.LarvaHive, null, "Colmeia das larvas"),
            (AreaLevel.Stone, "Environment_StoneBiome", "Ruínas"),
            (AreaLevel.Nature, "Environment_NatureBiome", "Selva"),
            (AreaLevel.Mold, "Environment_MoldBiome", "Bioma do mofo"),
            (AreaLevel.Sea, "Environment_SeaBiome", "Mar"),
            (AreaLevel.City, "Environment_CityBiome", "Metrópole"),
            (AreaLevel.Desert, "Environment_DesertBiome", "Deserto"),
            (AreaLevel.Lava, "Environment_LavaBiome", "Bioma derretido"),
            (AreaLevel.Crystal, "Environment_CrystalBiome", "Bioma cintilante"),
            (AreaLevel.Passage, "Environment_PassageBiome", "Passagem"),
            (AreaLevel.Excavation, "Environment_ExcavationBiome", "Finisbrecha"),
            (AreaLevel.Obsidian, null, "Obsidiana"),
        };

        public static void Mine(MiningKit kit)
        {
            var categoryNames = kit.Dataset.Categories.ToDictionary(c => c.ExtId, c => c.Name);
            foreach (var spec in ItemCollections) AddItemCollection(kit, spec.Id, spec.Name, spec.Categories, categoryNames);
            AddMonsters(kit);
            AddTameables(kit, categoryNames);
        }

        private static void AddItemCollection(MiningKit kit, string id, string name, string[] categories, Dictionary<string, string> names)
        {
            var groups = new List<CollectionGroupDoc>();
            foreach (string category in categories)
            {
                var members = kit.Dataset.Items
                    .Where(i => i.Categories.Contains(category) && i.VariantOf == null)
                    .OrderBy(i => i.Level ?? 0).ThenBy(i => i.Name)
                    .Select(i => i.ToReference())
                    .ToList();
                if (members.Count == 0) continue;
                groups.Add(Group(id, id + "_" + category, names.TryGetValue(category, out string n) ? n : CkNames.Humanize(category), members, groups.Count));
            }
            Add(kit, new CollectionDoc(id, name, "Itens do jogo separados por tipo, do menor para o maior nível."), groups);
        }

        private static void AddMonsters(MiningKit kit)
        {
            const string id = "monstros";
            // EnemyAuthoring ("hostile") também está em montarias e animais de criação: vale a categoria do jogo.
            var hostile = kit.Dataset.Entities
                .Where(e => e.Categories.Contains("creature_enemy") || e.Categories.Contains(CkCategories.Boss))
                .ToList();

            var groups = new List<CollectionGroupDoc>();
            var placed = new HashSet<string>();
            foreach (var area in Areas)
            {
                string code = Core.Text.ExtId.SnakeCase(area.Area.ToString());
                var members = hostile
                    .Where(e => e.Attributes.TryGetValue("area_level", out object a) && (string)a == code)
                    .OrderBy(e => e.Attributes.ContainsKey("boss") ? 1 : 0)
                    .ThenBy(e => e.Attributes.TryGetValue("max_health", out object h) ? (int)h : 0)
                    .ToList();
                if (members.Count == 0) continue;
                foreach (EntityDoc e in members) placed.Add(e.ExtId);
                string name = (area.Block != null ? CkNames.Category(area.Block) : null) ?? area.Fallback;
                groups.Add(Group(id, id + "_" + code, name, members.Select(e => e.ToReference()).ToList(), groups.Count));
            }

            var rest = hostile.Where(e => !placed.Contains(e.ExtId)).OrderBy(e => e.Name).Select(e => e.ToReference()).ToList();
            if (rest.Count > 0) groups.Add(Group(id, id + "_outros", "Outros", rest, groups.Count));

            Add(kit, new CollectionDoc(id, "Monstros", "Inimigos e chefes agrupados pela área do mundo, na ordem de progressão."), groups);
        }

        private static void AddTameables(MiningKit kit, Dictionary<string, string> names)
        {
            const string id = "domaveis";
            var groups = new List<CollectionGroupDoc>();

            void FromEntities(string category, string fallback)
            {
                var members = kit.Dataset.Entities.Where(e => e.Categories.Contains(category)).OrderBy(e => e.Name).Select(e => e.ToReference()).ToList();
                if (members.Count > 0)
                    groups.Add(Group(id, id + "_" + category, names.TryGetValue(category, out string n) ? n : fallback, members, groups.Count));
            }

            FromEntities("creature_cattle", "Animais de criação");
            FromEntities("creature_mount", "Montarias");

            var pets = kit.Dataset.Items.Where(i => i.Categories.Contains("creature_pet")).OrderBy(i => i.Name).Select(i => i.ToReference()).ToList();
            if (pets.Count > 0) groups.Add(Group(id, id + "_creature_pet", names.TryGetValue("creature_pet", out string p) ? p : "Pets", pets, groups.Count));

            Add(kit, new CollectionDoc(id, "Domáveis", "Animais de criação, montarias e pets."), groups);
        }

        private static CollectionGroupDoc Group(string collection, string id, string name, List<Reference> members, int ordinal)
        {
            var group = new CollectionGroupDoc { ExtId = id, Name = name, Members = members, Ordinal = ordinal };
            group.Collections.Add(collection);
            return group;
        }

        private static void Add(MiningKit kit, CollectionDoc collection, List<CollectionGroupDoc> groups)
        {
            if (groups.Count == 0) return;
            kit.Dataset.Add(collection);
            foreach (CollectionGroupDoc group in groups) kit.Dataset.Add(group);
        }
    }
}
