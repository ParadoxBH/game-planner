using System;
using System.Globalization;
using System.Text.Json.Nodes;
using System.Xml;
using GamePlanner.Hytale.Source;

namespace GamePlanner.Hytale.Mapping
{
    /// <summary>
    /// Plantas e bichos contam o tempo do mundo, não o do relógio: 86400 segundos de jogo são um dia, que dura
    /// DaytimeDurationSeconds + NighttimeDurationSeconds reais (GameplayConfigs/Default). A conversão é a média do
    /// dia inteiro; só de dia ou só de noite o ritmo muda um pouco.
    /// </summary>
    public sealed class GameTime
    {
        public const double DaySeconds = 86400;

        private static readonly CultureInfo Pt = CultureInfo.GetCultureInfo("pt-BR");

        public readonly double RealSecondsPerDay;

        public GameTime(JsonNode gameplayConfig)
        {
            RealSecondsPerDay = (Find(gameplayConfig, "DaytimeDurationSeconds") ?? 1728) +
                                (Find(gameplayConfig, "NighttimeDurationSeconds") ?? 1152);
        }

        private static double? Find(JsonNode node, string key)
        {
            foreach (JsonObject owner in Json.ObjectsWithKey(node, key)) return Json.Num(owner, key);
            return null;
        }

        private double RealSeconds(double gameSeconds) => gameSeconds / DaySeconds * RealSecondsPerDay;

        /// <summary>Segundos reais inteiros, para craftTimeSeconds.</summary>
        public int Craft(double gameSeconds) => Math.Max(1, (int)Math.Round(RealSeconds(gameSeconds)));

        public double RealMinutes(double gameSeconds) => Math.Round(RealSeconds(gameSeconds) / 60, 1);

        /// <summary>"1,5 a 2 dias de jogo (~72 a 96 min reais)".</summary>
        public string Describe(double min, double max)
        {
            // A maior unidade em que o mínimo não vira fração: "6 a 36 horas", não "0,2 a 1,5 dias".
            var (unit, one, many) = min >= DaySeconds ? (DaySeconds, "dia", "dias")
                : min >= 3600 ? (3600.0, "hora", "horas") : (60.0, "minuto", "minutos");
            string game = Range(min / unit, max / unit);
            string noun = game == "1" ? one : many;
            return $"{game} {noun} de jogo (~{Range(RealSeconds(min) / 60, RealSeconds(max) / 60)} min reais)";
        }

        private static string Range(double min, double max) => Text(min) == Text(max) ? Text(min) : Text(min) + " a " + Text(max);
        public static string Text(double value) => Math.Round(value, 1).ToString("0.#", Pt);

        /// <summary>Par ISO 8601 (["PT11H", "PT14H"]) em segundos de jogo. Null se não há.</summary>
        public static (double Min, double Max)? Range(JsonNode node)
        {
            if (node is not JsonArray { Count: > 0 } pair) return null;
            try
            {
                double a = XmlConvert.ToTimeSpan((string)pair[0]).TotalSeconds;
                double b = XmlConvert.ToTimeSpan((string)pair[^1]).TotalSeconds;
                return (Math.Min(a, b), Math.Max(a, b));
            }
            catch (FormatException)
            {
                return null;
            }
        }
    }
}
