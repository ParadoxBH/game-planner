using GamePlanner.Core.Text;

namespace GamePlanner.CoreKeeper.Mining
{
    /// <summary>
    /// Valor e texto de um efeito (ConditionID) como o tooltip do jogo mostra (ConditionUI.GetConditionValueString):
    /// efeito com showDecimal guarda décimos (386 = 38,6%) e vai dividido por 10; efeito sem texto próprio usa o
    /// de outro (useSameDescAsId).
    /// </summary>
    internal static class CkConditions
    {
        private static ConditionsTable _table;
        private static bool _loaded;

        public static ConditionsTable Table
        {
            get
            {
                if (!_loaded)
                {
                    _loaded = true;
                    try { _table = ConditionsTable.GetTable(); } catch { _table = null; }
                }
                return _table;
            }
        }

        private static ConditionInfo? Info(ConditionID id)
        {
            if (Table == null || id == ConditionID.None) return null;
            try { return Table.GetConditionInfo(id); } catch { return null; }
        }

        public static bool IsDecimal(ConditionID id) => Info(id)?.showDecimal == true;

        /// <summary>Valor como o jogo mostra: int, ou double com uma casa quando o efeito é em décimos.</summary>
        public static object Display(ConditionID id, int raw) => IsDecimal(id) ? raw / 10.0 : (object)raw;

        /// <summary>Texto do efeito com N no lugar do valor; usa o texto do efeito irmão quando não tem o seu.</summary>
        public static string Label(ConditionID id)
        {
            string label = CkNames.Condition(id);
            if (label != null) return label;
            ConditionInfo? info = Info(id);
            if (info != null && info.Value.useSameDescAsId != ConditionID.None && info.Value.useSameDescAsId != id)
                label = CkNames.Condition(info.Value.useSameDescAsId);
            return label ?? CkNames.Humanize(id.ToString());
        }

        public static string Key(ConditionID id) => ExtId.SnakeCase(id.ToString());
    }
}
