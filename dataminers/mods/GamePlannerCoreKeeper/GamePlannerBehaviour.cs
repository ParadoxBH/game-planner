using System;
using System.Collections;
using System.IO;
using System.Threading;
using GamePlanner.Core.Mining;
using GamePlanner.Core.UI;
using GamePlanner.Core.Upload;
using GamePlanner.CoreKeeper.Mining;
using UnityEngine;

namespace GamePlanner.CoreKeeper
{
    /// <summary>
    /// Painel e ciclo minerar → enviar/exportar, igual aos mods BepInEx dos outros jogos. F7 abre o painel;
    /// "Minerar e enviar" lê os dados na thread principal e envia numa thread de fundo.
    /// </summary>
    public sealed class GamePlannerBehaviour : MonoBehaviour
    {
        private const KeyCode Hotkey = KeyCode.F7;

        private readonly UploadProgress _progress = new UploadProgress();
        private readonly CoreKeeperDataMiner _miner = new CoreKeeperDataMiner();
        private ModConfig _config;
        private AccountPanel _panel;
        private CancellationTokenSource _cancel;
        private string _dataDirectory;
        private bool _inputBroken;

        private void Awake()
        {
            _dataDirectory = Path.Combine(Application.persistentDataPath, "GamePlanner");
            _config = new ModConfig(_dataDirectory);
            try { _config.Load(); }
            catch (Exception e) { UnityLog.Instance.Warn("config.txt ilegível, usando o padrão: " + e.Message); }
            if (string.IsNullOrEmpty(_config.GameId)) _config.GameId = _miner.DefaultGameId;

            _panel = new AccountPanel("Game Planner — Core Keeper", _config.ToForm(), _progress);
            _panel.Submitted += OnSubmitted;
            _panel.CancelRequested += () => _cancel?.Cancel();
            _panel.Closed += () => SaveForm(_panel.Form);
        }

        private void Update()
        {
            if (_inputBroken) return;
            try
            {
                if (Input.GetKeyDown(Hotkey)) _panel.Toggle();
            }
            catch (InvalidOperationException e)
            {
                // Jogo só com o Input System novo: a tecla não funciona, mas o resto do mod sim.
                _inputBroken = true;
                UnityLog.Instance.Error("Input legado indisponível, F7 não vai abrir o painel: " + e.Message);
            }
        }

        private void LateUpdate()
        {
            if (!_panel.Visible) return;
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
        }

        private void OnGUI() => _panel.Draw();

        private void OnDestroy() => _cancel?.Cancel();

        private void OnSubmitted(AccountForm form)
        {
            SaveForm(form);
            if (_progress.Snapshot().Busy) return;

            _progress.Reset(UploadState.Idle);
            if (!_miner.CanMine(out string reason))
            {
                _progress.SetState(UploadState.Failed, reason);
                return;
            }

            _cancel?.Dispose();
            _cancel = new CancellationTokenSource();
            _progress.SetState(UploadState.Mining, "Iniciando mineração...");
            StartCoroutine(MineThenSend(form, _cancel.Token));
        }

        private IEnumerator MineThenSend(AccountForm form, CancellationToken cancel)
        {
            var dataset = new MinedDataset(form.GameId, _miner.GameName);
            var context = new MiningContext(UnityLog.Instance, _progress, form.IncludeImages, _config.MaxImageSize);
            bool failed = false;

            yield return StartCoroutine(SafeCoroutine.Run(_miner.Mine(dataset, context), error =>
            {
                failed = true;
                UnityLog.Instance.Error(error.ToString());
                _progress.SetState(UploadState.Failed, "Mineração falhou: " + error.Message);
            }, () => cancel.IsCancellationRequested));

            if (cancel.IsCancellationRequested)
            {
                _progress.SetState(UploadState.Cancelled, "Mineração cancelada.");
                yield break;
            }
            if (failed) yield break;

            if (form.ExportOnly)
            {
                _progress.SetState(UploadState.Uploading, "Exportando...");
                new Thread(() => Export(dataset)) { IsBackground = true, Name = "GamePlanner export" }.Start();
                yield break;
            }

            var uploader = new DatasetUploader(UnityLog.Instance, _progress, _dataDirectory) { Parallelism = _config.ParallelUploads };
            _progress.SetState(UploadState.Uploading, "Enviando...");
            uploader.Start(dataset, form, cancel);
        }

        private void Export(MinedDataset dataset)
        {
            try
            {
                string path = DatasetExporter.Export(dataset, Path.Combine(_dataDirectory, "export"));
                string cooking = CookingExport.Write(_miner.LastCooking, Path.Combine(path, "cooking.json"));
                _progress.SetState(UploadState.Done, "Exportado em " + path + (cooking != null ? " (com cooking.json)" : ""));
            }
            catch (Exception e)
            {
                UnityLog.Instance.Error(e.ToString());
                _progress.SetState(UploadState.Failed, "Exportação falhou: " + e.Message);
            }
        }

        private void SaveForm(AccountForm form)
        {
            _config.From(form);
            try { _config.Save(); }
            catch (Exception e) { UnityLog.Instance.Warn("Não deu para gravar config.txt: " + e.Message); }
        }
    }
}
