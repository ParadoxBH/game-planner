using System.Collections.Generic;

namespace GamePlanner.Farever.Translations
{
    /// <summary>
    /// Títulos que são do site, e não do jogo (seções, atributos calculados, grupos do filtro do mapa), pelo texto em
    /// português que têm nele. Título novo sem linha aqui aparece no relatório e fica em português em todo idioma.
    /// </summary>
    public static class SiteTitles
    {
        /// <summary>A ordem das colunas. A última é opcional, para título que no site está em inglês.</summary>
        public static readonly string[] Columns = { "en", "de", "es", "fr", "ja", "ko", "pl", "ru", "zh", "pt-BR" };

        private static readonly string[] Sparkling = { "Sparkling", "Funkelnd", "Chispeantes", "Étincelants", "スパークを放つ", "불꽃주입", "Naiskrzone", "Искристые", "火花", "Resplandecentes" };

        public static readonly Dictionary<string, string[]> Texts = new Dictionary<string, string[]>
        {
            // Categorias e filtro do mapa
            ["Aprimoramentos"] = new[] { "Upgrades", "Verbesserungen", "Mejoras", "Améliorations", "強化", "강화", "Ulepszenia", "Улучшения", "强化" },
            ["Báu"] = new[] { "Chest", "Truhe", "Cofre", "Coffre", "宝箱", "상자", "Skrzynia", "Сундук", "宝箱" },
            ["Báus"] = new[] { "Chests", "Truhen", "Cofres", "Coffres", "宝箱", "상자", "Skrzynie", "Сундуки", "宝箱" },
            ["Chefes"] = new[] { "Bosses", "Bosse", "Jefes", "Boss", "ボス", "보스", "Bossowie", "Боссы", "首领" },
            ["Coletáveis"] = new[] { "Collectibles", "Sammelobjekte", "Coleccionables", "Objets à collectionner", "収集品", "수집품", "Przedmioty kolekcjonerskie", "Коллекционные предметы", "收集品" },
            ["Criaturas"] = new[] { "Creatures", "Kreaturen", "Criaturas", "Créatures", "クリーチャー", "생물", "Stworzenia", "Существа", "生物" },
            ["Desafios"] = new[] { "Challenges", "Herausforderungen", "Desafíos", "Défis", "チャレンジ", "도전", "Wyzwania", "Испытания", "挑战" },
            ["Destino Objetivos"] = new[] { "Objective Targets", "Zielorte", "Destinos de objetivos", "Cibles d'objectifs", "目標地点", "목표 지점", "Cele zadań", "Места целей", "目标地点" },
            ["Elementais"] = new[] { "Elementals", "Elementare", "Elementales", "Élémentaires", "エレメンタル", "정령", "Żywiołaki", "Элементали", "元素生物" },
            ["Elites"] = new[] { "Elites", "Elitegegner", "Élites", "Élites", "エリート", "정예", "Elity", "Элитные враги", "精英" },
            ["Human"] = new[] { "Humans", "Menschen", "Humanos", "Humains", "人間", "인간", "Ludzie", "Люди", "人类", "Humanos" },
            ["Locais"] = new[] { "Places", "Orte", "Lugares", "Lieux", "場所", "장소", "Miejsca", "Места", "地点" },
            ["Materiais"] = new[] { "Materials", "Materialien", "Materiales", "Matériaux", "素材", "재료", "Materiały", "Материалы", "材料" },
            ["Minérios"] = new[] { "Ores", "Erze", "Minerales", "Minerais", "鉱石", "광석", "Rudy", "Руды", "矿石" },
            ["Missões"] = new[] { "Quests", "Quests", "Misiones", "Quêtes", "クエスト", "퀘스트", "Zadania", "Задания", "任务" },
            ["Normais"] = new[] { "Normal", "Normal", "Normales", "Normaux", "通常", "일반", "Zwykłe", "Обычные", "普通" },
            ["NPC's"] = new[] { "NPCs", "NPCs", "PNJ", "PNJ", "NPC", "NPC", "NPC", "NPC", "NPC" },
            ["NPCs e estações"] = new[] { "NPCs and Stations", "NPCs und Stationen", "PNJ y estaciones", "PNJ et stations", "NPCと作業台", "NPC 및 제작대", "NPC i stanowiska", "NPC и станции", "NPC与工作台" },
            ["Objetivos"] = new[] { "Objectives", "Ziele", "Objetivos", "Objectifs", "目標", "목표", "Cele", "Цели", "目标" },
            ["Orb"] = new[] { "Orb", "Kugel", "Orbe", "Orbe", "オーブ", "오브", "Kula", "Сфера", "法球", "Orbe" },
            ["Orbs"] = new[] { "Orbs", "Kugeln", "Orbes", "Orbes", "オーブ", "오브", "Kule", "Сферы", "法球", "Orbes" },
            ["Plantas"] = new[] { "Plants", "Pflanzen", "Plantas", "Plantes", "植物", "식물", "Rośliny", "Растения", "植物" },
            ["Pontos de interesse"] = new[] { "Points of Interest", "Sehenswürdigkeiten", "Puntos de interés", "Points d'intérêt", "名所", "관심 지점", "Ciekawe miejsca", "Достопримечательности", "兴趣点" },
            ["Recursos"] = new[] { "Resources", "Ressourcen", "Recursos", "Ressources", "資源", "자원", "Zasoby", "Ресурсы", "资源" },
            // O adjetivo que o jogo usa no nome das criaturas; "Sparking" é como está no filtro do mapa.
            ["Sparkling"] = Sparkling,
            ["Sparking"] = Sparkling,
            ["Travessia"] = new[] { "Traversal", "Fortbewegung", "Desplazamiento", "Déplacement", "移動", "이동", "Przemieszczanie", "Перемещение", "移动" },

            // Seções de atributos
            ["Atributos"] = new[] { "Attributes", "Attribute", "Atributos", "Attributs", "能力値", "능력치", "Atrybuty", "Характеристики", "属性" },
            ["Combate"] = new[] { "Combat", "Kampf", "Combate", "Combat", "戦闘", "전투", "Walka", "Бой", "战斗" },
            ["Defesa"] = new[] { "Defense", "Verteidigung", "Defensa", "Défense", "防御", "방어", "Obrona", "Защита", "防御" },
            ["Efeito"] = new[] { "Effect", "Effekt", "Efecto", "Effet", "効果", "효과", "Efekt", "Эффект", "效果" },
            ["Item"] = new[] { "Item", "Gegenstand", "Objeto", "Objet", "アイテム", "아이템", "Przedmiot", "Предмет", "物品" },
            ["Obtenção"] = new[] { "Source", "Herkunft", "Obtención", "Obtention", "入手", "획득", "Pozyskiwanie", "Получение", "获取" },

            // Atributos
            ["Chance de captura"] = new[] { "Capture Chance", "Fangchance", "Probabilidad de captura", "Chance de capture", "捕獲率", "포획 확률", "Szansa na schwytanie", "Шанс поимки", "捕获几率" },
            ["Classe"] = new[] { "Class", "Klasse", "Clase", "Classe", "クラス", "직업", "Klasa", "Класс", "职业" },
            ["Como obter"] = new[] { "How to Obtain", "So erhältlich", "Cómo obtenerlo", "Comment l'obtenir", "入手方法", "획득 방법", "Jak zdobyć", "Как получить", "获取方式" },
            ["Duração"] = new[] { "Duration", "Dauer", "Duración", "Durée", "持続時間", "지속 시간", "Czas trwania", "Длительность", "持续时间" },
            ["Espaços de inventário"] = new[] { "Inventory Slots", "Inventarplätze", "Espacios de inventario", "Emplacements d'inventaire", "インベントリ枠", "인벤토리 칸", "Miejsca w ekwipunku", "Ячейки инвентаря", "背包格数" },
            ["Facção"] = new[] { "Faction", "Fraktion", "Facción", "Faction", "勢力", "세력", "Frakcja", "Фракция", "阵营" },
            ["Imune a atordoamento"] = new[] { "Stun Immune", "Immun gegen Betäubung", "Inmune al aturdimiento", "Insensible à l'étourdissement", "スタン無効", "기절 면역", "Odporność na ogłuszenie", "Невосприимчивость к оглушению", "免疫眩晕" },
            ["Imune a empurrão"] = new[] { "Knockback Immune", "Immun gegen Rückstoß", "Inmune al empuje", "Insensible au recul", "ノックバック無効", "밀쳐내기 면역", "Odporność na odrzucenie", "Невосприимчивость к отбрасыванию", "免疫击退" },
            ["Nível destes valores"] = new[] { "Level of These Values", "Stufe dieser Werte", "Nivel de estos valores", "Niveau de ces valeurs", "この数値のレベル", "이 수치의 레벨", "Poziom tych wartości", "Уровень этих значений", "这些数值对应的等级" },
            ["Nível do item"] = new[] { "Item Level", "Gegenstandsstufe", "Nivel de objeto", "Niveau d'objet", "アイテムレベル", "아이템 레벨", "Poziom przedmiotu", "Уровень предмета", "物品等级" },
            ["Nível máximo"] = new[] { "Maximum Level", "Maximalstufe", "Nivel máximo", "Niveau maximal", "最大レベル", "최대 레벨", "Maksymalny poziom", "Максимальный уровень", "最高等级" },
            ["Pode sair como Random Gear"] = new[] { "Can Drop as Random Gear", "Als Zufallsausrüstung möglich", "Puede salir como equipo aleatorio", "Peut être obtenu en équipement aléatoire", "ランダム装備として出現", "무작위 장비로 획득 가능", "Może wypaść jako losowy ekwipunek", "Может выпасть как случайное снаряжение", "可作为随机装备掉落", "Pode sair como equipamento aleatório" },
            ["Poder de ataque (estimado)"] = new[] { "Attack Power (estimated)", "Angriffskraft (geschätzt)", "Poder de ataque (estimado)", "Puissance d'attaque (estimée)", "攻撃力（推定）", "공격력(추정)", "Siła ataku (szacowana)", "Сила атаки (оценка)", "攻击强度（估算）" },
            ["Poder de ataque no nível máximo (estimado)"] = new[] { "Attack Power at Maximum Level (estimated)", "Angriffskraft auf Maximalstufe (geschätzt)", "Poder de ataque al nivel máximo (estimado)", "Puissance d'attaque au niveau maximal (estimée)", "最大レベル時の攻撃力（推定）", "최대 레벨 공격력(추정)", "Siła ataku na maksymalnym poziomie (szacowana)", "Сила атаки на максимальном уровне (оценка)", "最高等级攻击强度（估算）" },
            ["Redução de dano físico"] = new[] { "Physical Damage Reduction", "Physische Schadensreduktion", "Reducción de daño físico", "Réduction des dégâts physiques", "物理ダメージ軽減", "물리 피해 감소", "Redukcja obrażeń fizycznych", "Снижение физического урона", "物理伤害减免" },
            ["Redução de dano mágico"] = new[] { "Magic Damage Reduction", "Magische Schadensreduktion", "Reducción de daño mágico", "Réduction des dégâts magiques", "魔法ダメージ軽減", "마법 피해 감소", "Redukcja obrażeń magicznych", "Снижение магического урона", "魔法伤害减免" },
            ["Tipo"] = new[] { "Type", "Typ", "Tipo", "Type", "種類", "종류", "Typ", "Тип", "类型" },
            ["Tipo de inimigo"] = new[] { "Enemy Type", "Gegnertyp", "Tipo de enemigo", "Type d'ennemi", "敵の種類", "적 유형", "Typ wroga", "Тип врага", "敌人类型" },
            ["Único"] = new[] { "Unique", "Einzigartig", "Único", "Unique", "ユニーク", "고유", "Unikatowy", "Уникальный", "唯一" },
            ["Vida (estimada)"] = new[] { "Health (estimated)", "Leben (geschätzt)", "Vida (estimada)", "Vie (estimée)", "体力（推定）", "생명력(추정)", "Zdrowie (szacowane)", "Здоровье (оценка)", "生命值（估算）" },
            ["Vida no nível máximo (estimada)"] = new[] { "Health at Maximum Level (estimated)", "Leben auf Maximalstufe (geschätzt)", "Vida al nivel máximo (estimada)", "Vie au niveau maximal (estimée)", "最大レベル時の体力（推定）", "최대 레벨 생명력(추정)", "Zdrowie na maksymalnym poziomie (szacowane)", "Здоровье на максимальном уровне (оценка)", "最高等级生命值（估算）" },
            ["Vida recuperada"] = new[] { "Health Restored", "Wiederhergestelltes Leben", "Vida recuperada", "Vie restaurée", "体力回復量", "생명력 회복량", "Przywrócone zdrowie", "Восстановленное здоровье", "恢复生命值" },

            // Tipos de inimigo
            ["Chefe"] = new[] { "Boss", "Boss", "Jefe", "Boss", "ボス", "보스", "Boss", "Босс", "首领" },
            ["Comum"] = new[] { "Normal", "Normal", "Normal", "Normal", "通常", "일반", "Zwykły", "Обычный", "普通" },
            ["Elite"] = new[] { "Elite", "Elite", "Élite", "Élite", "エリート", "정예", "Elita", "Элитный", "精英" },
            ["Subchefe"] = new[] { "Miniboss", "Miniboss", "Subjefe", "Mini-boss", "中ボス", "중간 보스", "Miniboss", "Мини-босс", "小首领" },

            // Com uma parte do jogo em {0}: a região ou a classe do conjunto, o item que a receita abre.
            ["Códice"] = new[] { "Codex {1}: {0}", "Kodex {1}: {0}", "Códice {1}: {0}", "Codex {1} : {0}", "図鑑{1}：{0}", "도감 {1}: {0}", "Kodeks {1}: {0}", "Кодекс {1}: {0}", "图鉴{1}：{0}", "Códice {1}: {0}" },
            ["Abrir"] = new[] { "Open {0}", "{0} öffnen", "Abrir {0}", "Ouvrir {0}", "{0}を開ける", "{0} 열기", "Otwórz: {0}", "Открыть: {0}", "打开{0}", "Abrir {0}" },
            ["Equipamentos para"] = new[] { "{0} Gear", "Ausrüstung: {0}", "Equipo: {0}", "Équipement : {0}", "{0}の装備", "{0} 장비", "Ekwipunek: {0}", "Снаряжение: {0}", "{0}装备", "Equipamentos para {0}" },
        };
    }
}
