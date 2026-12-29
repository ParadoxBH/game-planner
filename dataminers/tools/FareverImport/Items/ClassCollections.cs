using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Farever.Mapping;
using GamePlanner.Farever.Source;

namespace GamePlanner.Farever.Items
{
    /// <summary>
    /// Um conjunto por classe com o que ela pode equipar, dividido por peça. Peça de duas classes está nas duas; a que não
    /// pede classe (anéis, colares, quase todo berloque) está em todas, como no jogo.
    /// </summary>
    public static class ClassCollections
    {
        /// <summary>Peça e os tipos de item que entram nela.</summary>
        private static readonly (string Id, string Name)[] Slots =
        {
            ("Head", "Capacetes"),
            ("GearNeck", "Colares"),
            ("Shoulders", "Ombreiras"),
            ("Back", "Capas"),
            ("Chest", "Peitorais"),
            ("GearFinger", "Anéis"),
            ("Waist", "Cintos"),
            ("Legs", "Calças"),
            ("Feet", "Botas"),
            ("Hands", "Luvas"),
            ("GearTrinket", "Berloques"),
            ("MainhandWeapon", "Armas"),
            ("Shield", "Escudos"),
        };

        public static void Build(GameData data, MinedDataset dataset, CollectionBuilder collections)
        {
            Dictionary<string, JsonElement> types = data.Lines("itemType");
            List<string> rarities = data.Lines("rarity").Keys.ToList();
            // Só as quatro classes têm nome entre as aptidões simples; as outras são pares delas ou atributos.
            Dictionary<string, string> classes = data.Rows("aptitude")
                .Where(aptitude => GameText.Name(aptitude) != null && !aptitude.Items("combines").Any())
                .ToDictionary(aptitude => aptitude.Text("id"), GameText.Name);

            string Slot(string type)
            {
                for (; type != null && type != "CaptureNet" && types.TryGetValue(type, out JsonElement line); type = line.Text("inherit"))
                    if (Slots.Any(slot => slot.Id == type)) return type;
                return null;
            }

            var gear = data.Lines("item")
                .Where(item => dataset.Contains("items", ItemDatasetBuilder.Id(item.Key)))
                .Select(item => (Id: ItemDatasetBuilder.Id(item.Key), Line: item.Value, Slot: Slot(item.Value.Text("type")),
                    Classes: item.Value.Items("aptitudes").Select(aptitude => aptitude.Text("ref")).Where(classes.ContainsKey).ToList()))
                .Where(item => item.Slot != null)
                .OrderBy(item => item.Line.Int("level") > 0 ? item.Line.Int("level") : int.MaxValue)
                .ThenBy(item => rarities.IndexOf(item.Line.Text("rarity")))
                .ThenBy(item => GameText.Name(item.Line), StringComparer.Ordinal).ThenBy(item => item.Id, StringComparer.Ordinal)
                .ToList();

            foreach ((string id, string name) in classes)
            {
                collections.Add("gear." + FareverDatasetBuilder.Slug(name), "Equipamentos para " + name,
                    "O que um " + name + " pode equipar, do menor nível para o maior. Peça sem nível fica no fim.",
                    Slots.Select(slot => (FareverDatasetBuilder.Slug(slot.Id), slot.Name,
                        gear.Where(item => item.Slot == slot.Id && (item.Classes.Count == 0 || item.Classes.Contains(id)))
                            .Select(item => Reference.Item(item.Id)).ToList())));
            }
        }
    }
}
