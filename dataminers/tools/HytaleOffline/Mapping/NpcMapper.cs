using System;
using System.Collections.Generic;
using System.Linq;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Hytale.Source;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>
    /// NPCs: papéis de Server/NPC/Roles (Generic e Variant; os Abstract e Component são modelos) com nome
    /// traduzido, vida, atitude com o jogador, drops (DropList, tabela de Server/Drops) e o ícone gerado do modelo
    /// (Common/Icons/ModelsGenerated/&lt;Appearance&gt;.png). A categoria é a pasta: Creature, Undead, Intelligent...
    /// Ficam de fora os papéis de teste (_Core) e os sem nome, a não ser que algum local ou spawn os cite.
    /// </summary>
    public sealed class NpcMapper
    {
        private const string Group = "NPC";

        private static readonly Dictionary<string, string> FolderNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "Creature", "Criaturas" }, { "Intelligent", "Povos" }, { "Undead", "Mortos-vivos" }, { "Aquatic", "Aquáticos" },
            { "Avian", "Aves" }, { "Boss", "Chefes" }, { "Elemental", "Elementais" }, { "Void", "Vazio" },
        };

        private readonly HytaleContext _context;

        public NpcMapper(HytaleContext context) { _context = context; }

        public int Unnamed { get; private set; }

        /// <summary>Papéis fundidos no base (mesmo nome, visual, vida e drops), para o relatório.</summary>
        public int Merged => _context.NpcAliases.Count;

        /// <summary>Papel com o mesmo nome do base mas visual, vida ou drops diferentes: entra como variante dele.</summary>
        private readonly Dictionary<string, (string Base, string Label)> _variants = new Dictionary<string, (string, string)>(StringComparer.Ordinal);

        /// <summary>Prefixos e sufixos de id que dizem onde ou como o papel age, com o rótulo da variante.</summary>
        private static readonly (string Part, string Label)[] Contexts =
        {
            ("Tamed", "Domesticado"), ("Dungeon", "Masmorra"), ("Temple", "Templo"), ("Coffer", "Cofre"), ("Edible", "Comestível"),
            ("Patrol", "Patrulha"), ("Wander", "Andarilho"), ("Static", "Parado"), ("Sleep", "Dormindo"), ("Surge", "Surto"),
            ("Turret", "Torre"), ("Phase", "Fase"), ("Enrage", "Enfurecido"), ("Spectator", "Espectador"), ("Anomaly", "Anomalia"), ("Fast", "Rápido"), ("HM", "Difícil"), ("Arena", "Arena"), ("Lab", "Laboratório"),
            ("Transition", "Transição"), ("Saw", "Serra"), ("Scared", "Assustado"),
        };

        /// <summary>Trechos de id que distinguem um bicho do outro (não são contexto), só para o rótulo em português.</summary>
        private static readonly Dictionary<string, string> Colors = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "Green", "Verde" }, { "Orange", "Laranja" }, { "Blue", "Azul" }, { "Pink", "Rosa" },
        };

        /// <summary>Nome do modelo de papel ("Modelo"): quem o herda não foi batizado pelo jogo.</summary>
        private const string TemplateNameKey = "server.npcRoles.Template.name";

        public void DefineCatalog()
        {
            int order = 0;
            _context.Dataset.Define(new AttributeDefinitionDoc("max_health", "Vida", Group, order++));
            _context.Dataset.Define(new AttributeDefinitionDoc("player_attitude", "Atitude com o jogador", Group, order++));
            _context.Dataset.Define(new AttributeDefinitionDoc("tameable", "Domesticável", Group, order++));
        }

        /// <summary>
        /// Antes de mapear o mundo: o jogo tem um papel por comportamento do mesmo bicho (Tamed_Turkey_Chick,
        /// Skeleton_X_Patrol, Skeleton_X_Wander), todos com o mesmo nome. Os que têm o mesmo visual, a mesma vida e os mesmos drops
        /// do base viram apelido dele (locais e spawns citam o base); os outros (Goblin de masmorra com menos vida, sem
        /// drop) ficam como variante do base, com o contexto no nome.
        /// </summary>
        public void Prepare()
        {
            var named = new List<(string Id, string Name, string Signature)>();
            foreach (string id in _context.Assets.NpcRoles.Ids)
            {
                NpcRoles.Resolved role = _context.Roles.Get(id);
                if (role == null || !(role.Type == "Generic" || role.Type == "Variant")) continue;
                if (_context.Assets.NpcRoles.SubFolder(id).StartsWith("_", StringComparison.Ordinal)) continue;
                string name = NameOf(id, role);
                if (name == null) continue;
                string drops = role.Get("DropList") is { } dropList
                    ? string.Join(";", _context.Drops.Of(dropList).Select(r => $"{r.ItemId}:{r.Chance:0.####}:{r.Min}:{r.Max}"))
                    : "";
                named.Add((id, name, $"{Look(role.Str("Appearance"))}|{role.Num("MaxHealth")}|{drops}"));
            }

            foreach (var group in named.GroupBy(n => n.Name, StringComparer.Ordinal).Where(g => g.Count() > 1))
            {
                // Por visual, vida e drops iguais: o de id mais simples representa o grupo, os outros viram apelido dele.
                // O representante do grupo do papel mais simples é o base; os dos outros grupos, variantes dele.
                var representatives = new List<string>();
                foreach (var same in group.GroupBy(n => n.Signature, StringComparer.Ordinal))
                {
                    string representative = Simplest(same.Select(n => n.Id));
                    representatives.Add(representative);
                    foreach (var member in same.Where(n => n.Id != representative)) _context.NpcAliases[member.Id] = representative;
                }
                string baseId = Simplest(representatives);
                foreach (string variant in representatives.Where(r => r != baseId)) _variants[variant] = (baseId, Label(variant, baseId));
            }
        }

        private string NameOf(string id, NpcRoles.Resolved role)
        {
            string key = role.Str("NameTranslationKey");
            return key == TemplateNameKey ? Names.Humanize(id) : _context.Lang.Get(key);
        }

        /// <summary>
        /// O modelo sem fase nem lugar: "Goblin_Gobliterator_Phase2" e "..._SawTransition" são o mesmo bicho, e "Goblin_Duke_Large" é uma fase do Duque;
        /// "Frog_Green" e "Frog_Blue", não.
        /// </summary>
        private static string Look(string appearance) => string.Join("_",
            System.Text.RegularExpressions.Regex.Replace(appearance ?? "", "(?<=[a-z])(?=[A-Z0-9])", "_")
                .Split('_', StringSplitOptions.RemoveEmptyEntries)
                .Where(part => !part.All(char.IsDigit) && part != "Large" && !Contexts.Any(c => c.Part.Equals(part, StringComparison.OrdinalIgnoreCase))));

        private static string Simplest(IEnumerable<string> ids) =>
            ids.OrderBy(id => ContextParts(id).Count).ThenBy(id => id.Length).ThenBy(id => id, StringComparer.Ordinal).First();

        private static List<string> ContextParts(string id) =>
            id.Split('_').Where(part => Contexts.Any(c => c.Part.Equals(part, StringComparison.OrdinalIgnoreCase))).ToList();

        /// <summary>"Dungeon_Goblin_Burner_Patrol" contra "Goblin_Burner" -> "Masmorra, Patrulha".</summary>
        private static string Label(string id, string baseId)
        {
            var baseParts = new HashSet<string>(baseId.Split('_'), StringComparer.OrdinalIgnoreCase);
            var labels = new List<string>();
            foreach (string part in System.Text.RegularExpressions.Regex.Replace(id, @"([A-Za-z])(\d)", "$1_$2").Split('_'))
            {
                if (baseParts.Contains(part)) continue;
                if (part.All(char.IsDigit) && labels.Count > 0) labels[^1] += " " + part; // "Fase 2"
                else labels.Add(Contexts.FirstOrDefault(c => c.Part.Equals(part, StringComparison.OrdinalIgnoreCase)).Label
                                ?? (Colors.TryGetValue(part, out string color) ? color : Names.Humanize(part)));
            }
            return labels.Count > 0 ? string.Join(", ", labels) : Names.Humanize(id);
        }

        public void AddNpcs()
        {
            var categories = new SortedSet<string>(StringComparer.Ordinal);
            foreach (string id in _context.Assets.NpcRoles.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                if (_context.NpcAliases.ContainsKey(id)) continue;
                string folder = _context.Assets.NpcRoles.SubFolder(id);
                NpcRoles.Resolved role = _context.Roles.Get(id);
                if (role == null) continue;
                bool referenced = _context.ReferencedNpcs.Contains(id);
                bool concrete = role.Type == "Generic" || role.Type == "Variant";
                if (!referenced && (!concrete || folder.StartsWith("_", StringComparison.Ordinal))) continue;

                string name = NameOf(id, role);
                if (name == null && !referenced)
                {
                    Unnamed++;
                    continue;
                }

                var doc = new EntityDoc
                {
                    ExtId = ExtId.Sanitize(id),
                    Name = name ?? Names.Humanize(id),
                    Summary = id,
                };
                if (_variants.TryGetValue(id, out var variant))
                {
                    doc.VariantOf = ExtId.Sanitize(variant.Base);
                    doc.Name += " (" + variant.Label + ")";
                }
                string top = folder.Split('/')[0];
                if (top.Length > 0 && !top.StartsWith("_"))
                {
                    doc.Categories.Add(CategoryId(top));
                    categories.Add(top);
                }
                if (role.Num("MaxHealth") is double health && health > 0) doc.Attributes["max_health"] = health;
                if (role.Str("DefaultPlayerAttitude") is string attitude) doc.Attributes["player_attitude"] = attitude;
                if (role.Bool("IsTameable")) doc.Attributes["tameable"] = true;
                if (_context.NpcAttributes.TryGetValue(id, out Dictionary<string, object> extra))
                    foreach (var pair in extra) doc.Attributes[pair.Key] = pair.Value;

                if (role.Get("DropList") is { } dropList) doc.Drops.AddRange(_context.ToDrops(_context.Drops.Of(dropList)));
                if (role.Str("Appearance") is string appearance) _context.Icon(doc, "Icons/ModelsGenerated/" + appearance + ".png");
                _context.Dataset.Add(doc);
            }

            foreach (string top in categories)
                _context.Dataset.Add(new CategoryDoc(CategoryId(top), FolderNames.TryGetValue(top, out string pt) ? pt : Names.Humanize(top),
                    CategoryDoc.ForEntity, primary: true));

            foreach (string missing in _context.ReferencedNpcs.Where(n => !_context.Assets.NpcRoles.Contains(n)).OrderBy(n => n))
                _context.Dataset.Warn("NPC citado sem papel em NPC/Roles: " + missing);
        }

        public static string CategoryId(string folder) => "npc." + folder;
    }
}
