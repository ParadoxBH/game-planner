using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json.Nodes;
using GamePlanner.Core.Model;
using GamePlanner.Core.Text;
using GamePlanner.Hytale.Source;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>
    /// Receitas e bancadas.
    ///
    /// Bancada: item com BlockType.Bench (Bench_WorkBench); a receita cita o Bench.Id ("Workbench"). Vira entidade
    /// com o id da bancada, e cada nível de TierLevels vira uma receita cujo produto é a bancada naquele nível,
    /// como o ARC Raiders faz com a oficina.
    ///
    /// Receita: o campo "Recipe" do próprio item (o produto é o item, OutputQuantity, ou a lista Output) e os
    /// arquivos de Server/Item/Recipes (desmontagem, processamento: Input, PrimaryOutput e Output).
    /// "BenchRequirement" diz a bancada e o nível (RequiredTierLevel); "KnowledgeRequired" é receita que precisa
    /// ser aprendida (item Recipe_*).
    ///
    /// Coleta: o bloco que, quebrado ou colhido, larga outra coisa (minério, fruta) vira receita da bancada
    /// "Coleta no mundo", com o bloco de ingrediente. Assim a página do minério mostra de onde ele sai.
    /// </summary>
    public sealed class RecipeMapper
    {
        public const string Gathering = "gathering";
        private const string Group = "Bancada";

        private readonly HytaleContext _context;

        /// <summary>Bench.Id -> item da bancada.</summary>
        private readonly Dictionary<string, string> _benchItems = new Dictionary<string, string>(StringComparer.Ordinal);
        private readonly Dictionary<string, EntityDoc> _benches = new Dictionary<string, EntityDoc>(StringComparer.Ordinal);

        public RecipeMapper(HytaleContext context) { _context = context; }

        public void DefineCatalog()
        {
            _context.Dataset.Add(new CategoryDoc("benches", "Bancadas", CategoryDoc.ForEntity, primary: true));
            _context.Dataset.Define(new AttributeDefinitionDoc("max_level", "Nível máximo", Group, 0));
            _context.Dataset.Define(new AttributeDefinitionDoc("bench_type", "Tipo", Group, 1));
        }

        public void AddBenches()
        {
            foreach (string itemId in _context.Assets.Items.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                JsonObject bench = Json.Obj(Json.Obj(_context.Assets.Items.Get(itemId), "BlockType"), "Bench");
                string id = Json.Str(bench, "Id");
                if (id == null || _benches.ContainsKey(id)) continue;
                _benchItems[id] = itemId;
                EntityDoc doc = AddBench(id, _context.Assets.ItemName(itemId) ?? Names.Humanize(itemId), itemId);
                doc.Attributes["bench_type"] = Json.Str(bench, "Type");

                List<JsonObject> tiers = Json.Arr(bench, "TierLevels").OfType<JsonObject>().ToList();
                if (tiers.Count > 0) doc.Attributes["max_level"] = tiers.Count;
                // O nível 1 é a própria bancada (receita do item); o custo de TierLevels[i] leva ao nível i + 2.
                for (int i = 0; i < tiers.Count; i++)
                {
                    JsonObject upgrade = Json.Obj(tiers[i], "UpgradeRequirement");
                    List<Requirement> inputs = Inputs(Json.Arr(upgrade, "Material"));
                    if (inputs.Count == 0) continue;
                    var recipe = new RecipeDoc
                    {
                        ExtId = ExtId.Sanitize("upgrade." + id + "." + (i + 2)),
                        Name = doc.Name + " nível " + (i + 2),
                        CraftTimeSeconds = Seconds(Json.Num(upgrade, "TimeSeconds")),
                    };
                    recipe.Inputs.AddRange(inputs);
                    recipe.Outputs.Add(new RecipeOutput(Reference.Entity(id), 1, i + 2));
                    _context.Dataset.Add(recipe);
                }
            }

            AddBench(Gathering, "Coleta no mundo", null).Summary =
                "Quebrar ou colher um bloco no mundo. O ingrediente é o bloco; o produto, o que ele larga.";
        }

        private EntityDoc AddBench(string id, string name, string itemId)
        {
            var doc = new EntityDoc { ExtId = ExtId.Sanitize(id), Name = name, Summary = itemId };
            doc.Categories.Add("benches");
            if (itemId != null) _context.Icon(doc, Json.Str(_context.Assets.Items.Get(itemId), "Icon"));
            _benches[id] = doc;
            _context.Dataset.Add(doc);
            return doc;
        }

        public void AddRecipes()
        {
            foreach (string itemId in _context.Assets.Items.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                JsonObject item = _context.Assets.Items.Get(itemId);
                if (Json.Obj(item, "Recipe") is not JsonObject recipe) continue;
                var outputs = new List<RecipeOutput>();
                foreach (JsonObject output in Json.Arr(recipe, "Output").OfType<JsonObject>())
                    if (Output(output) is RecipeOutput row) outputs.Add(row);
                if (outputs.Count == 0)
                    outputs.Add(new RecipeOutput(_context.Item(itemId), Json.Num(recipe, "OutputQuantity") ?? 1));
                Add("craft." + itemId, recipe, outputs);
            }

            foreach (string id in _context.Assets.Recipes.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                JsonObject recipe = _context.Assets.Recipes.Get(id);
                var outputs = new List<RecipeOutput>();
                foreach (JsonObject output in Json.Arr(recipe, "Output").OfType<JsonObject>())
                    if (Output(output) is RecipeOutput row) outputs.Add(row);
                if (outputs.Count == 0 && Output(Json.Obj(recipe, "PrimaryOutput")) is RecipeOutput primary) outputs.Add(primary);
                Add("recipe." + id, recipe, outputs);
            }
        }

        private void Add(string id, JsonObject recipe, List<RecipeOutput> outputs)
        {
            List<Requirement> inputs = Inputs(Json.Arr(recipe, "Input"));
            if (inputs.Count == 0 && outputs.Count == 0) return;
            var doc = new RecipeDoc
            {
                ExtId = ExtId.Sanitize(id),
                CraftTimeSeconds = Seconds(Json.Num(recipe, "TimeSeconds")),
            };
            doc.Inputs.AddRange(inputs);
            doc.Outputs.AddRange(outputs);
            foreach (JsonObject bench in Json.Arr(recipe, "BenchRequirement").OfType<JsonObject>())
            {
                string benchId = Json.Str(bench, "Id");
                if (benchId == null || benchId == "TODO") continue;
                if (!_benches.ContainsKey(benchId))
                {
                    AddBench(benchId, Names.Humanize(benchId), null);
                    _context.Dataset.Warn("Bancada citada por receita sem item de bancada: " + benchId);
                }
                string extId = ExtId.Sanitize(benchId);
                if (!doc.Stations.Contains(extId)) doc.Stations.Add(extId);
                if (Json.Num(bench, "RequiredTierLevel") is double tier && tier > 1) doc.StationLevels[extId] = (int)tier;
            }
            if (Json.Bool(recipe, "KnowledgeRequired")) doc.Unlock.Add(new RecipeUnlock("knowledge", null, "Receita aprendida"));
            if (Json.Num(recipe, "RequiredMemoriesLevel") is double memories && memories > 0)
                doc.Unlock.Add(new RecipeUnlock("memories_level", null, memories.ToString(CultureInfo.InvariantCulture)));
            _context.Dataset.Add(doc);
        }

        /// <summary>
        /// Blocos que largam outra coisa ao ser quebrados ou colhidos. Bloco que larga a si mesmo (o comum) não vira
        /// receita: o local onde ele aparece já basta.
        /// </summary>
        public void AddGathering()
        {
            foreach (string blockId in _context.Assets.Items.Ids.OrderBy(i => i, StringComparer.Ordinal))
            {
                JsonObject gathering = Json.Obj(Json.Obj(_context.Assets.Items.Get(blockId), "BlockType"), "Gathering");
                if (gathering == null || ItemMapper.HasHiddenPrefix(blockId)) continue;
                foreach (string mode in new[] { "Breaking", "Harvest", "Soft", "Physics" })
                {
                    JsonObject rule = Json.Obj(gathering, mode);
                    if (rule == null) continue;
                    List<DropRow> rows = rule["DropList"] != null ? _context.Drops.Of(rule["DropList"])
                        : Json.Str(rule, "ItemId") is string single ? new List<DropRow> { new DropRow { ItemId = single, Chance = 1, Min = 1, Max = 1 } }
                        : new List<DropRow>();
                    rows = rows.Where(r => _context.Assets.Items.Contains(r.ItemId)).ToList();
                    if (rows.Count == 0 || rows.All(r => r.ItemId == blockId)) continue;

                    var recipe = new RecipeDoc
                    {
                        ExtId = ExtId.Sanitize("gather." + Snake(mode) + "." + blockId),
                        Name = ModeName(mode) + ": " + (_context.Assets.ItemName(blockId) ?? Names.Humanize(blockId)),
                        Description = Json.Str(rule, "GatherType") is string type
                            ? "Tipo de coleta: " + type + (Json.Num(rule, "Quality") is double q ? $" (qualidade {q})" : "")
                            : null,
                    };
                    recipe.Stations.Add(Gathering);
                    recipe.Inputs.Add(new Requirement(_context.Item(blockId), 1));
                    foreach (DropRow row in rows)
                    {
                        var output = new RecipeOutput(_context.Item(row.ItemId), Math.Round(row.Max > row.Min ? (row.Min + row.Max) / 2 : row.Min, 2));
                        if (row.Chance < 0.9995) output.Chance = Math.Round(row.Chance, 4);
                        recipe.Outputs.Add(output);
                    }
                    _context.Dataset.Add(recipe);
                }
            }
        }

        private static string ModeName(string mode) => mode switch
        {
            "Breaking" => "Quebrar", "Harvest" => "Colher", "Soft" => "Quebrar", "Physics" => "Derrubar", _ => mode,
        };

        private List<Requirement> Inputs(IEnumerable<JsonNode> inputs)
        {
            var list = new List<Requirement>();
            foreach (JsonObject input in inputs.OfType<JsonObject>())
            {
                double amount = Json.Num(input, "Quantity") ?? 1;
                if (Json.Str(input, "ItemId") is string itemId) list.Add(new Requirement(_context.Item(itemId), amount));
                else if (Json.Str(input, "ResourceTypeId") is string resource)
                    list.Add(new Requirement(new Reference(ContentKinds.Category, ResourceCategory(resource)), amount));
            }
            return list;
        }

        private RecipeOutput Output(JsonObject output)
        {
            string itemId = Json.Str(output, "ItemId");
            return itemId == null ? null : new RecipeOutput(_context.Item(itemId), Json.Num(output, "Quantity") ?? 1);
        }

        /// <summary>
        /// Ingrediente por tipo de recurso ("qualquer madeira macia"): categoria resource.&lt;id&gt; com os itens do
        /// tipo (o item diz os seus em ResourceTypes). Criada por <see cref="AddResourceTypes"/>.
        /// </summary>
        public static string ResourceCategory(string resourceType) => ExtId.Sanitize("resource." + resourceType);

        public void AddResourceTypes()
        {
            var members = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (string itemId in _context.Assets.Items.Ids)
                foreach (JsonObject type in Json.Arr(_context.Assets.Items.Get(itemId), "ResourceTypes").OfType<JsonObject>())
                    if (Json.Str(type, "Id") is string id)
                    {
                        if (!members.TryGetValue(id, out List<string> list)) members[id] = list = new List<string>();
                        list.Add(itemId);
                    }
            ResourceMembers = members;
            foreach (string id in members.Keys.OrderBy(k => k, StringComparer.Ordinal))
                _context.Dataset.Add(new CategoryDoc(ResourceCategory(id),
                    _context.Lang.Get("resourceType." + id + ".name") ?? Names.Humanize(id), CategoryDoc.ForItem));
        }

        /// <summary>Tipo de recurso -> itens que servem. O mapeador de itens põe a categoria em cada um.</summary>
        public Dictionary<string, List<string>> ResourceMembers { get; private set; } = new Dictionary<string, List<string>>();

        private static int? Seconds(double? seconds) => seconds is double s && s > 0 ? (int)Math.Ceiling(s) : null;
        private static string Snake(string value) => ExtId.SnakeCase(value);
    }
}
