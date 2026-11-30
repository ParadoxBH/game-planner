using GamePlanner.Core.Diagnostics;
using UnityEngine;

namespace GamePlanner.CoreKeeper
{
    /// <summary>
    /// Log do Core no Player.log da Unity (AppData\LocalLow\Pugstorm\Core Keeper), com prefixo para achar as
    /// linhas do mod. Debug.Log aceita chamada de qualquer thread.
    /// </summary>
    internal sealed class UnityLog : IGpLog
    {
        private const string Prefix = "[GamePlanner] ";

        public static readonly UnityLog Instance = new UnityLog();

        public void Info(string message) => Debug.Log(Prefix + message);
        public void Warn(string message) => Debug.LogWarning(Prefix + message);
        public void Error(string message) => Debug.LogError(Prefix + message);
    }
}
