using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using GamePlanner.Core.UI;

namespace GamePlanner.CoreKeeper
{
    /// <summary>
    /// Configuração do mod num arquivo chave=valor (sem BepInEx não há .cfg). Fica em
    /// AppData\LocalLow\Pugstorm\Core Keeper\GamePlanner\config.txt, junto do cache de imagens e das exportações.
    /// A senha nunca é gravada.
    /// </summary>
    internal sealed class ModConfig
    {
        public string ApiUrl = "http://localhost:8080";
        public string Username = "";
        public string GameId = "";
        public bool IncludeImages = true;
        public int MaxImageSize = 128;
        public int ParallelUploads = 4;

        private readonly string _path;

        public ModConfig(string directory)
        {
            _path = Path.Combine(directory, "config.txt");
        }

        public void Load()
        {
            if (!File.Exists(_path)) return;
            foreach (string raw in File.ReadAllLines(_path, Encoding.UTF8))
            {
                string line = raw.Trim();
                if (line.Length == 0 || line[0] == '#') continue;
                int eq = line.IndexOf('=');
                if (eq <= 0) continue;
                string key = line.Substring(0, eq).Trim();
                string value = line.Substring(eq + 1).Trim();
                switch (key)
                {
                    case "ApiUrl": ApiUrl = value; break;
                    case "Username": Username = value; break;
                    case "GameId": GameId = value; break;
                    case "IncludeImages": IncludeImages = !value.Equals("false", StringComparison.OrdinalIgnoreCase); break;
                    case "MaxImageSize": MaxImageSize = Clamp(value, 32, 1024, MaxImageSize); break;
                    case "ParallelUploads": ParallelUploads = Clamp(value, 1, 16, ParallelUploads); break;
                }
            }
        }

        public void Save()
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_path));
            var lines = new List<string>
            {
                "# Game Planner DataMiner (Core Keeper). F7 abre o painel. A senha nunca é gravada.",
                "ApiUrl=" + ApiUrl,
                "Username=" + Username,
                "GameId=" + GameId,
                "IncludeImages=" + (IncludeImages ? "true" : "false"),
                "# Lado dos ícones exportados, em pixels (32 a 1024). Os sprites do jogo são pixel art pequena.",
                "MaxImageSize=" + MaxImageSize.ToString(CultureInfo.InvariantCulture),
                "ParallelUploads=" + ParallelUploads.ToString(CultureInfo.InvariantCulture),
            };
            File.WriteAllLines(_path, lines, new UTF8Encoding(false));
        }

        public AccountForm ToForm() => new AccountForm
        {
            ApiUrl = ApiUrl,
            Username = Username,
            GameId = GameId,
            IncludeImages = IncludeImages,
        };

        public void From(AccountForm form)
        {
            ApiUrl = form.ApiUrl;
            Username = form.Username;
            GameId = form.GameId;
            IncludeImages = form.IncludeImages;
        }

        private static int Clamp(string value, int min, int max, int fallback) =>
            int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out int parsed)
                ? Math.Max(min, Math.Min(max, parsed))
                : fallback;
    }
}
