using PugMod;
using UnityEngine;

namespace GamePlanner.CoreKeeper
{
    /// <summary>
    /// Entrada do carregador oficial de mods do Core Keeper: ele cria uma instância de toda classe pública que
    /// implementa IMod nas DLLs listadas no ModManifest.json. Aqui só nasce o objeto que vive a partida toda
    /// e desenha o painel; o trabalho está em GamePlannerBehaviour.
    /// </summary>
    public sealed class GamePlannerCoreKeeperMod : IMod
    {
        private GameObject _host;

        public void EarlyInit() { }

        public void Init()
        {
            if (_host != null) return;
            _host = new GameObject("GamePlanner DataMiner");
            Object.DontDestroyOnLoad(_host);
            _host.AddComponent<GamePlannerBehaviour>();
            UnityLog.Instance.Info("Mod carregado. F7 abre o painel.");
        }

        public void Shutdown()
        {
            if (_host != null) Object.Destroy(_host);
            _host = null;
        }

        public void ModObjectLoaded(Object obj) { }

        public bool CanBeUnloaded() => true;

        public void Update() { }
    }
}
