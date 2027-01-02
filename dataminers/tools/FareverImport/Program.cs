using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using GamePlanner.Core.Api;
using GamePlanner.Core.Hashing;
using GamePlanner.Core.Json;
using GamePlanner.Core.Mining;
using GamePlanner.Core.Model;
using GamePlanner.Core.UI;
using GamePlanner.Core.Upload;
using GamePlanner.Farever.Creatures;
using GamePlanner.Farever.Items;
using GamePlanner.Farever.Mapping;
using GamePlanner.Farever.Source;
using GamePlanner.Farever.Translations;

namespace GamePlanner.Farever
{
    /// <summary>
    /// Importação do mapa do Farever pela API pública do MetaForge: exporta o dataset em JSON para conferir e, com
    /// --upload, envia para a API. Com --content, faz o mesmo com criaturas, itens, receitas, ícones e conjuntos do jogo instalado. Veja o
    /// README desta pasta.
    ///
    /// Aberto com duplo clique (sem opções e com console próprio), vira interativo: pergunta se envia e espera
    /// uma tecla antes de fechar a janela.
    /// </summary>
    public static class Program
    {
        private const int ExitOk = 0;
        private const int ExitError = 1;
        private const int ExitUploadFailures = 2;

        /// <summary>Variável de ambiente com a senha, para rodar sem digitar.</summary>
        private const string PasswordVariable = "GP_PASSWORD";

        public static int Main(string[] args)
        {
            Console.OutputEncoding = Encoding.UTF8;
            bool ownConsole = OwnsConsole();
            int code = args.Length == 0 && ownConsole ? RunInteractive() : Run(args);
            if (ownConsole)
            {
                Console.WriteLine();
                Console.Write("Pressione qualquer tecla para fechar...");
                Console.ReadKey(intercept: true);
            }
            return code;
        }

        private static int Run(string[] args)
        {
            Dictionary<string, string> options = ParseArgs(args);
            if (options == null || options.ContainsKey("help"))
            {
                PrintUsage();
                return options == null ? ExitError : ExitOk;
            }
            return Run(options);
        }

        private static int RunInteractive()
        {
            Console.WriteLine("FareverImport — importa o mapa do Farever (MetaForge) para o Game Planner.");
            Console.WriteLine();
            var options = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (Ask("Depois de exportar, enviar para a API?", false))
            {
                options["upload"] = "";
                options["api"] = Prompt("Endereço da API", "http://localhost:8080");
                options["user"] = Prompt("Usuário", null);
            }
            Console.WriteLine();
            return Run(options);
        }

        private static int Run(Dictionary<string, string> options)
        {
            try
            {
                string toolDir = ToolDirectory();
                string outRoot = Path.GetFullPath(options.GetValueOrDefault("out") ?? Path.Combine(toolDir, "out"));
                string gameId = options.GetValueOrDefault("game") ?? FareverDatasetBuilder.DefaultGameId;
                if (options.ContainsKey("translations")) return Translate(options, gameId, Path.Combine(outRoot, "translations"));
                if (options.ContainsKey("content"))
                {
                    MinedDataset content = BuildContent(options, gameId);
                    PrintSummary(content, DatasetExporter.Export(content, Path.Combine(outRoot, "content")));
                    return options.ContainsKey("upload") ? Upload(content, options, outRoot, null) : ExitOk;
                }

                MetaForgeSource source = MetaForgeSource.Load(Path.Combine(toolDir, "data"), Path.Combine(toolDir, "places.json"),
                    options.ContainsKey("refresh"));
                MinedDataset dataset = FareverDatasetBuilder.Build(source, gameId, File.Exists(BackgroundFile()));

                PrintSummary(dataset, DatasetExporter.Export(dataset, outRoot));

                if (!options.ContainsKey("upload")) return ExitOk;
                return Upload(dataset, options, outRoot, BackgroundFile());
            }
            catch (Exception e) when (e is IOException || e is InvalidDataException || e is UnauthorizedAccessException
                                      || e is HttpRequestException || e is ApiException || e is OperationCanceledException || e is FormatException)
            {
                return Fail(e.Message);
            }
        }

        /// <summary>Nomes do que já está no site, nos idiomas do jogo.</summary>
        private static int Translate(Dictionary<string, string> options, string gameId, string folder)
        {
            var names = new NameTranslations(GameData.Load(options.GetValueOrDefault("game-dir")), ApiUrl(options), gameId);
            names.Export(folder);
            foreach (string line in names.Report) Console.WriteLine(line);
            Console.WriteLine("Exportado em " + folder);
            if (!options.ContainsKey("upload")) return ExitOk;

            string user = options.GetValueOrDefault("user");
            if (string.IsNullOrWhiteSpace(user)) return Fail("Informe o usuário com --user.");
            var client = new GamePlannerClient(ApiUrl(options));
            client.Login(user, Environment.GetEnvironmentVariable(PasswordVariable) ?? ReadPassword("Senha de " + user + ": "), CancellationToken.None);
            names.Upload(client, gameId, CancellationToken.None);
            return ExitOk;
        }

        private static MinedDataset BuildContent(Dictionary<string, string> options, string gameId)
        {
            GameData data = GameData.Load(options.GetValueOrDefault("game-dir"));
            SiteContent site = SiteContent.Load(ApiUrl(options), gameId);
            var dataset = new MinedDataset(gameId, "Farever");
            using var portraits = new Portraits(data.Folder, dataset.Images);
            var creatures = new CreatureDatasetBuilder(data, site, dataset, portraits);
            var levels = new Levels(data.Folder);
            var spawners = new Spawners(data, levels, dataset);
            Dictionary<string, List<Spawners.Resident>> dungeons = spawners.Dungeons(DungeonOccupants.Names(site));
            var codex = new Codex(data, spawners, creatures);
            var summons = new Summons(data, creatures, dataset);
            creatures.Build(codex.Units.Concat(dungeons.Values.SelectMany(residents => residents).Select(resident => resident.Unit))
                .Concat(summons.Units).ToHashSet());
            DungeonOccupants.Build(dungeons, site, dataset, creatures, portraits);
            summons.Build(site, dataset, portraits);
            var sources = new ItemSources(data, levels, site, dataset, creatures);
            sources.AddRewards();
            sources.AddShops();
            new ItemDatasetBuilder(data, site, dataset, portraits).Build(creatures.UsedItems);
            sources.AddCaches();
            sources.Describe();
            var collections = new CollectionBuilder(site, dataset);
            codex.Build(collections, creatures);
            ClassCollections.Build(data, dataset, collections);
            return dataset;
        }

        private static string ApiUrl(Dictionary<string, string> options) =>
            (options.GetValueOrDefault("api") ?? "http://localhost:8080").TrimEnd('/');

        /// <summary>background: arte do mapa enviada depois dos dados; nulo, nenhuma.</summary>
        private static int Upload(MinedDataset dataset, Dictionary<string, string> options, string outRoot, string background)
        {
            var form = new AccountForm
            {
                ApiUrl = ApiUrl(options),
                Username = options.GetValueOrDefault("user") ?? "",
                GameId = dataset.GameId,
                IncludeImages = dataset.Images.Count > 0,
            };
            if (string.IsNullOrWhiteSpace(form.Username)) return Fail("Informe o usuário com --user.");
            form.Password = Environment.GetEnvironmentVariable(PasswordVariable) ?? ReadPassword("Senha de " + form.Username + ": ");
            string invalid = form.Validate();
            if (invalid != null) return Fail(invalid);

            var progress = new UploadProgress();
            var uploader = new DatasetUploader(new ConsoleLog(), progress, Path.Combine(outRoot, "media-cache"));
            using var cancel = new CancellationTokenSource();
            Console.CancelKeyPress += (_, e) =>
            {
                e.Cancel = true;
                Console.WriteLine("Cancelando...");
                cancel.Cancel();
            };
            uploader.Run(dataset, form, cancel.Token);

            UploadProgress.View result = progress.Snapshot();
            Console.WriteLine(result.Status);
            if (result.State != UploadState.Done) return ExitError;
            if (File.Exists(background) && !UploadBackground(form, outRoot, cancel.Token)) return ExitUploadFailures;
            return uploader.FailureCount > 0 ? ExitUploadFailures : ExitOk;
        }

        /// <summary>Arte do mapa, fora do git. Opcional: sem ela o mapa fica só com os contornos das zonas.</summary>
        private static string BackgroundFile() => Path.Combine(ToolDirectory(), "data", "map.jpg");

        /// <summary>Liga a arte ao mapa no uso "map". Só anexa: a miniatura e o ícone postos pelo site ficam.</summary>
        private static bool UploadBackground(AccountForm form, string outRoot, CancellationToken cancel)
        {
            try
            {
                using var client = new GamePlannerClient(form.ApiUrl);
                client.Login(form.Username, form.Password, cancel);
                byte[] image = File.ReadAllBytes(BackgroundFile());
                string hash = Sha256Hex.Of(image);
                var cache = new MediaCache(Path.Combine(outRoot, "media-cache"), client.Origin);
                if (!cache.TryGet(hash, out string mediaId) || !client.MediaExists(mediaId, cancel))
                {
                    mediaId = client.UploadImage(image, "map.jpg", "image/jpeg", cancel, large: true).MediaId;
                    cache.Put(hash, mediaId);
                    cache.Save();
                }
                client.Write("POST", GamePlannerClient.ApiPrefix + "/games/" + GamePlannerClient.Segment(form.GameId) + "/maps/" +
                                     MetaForgeSource.MapId + "/media", JsonWriter.Serialize(new MediaLink("map", mediaId)), cancel);
                Console.WriteLine("Fundo do mapa enviado.");
                return true;
            }
            catch (Exception e) when (e is ApiException || e is OperationCanceledException)
            {
                Console.Error.WriteLine("Os dados foram enviados, mas o fundo do mapa falhou: " + e.Message);
                return false;
            }
        }

        private static void PrintSummary(MinedDataset dataset, string exported)
        {
            Console.WriteLine();
            Console.WriteLine($"Entidades {dataset.Entities.Count}, itens {dataset.Items.Count}, receitas {dataset.Recipes.Count}, imagens {dataset.Images.Count}, locais {dataset.Locations.Count}, pontos {dataset.SpawnPoints.Count}, " +
                              $"categorias {dataset.Categories.Count}, conjuntos {dataset.Collections.Count} ({dataset.CollectionGroups.Count} grupos)");
            if (dataset.Warnings.Count > 0)
            {
                Console.ForegroundColor = ConsoleColor.Yellow;
                Console.WriteLine("Avisos (" + dataset.Warnings.Count + "):");
                foreach (string warning in dataset.Warnings) Console.WriteLine("  " + warning);
                Console.ResetColor();
            }
            Console.WriteLine("Exportado em " + exported);
        }

        private static Dictionary<string, string> ParseArgs(string[] args)
        {
            var options = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < args.Length; i++)
            {
                switch (args[i])
                {
                    case "-h":
                    case "--help":
                        options["help"] = "";
                        break;
                    case "--upload":
                    case "--refresh":
                    case "--content":
                    case "--translations":
                        options[args[i].Substring(2)] = "";
                        break;
                    case "--out":
                    case "--game":
                    case "--game-dir":
                    case "--api":
                    case "--user":
                        if (i + 1 >= args.Length) return null;
                        options[args[i].Substring(2)] = args[++i];
                        break;
                    default:
                        Console.Error.WriteLine("Opção desconhecida: " + args[i]);
                        return null;
                }
            }
            return options;
        }

        private static void PrintUsage()
        {
            Console.WriteLine("FareverImport — importa o mapa do Farever (MetaForge) para o Game Planner.");
            Console.WriteLine();
            Console.WriteLine(@"  --out <pasta>     saída (padrão: tools\FareverImport\out); grava em <out>\<jogo>");
            Console.WriteLine("  --game <id>       id do jogo na API (padrão: farever)");
            Console.WriteLine("  --refresh         busca de novo no MetaForge, mesmo com o cache de menos de um dia");
            Console.WriteLine("  --content         em vez do mapa, criaturas, itens, receitas, ícones e conjuntos, lidos do jogo instalado e somados ao");
            Console.WriteLine("                    que já está no site (--api)");
            Console.WriteLine("  --translations    em vez do mapa, os nomes e as descrições do que já está no site (--api) nos idiomas do jogo instalado");
            Console.WriteLine("  --game-dir <pasta> instalação do Farever (padrão: achada pela Steam)");
            Console.WriteLine("  --upload          além de exportar, envia para a API");
            Console.WriteLine("  --api <url>       endereço da API (padrão: http://localhost:8080)");
            Console.WriteLine("  --user <usuário>  conta que envia; a senha é pedida ou lida de " + PasswordVariable);
        }

        private static int Fail(string message)
        {
            Console.Error.WriteLine(message);
            return ExitError;
        }

        /// <summary>Lê sem eco no console. Com a entrada redirecionada, lê a linha como veio.</summary>
        private static string ReadPassword(string prompt)
        {
            Console.Write(prompt);
            if (Console.IsInputRedirected) return Console.ReadLine() ?? "";
            var password = new StringBuilder();
            while (true)
            {
                ConsoleKeyInfo key = Console.ReadKey(intercept: true);
                if (key.Key == ConsoleKey.Enter) break;
                if (key.Key == ConsoleKey.Backspace)
                {
                    if (password.Length > 0) password.Length--;
                }
                else if (!char.IsControl(key.KeyChar)) password.Append(key.KeyChar);
            }
            Console.WriteLine();
            return password.ToString();
        }

        /// <summary>Pergunta de sim ou não; Enter vale o padrão.</summary>
        private static bool Ask(string question, bool yes)
        {
            Console.Write(question + (yes ? " [S/n] " : " [s/N] "));
            string answer = (Console.ReadLine() ?? "").Trim().ToLowerInvariant();
            return answer.Length == 0 ? yes : answer.StartsWith("s") || answer.StartsWith("y");
        }

        /// <summary>Texto com padrão opcional; sem padrão, insiste até vir algo.</summary>
        private static string Prompt(string label, string fallback)
        {
            while (true)
            {
                Console.Write(label + (fallback != null ? " [" + fallback + "]" : "") + ": ");
                string answer = (Console.ReadLine() ?? "").Trim();
                if (answer.Length > 0) return answer;
                if (fallback != null) return fallback;
            }
        }

        /// <summary>
        /// Só este processo no console: a janela foi criada para ele (duplo clique no Explorer), e não é um terminal
        /// que continua aberto depois. Fora do Windows, nunca.
        /// </summary>
        private static bool OwnsConsole()
        {
            if (!OperatingSystem.IsWindows() || Console.IsInputRedirected) return false;
            try
            {
                return GetConsoleProcessList(new uint[2], 2) == 1;
            }
            catch (DllNotFoundException)
            {
                return false;
            }
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint GetConsoleProcessList(uint[] processList, uint processCount);

        private static string ToolDirectory()
        {
            for (DirectoryInfo dir = new DirectoryInfo(AppContext.BaseDirectory); dir != null; dir = dir.Parent)
                if (File.Exists(Path.Combine(dir.FullName, "FareverImport.csproj"))) return dir.FullName;
            return Environment.CurrentDirectory;
        }
    }
}
