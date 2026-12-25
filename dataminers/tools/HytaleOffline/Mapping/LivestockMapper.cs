using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Hytale.Source;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>
    /// Criação de bichos. Roda depois de NpcMapper.Prepare: o papel Tamed_X foi fundido no X, então o que só o
    /// domesticado faz (tosquia, ordenha) precisa ser lido aqui e anotado no bicho base.
    ///
    ///   Captura    item com a interação UseCaptureCrate: AcceptedNpcGroups (Server/NPC/Groups) diz os papéis.
    ///   Produção   ProduceItem a cada ProduceTimeout (ovo, esterco): receita com o bicho de estação.
    ///   Colheita   IsHarvestable + HarvestDropList a cada HarvestTimeout, com a ferramenta de
    ///              HarvestInteractionRequiredItems ou, sem a lista, a que tem a interação do mesmo contexto
    ///              (Shear, Milk). Tesoura não é gasta; balde vira o balde cheio (HarvestAddItem*).
    ///   Galinheiro Server/Farming/Coops: o que cada morador produz lá dentro.
    /// </summary>
    public sealed class LivestockMapper
    {
        private const string Group = "NPC";
        private const string Tamed = "Tamed_";

        private readonly HytaleContext _context;

        public LivestockMapper(HytaleContext context) { _context = context; }

        public int Capturable { get; private set; }

        public void DefineCatalog()
        {
            _context.Dataset.Define(new AttributeDefinitionDoc("capturable", "Capturável com a Caixa de Captura", Group, 10));
            _context.Dataset.Define(new AttributeDefinitionDoc("favorite_food", "Comida favorita", Group, 11));
        }

        public void AddAll()
        {
            AddCapture();
            AddFood();
            AddProduce();
            AddHarvest();
            AddCoops();
        }

        // ---------------------------------------------------------------- captura

        private void AddCapture()
        {
            var captured = new SortedSet<string>(StringComparer.Ordinal);
            foreach (string itemId in _context.Assets.Items.Ids)
                foreach (JsonObject use in Json.ObjectsWithKey(Json.Obj(_context.Assets.Items.Get(itemId), "Interactions"), "AcceptedNpcGroups"))
                {
                    if (Json.Str(use, "Type") != "UseCaptureCrate") continue;
                    foreach (string group in Json.Strings(use, "AcceptedNpcGroups"))
                        foreach (string role in Members(group)) captured.Add(_context.CanonicalNpc(role));
                }
            foreach (string npc in captured) _context.NpcAttribute(npc, "capturable", true);
            Capturable = captured.Count;
        }

        /// <summary>Papéis de um grupo: IncludeRoles aceita "*" como curinga ("*Chicken" pega Tamed_Chicken).</summary>
        private IEnumerable<string> Members(string group)
        {
            JsonObject asset = _context.Assets.NpcGroups.Get(group);
            if (asset == null)
            {
                _context.Dataset.Warn("Grupo de NPC citado sem arquivo: " + group);
                return Enumerable.Empty<string>();
            }
            List<Regex> include = Patterns(asset, "IncludeRoles"), exclude = Patterns(asset, "ExcludeRoles");
            return Roles().Where(r => include.Any(p => p.IsMatch(r)) && !exclude.Any(p => p.IsMatch(r)));
        }

        private static List<Regex> Patterns(JsonObject asset, string key) =>
            Json.Strings(asset, key).Select(p => new Regex("^" + Regex.Escape(p).Replace("\\*", ".*") + "$")).ToList();

        /// <summary>Papéis de verdade (sem modelos nem testes), os domesticados primeiro.</summary>
        private IEnumerable<string> Roles() => _context.Assets.NpcRoles.Ids
            .Where(id => !_context.Assets.NpcRoles.SubFolder(id).StartsWith("_", StringComparison.Ordinal))
            .Where(id => _context.Roles.Get(id)?.Type is "Generic" or "Variant")
            .OrderBy(id => IsTamed(id) ? 0 : 1).ThenBy(id => id, StringComparer.Ordinal);

        private static bool IsTamed(string role) => role.StartsWith(Tamed, StringComparison.Ordinal);

        private string NpcName(string role) =>
            _context.Lang.Get(_context.Roles.Get(role)?.Str("NameTranslationKey")) ?? Names.Humanize(role);

        private string ItemName(string item) => _context.Assets.ItemName(item) ?? Names.Humanize(item);

        // ---------------------------------------------------------------- comida, produção e colheita

        private void AddFood()
        {
            foreach (string id in Roles())
            {
                if (_context.Roles.Get(id).Get("AttractiveItemSet") is not JsonArray set) continue;
                List<string> names = set.Select(Text).Where(_context.Assets.Items.Contains).Select(ItemName).Distinct().ToList();
                if (names.Count > 0) _context.NpcAttribute(_context.CanonicalNpc(id), "favorite_food", string.Join(", ", names));
            }
        }

        private static string Text(JsonNode node) => node is JsonValue v && v.TryGetValue(out string s) ? s : null;

        private void AddProduce()
        {
            string Key(string id) => _context.CanonicalNpc(id) + ">" + Product(id);
            var wild = new HashSet<string>(Roles().Where(id => !IsTamed(id) && Product(id) != null).Select(Key), StringComparer.Ordinal);
            var tamed = new HashSet<string>(Roles().Where(id => IsTamed(id) && Product(id) != null).Select(Key), StringComparer.Ordinal);
            foreach (string id in Roles())
            {
                string product = Product(id), npc = _context.CanonicalNpc(id);
                if (product == null) continue;
                var range = GameTime.Range(_context.Roles.Get(id).Get("ProduceTimeout"));
                string who = !wild.Contains(Key(id)) ? " Só o domesticado." : tamed.Contains(Key(id)) ? " Vale para o selvagem e o domesticado." : "";
                var doc = new RecipeDoc
                {
                    ExtId = ExtId.Sanitize("produce." + npc + "." + product),
                    Name = "Produção: " + ItemName(product),
                    Description = "O bicho larga sozinho, sem ferramenta" +
                                  (range is { } r ? ", a cada " + _context.Time.Describe(r.Min, r.Max) : "") + "." + who,
                    CraftTimeSeconds = range is { } t ? _context.Time.Craft((t.Min + t.Max) / 2) : null,
                };
                doc.Stations.Add(_context.Npc(npc).ExtId);
                doc.Outputs.Add(new RecipeOutput(_context.Item(product), 1));
                _context.AddOnce(doc);
            }
        }

        private string Product(string role) =>
            _context.Roles.Get(role).Str("ProduceItem") is string item && _context.Assets.Items.Contains(item) ? item : null;

        private void AddHarvest()
        {
            Dictionary<string, List<string>> byContext = ToolsByContext();
            foreach (string id in Roles())
            {
                NpcRoles.Resolved role = _context.Roles.Get(id);
                if (!role.Bool("IsHarvestable")) continue;
                string npc = _context.CanonicalNpc(id), context = role.Str("HarvestInteractionContext") ?? "";
                List<string> tools = (role.Get("HarvestInteractionRequiredItems") as JsonArray ?? new JsonArray())
                    .Select(Text).Where(_context.Assets.Items.Contains).ToList();
                if (tools.Count == 0 && byContext.TryGetValue(context, out List<string> known)) tools = known;

                List<RecipeOutput> drops = _context.ToOutputs(_context.Drops.Of(role.Get("HarvestDropList")));
                var range = GameTime.Range(role.Get("HarvestTimeout"));
                string verb = context switch { "Shear" => "Tosquiar", "Milk" => "Ordenhar", _ => "Colher" };
                foreach (string tool in tools.DefaultIfEmpty(null))
                {
                    var doc = new RecipeDoc
                    {
                        ExtId = ExtId.Sanitize("harvest." + npc + (tool == null ? "" : "." + tool)),
                        Name = verb + ": " + NpcName(npc),
                        Description = ((IsTamed(id) ? "O bicho precisa estar domesticado. " : "") +
                                       (range is { } r ? "Dá para repetir a cada " + _context.Time.Describe(r.Min, r.Max) + "." : "")).Trim(),
                        CraftTimeSeconds = range is { } t ? _context.Time.Craft((t.Min + t.Max) / 2) : null,
                    };
                    doc.Stations.Add(_context.Npc(npc).ExtId);
                    string filled = tool switch
                    {
                        "Container_Bucket" => role.Str("HarvestAddItemBucket"),
                        "Deco_Bucket" => role.Str("HarvestAddItemDecoBucket"),
                        _ => null,
                    };
                    if (!_context.Assets.Items.Contains(filled)) filled = null;
                    if (tool != null) doc.Inputs.Add(new Requirement(_context.Item(tool), 1, notConsumed: filled == null));
                    if (filled != null) doc.Outputs.Add(new RecipeOutput(_context.Item(filled), 1));
                    doc.Outputs.AddRange(drops);
                    if (doc.Outputs.Count > 0) _context.AddOnce(doc);
                }
            }
        }

        /// <summary>Contexto de ContextualUseNPC ("Shear") -> itens cuja interação o usa.</summary>
        private Dictionary<string, List<string>> ToolsByContext()
        {
            var tools = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (string itemId in _context.Assets.Items.Ids.Where(i => !i.StartsWith('*')))
                foreach (JsonObject use in Json.ObjectsWith(Json.Obj(_context.Assets.Items.Get(itemId), "Interactions"), "Context"))
                {
                    if (Json.Str(use, "Type") != "ContextualUseNPC") continue;
                    string context = Json.Str(use, "Context");
                    if (!tools.TryGetValue(context, out List<string> list)) tools[context] = list = new List<string>();
                    if (!list.Contains(itemId)) list.Add(itemId);
                }
            return tools;
        }

        // ---------------------------------------------------------------- galinheiro

        private void AddCoops()
        {
            foreach (string itemId in _context.Assets.Items.Ids.Where(i => !i.StartsWith('*')).OrderBy(i => i, StringComparer.Ordinal))
                foreach (JsonObject link in Json.ObjectsWith(Json.Obj(_context.Assets.Items.Get(itemId), "BlockType"), "FarmingCoopId"))
                {
                    JsonObject coop = _context.Assets.Coops.Get(Json.Str(link, "FarmingCoopId"));
                    if (Json.Obj(coop, "ProduceDrops") is not JsonObject produce) continue;
                    foreach (var entry in produce)
                    {
                        string npc = _context.CanonicalNpc(entry.Key);
                        var doc = new RecipeDoc
                        {
                            ExtId = ExtId.Sanitize("coop." + itemId + "." + npc),
                            Name = ItemName(itemId) + ": " + NpcName(npc),
                            Description = $"Cada morador produz dentro do abrigo (cabem {Json.Num(coop, "MaxResidents") ?? 0:0}).",
                        };
                        doc.ToolStations.Add(_context.Item(itemId).ExtId);
                        doc.Inputs.Add(new Requirement(_context.Npc(npc), 1, notConsumed: true));
                        doc.Outputs.AddRange(_context.ToOutputs(_context.Drops.Of(entry.Value)));
                        if (doc.Outputs.Count > 0) _context.AddOnce(doc);
                    }
                }
        }
    }
}
