package com.paradoxbh.gameplannerserver.content.store;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.annotation.JsonInclude;

import com.paradoxbh.gameplannerserver.content.ContentKind;
import com.paradoxbh.gameplannerserver.content.ContentLocale;
import com.paradoxbh.gameplannerserver.content.Geometries;
import com.paradoxbh.gameplannerserver.content.model.ContentMeta;
import com.paradoxbh.gameplannerserver.content.model.ContentQuery;
import com.paradoxbh.gameplannerserver.content.model.Drop;
import com.paradoxbh.gameplannerserver.content.model.Occupant;
import com.paradoxbh.gameplannerserver.content.model.Reference;
import com.paradoxbh.gameplannerserver.content.model.SpawnCondition;
import com.paradoxbh.gameplannerserver.content.model.SpawnPointDocument;
import com.paradoxbh.gameplannerserver.content.store.ChildRows.Table;
import com.paradoxbh.gameplannerserver.query.FieldType;
import com.paradoxbh.gameplannerserver.query.QueryField;
import com.paradoxbh.gameplannerserver.query.QueryField.Membership;

@Component
public class SpawnPointHandler extends AbstractContentHandler<SpawnPointDocument, SpawnPointHandler.Parts> {

    private static final Table OCCUPANTS = Table.of("spawn_occupant", "spawn_ext_id");

    private static final Table CONDITIONS = Table.of("spawn_condition", "spawn_ext_id");

    /** A mesma tabela guarda os drops de entidade; aqui, só os de ponto de spawn. */
    private static final Table DROPS = new Table("drop_entry", "source_ext_id", Map.of("source_kind", "spawn_point"));

    /** Ocupantes, drops e condições de uma página de pontos, por ext_id. */
    record Parts(Map<String, List<Occupant>> occupants, Map<String, List<Drop>> drops,
                 Map<String, List<SpawnCondition>> conditions) {
    }

    /**
     * Ponto num mapa, compacto para desenhar muitos de uma vez. {@code iconMediaId} é o ícone de exibição do
     * ponto; {@code respawnDelayMinutes}, o do ponto ou, sem ele, o do primeiro ocupante que tem.
     * {@code conditions} só vem quando pedido: jogo com mapa cheio de marcador não paga por ele.
     */
    public record Marker(String extId, String name, String position, String location, String respawnMode,
                         Integer respawnDelayMinutes, String iconMediaId, List<MarkerOccupant> occupants,
                         List<String> events,
                         @JsonInclude(JsonInclude.Include.NON_EMPTY) List<SpawnCondition> conditions) {
    }

    /**
     * Ocupante com nome, ícone e categorias já resolvidos; nome e ícone nulos quando o alvo não está
     * cadastrado. {@code respawnDelayMinutes} é o da entidade. {@code level} é o nível do ocupante naquele
     * ponto; {@code contentLevel}, {@code rarityCode} e {@code events}, os do item ou entidade. {@code attributes}
     * traz só as chaves pedidas (o layout do filtro do mapa agrupa por elas).
     */
    public record MarkerOccupant(String kind, String extId, String name, String iconMediaId, BigDecimal chance,
                                 List<String> categories, Integer respawnDelayMinutes, Integer level,
                                 Integer contentLevel, String rarityCode, List<String> events,
                                 Map<String, Object> attributes) {
    }

    /** O que um ocupante aponta: tipo (nulo casa com qualquer um) e código. */
    private record TargetKey(String kind, String extId) {
    }

    /**
     * O conteúdo apontado, resolvido uma vez para todos os pontos em que ele aparece. {@code contentKind} é nulo
     * quando não há item nem entidade com o código.
     */
    private record Target(String name, String iconMediaId, List<String> categories, Integer respawnDelayMinutes,
                          String contentKind, Integer level, String rarityCode, List<String> events) {

        static final Target UNKNOWN = new Target(null, null, List.of(), null, null, null, null, List.of());
    }

    /** {@code truncated} diz se ficou ponto de fora por causa do limite. */
    public record Markers(List<Marker> content, long total, boolean truncated) {
    }

    private final ChildRows children;

    public SpawnPointHandler(JdbcClient jdbc, ContentTagsRepository tags, ChildRows children) {
        super(jdbc, tags);
        this.children = children;
    }

    @Override
    public ContentKind kind() {
        return ContentKind.SPAWN_POINT;
    }

    @Override
    public Class<SpawnPointDocument> documentType() {
        return SpawnPointDocument.class;
    }

    @Override
    protected List<String> specificColumns() {
        return List.of("map_ext_id", "location_ext_id", "position", "respawn_mode", "respawn_delay_minutes");
    }

    @Override
    protected List<Object> specificValues(SpawnPointDocument point) {
        return Arrays.asList(point.map(), point.location(), Geometries.toWkb(point.position()), point.respawnMode(),
                point.respawnDelayMinutes());
    }

    @Override
    protected String writeValue(String column, String param) {
        return column.equals("position") ? "ST_GeomFromEWKB(" + param + ")" : param;
    }

    @Override
    protected String readValue(String column) {
        return column.equals("position") ? "ST_AsEWKB(t.position) AS position" : super.readValue(column);
    }

    @Override
    protected SpawnPointDocument map(Map<String, Object> row, ContentTags tags, Parts parts, ContentMeta meta) {
        String id = Rows.string(row, "ext_id");
        return new SpawnPointDocument(
                id,
                Rows.string(row, "name"),
                Rows.string(row, "summary"),
                Rows.string(row, "description"),
                tags.media(),
                Rows.string(row, "map_ext_id"),
                Rows.string(row, "location_ext_id"),
                Geometries.fromWkb(row.get("position")),
                Rows.string(row, "respawn_mode"),
                Rows.integer(row, "respawn_delay_minutes"),
                parts.occupants().getOrDefault(id, List.of()),
                parts.drops().getOrDefault(id, List.of()),
                parts.conditions().getOrDefault(id, List.of()),
                tags.events(),
                meta);
    }

    /** Ponto de spawn tem eventos (clima, temporada) e imagens; não tem categorias nem atributos. */
    @Override
    public ContentTags tagsOf(SpawnPointDocument point) {
        return new ContentTags(List.of(), point.events(), Map.of(), point.media());
    }

    @Override
    protected Parts loadChildren(String gameId, List<String> extIds) {
        return new Parts(
                children.load(OCCUPANTS, gameId, extIds, SpawnPointHandler::occupant),
                children.load(DROPS, gameId, extIds, ChildMappers::drop),
                children.load(CONDITIONS, gameId, extIds, SpawnPointHandler::condition));
    }

    @Override
    protected void replaceChildren(String gameId, SpawnPointDocument point) {
        children.replace(OCCUPANTS, gameId, point.extId(),
                point.occupants().stream().map(SpawnPointHandler::occupantRow).toList());
        children.replace(DROPS, gameId, point.extId(), point.drops().stream().map(ChildMappers::dropRow).toList());
        children.replace(CONDITIONS, gameId, point.extId(),
                point.conditions().stream().map(SpawnPointHandler::conditionRow).toList());
    }

    @Override
    protected void deleteChildren(String gameId, String extId) {
        children.delete(OCCUPANTS, gameId, extId);
        children.delete(DROPS, gameId, extId);
        children.delete(CONDITIONS, gameId, extId);
    }

    /**
     * map é código; location também pega os pontos dentro da área do local; occupant e drops são
     * "tipo:id" ou "id"; yields também, e soma aos drops do ponto os das entidades que aparecem nele;
     * occupantCategory é a categoria de algum ocupante; position intersects recebe [minX, minY, maxX, maxY]
     * em coordenadas de jogo; condition é o tipo de uma condição e conditionTarget, o conteúdo que ela
     * cita; os condition&lt;Grandeza&gt; são faixas, ver {@link #RANGE_CONDITIONS}.
     */
    @Override
    protected List<QueryField> specificFields() {
        List<QueryField> fields = new ArrayList<>(List.of(
                QueryField.code("map", "Mapa", "map", "t.map_ext_id"),
                QueryField.has("location", "Local", FieldType.CODE, "location", inLocation()),
                QueryField.column("position", "Posição", FieldType.GEOMETRY, "t.position"),
                QueryField.column("respawnMode", "Modo de renascimento", FieldType.TEXT, "t.respawn_mode"),
                QueryField.column("respawnDelayMinutes", "Renascimento (min)", FieldType.NUMBER,
                        "t.respawn_delay_minutes"),
                childReference("occupant", "Ocupante", "spawn_occupant", "spawn_ext_id", null),
                childReference("drops", "Dropa", "drop_entry", "source_ext_id", "x.source_kind = 'spawn_point'"),
                QueryField.has("yields", "Rende", FieldType.REFERENCE, null, yields()),
                QueryField.has("occupantCategory", "Categoria do ocupante", FieldType.CODE, "category",
                        occupantCategory()),
                childCode("condition", "Condição", "condition", "spawn_condition", "spawn_ext_id", "type"),
                childReference("conditionTarget", "Alvo da condição", "spawn_condition", "spawn_ext_id", null),
                childReference("uses", "Usa o item", "spawn_condition", "spawn_ext_id", USES_ITEM)));
        for (String[] range : RANGE_CONDITIONS) {
            fields.add(conditionCovers(range[0], range[1], range[2]));
        }
        return List.copyOf(fields);
    }

    /** O item que se gasta no ponto para o ocupante aparecer: a pedra de invocação, a isca. Linha negada não conta. */
    private static final String USES_ITEM = "x.type IN ('summon_item', 'bait') AND COALESCE(x.negated, FALSE) = FALSE";

    /** Condições de faixa que viram filtro próprio: nome do campo, rótulo e tipo da condição. */
    private static final List<String[]> RANGE_CONDITIONS = List.of(
            new String[] {"conditionAltitude", "Altitude permitida", "altitude"},
            new String[] {"conditionDepth", "Profundidade permitida", "depth"},
            new String[] {"conditionDistance", "Distância do centro", "distance_from_center"},
            new String[] {"conditionLevel", "Nível permitido", "level"});

    /**
     * "Tem condição deste tipo cuja faixa permite o valor" — e não "permite o valor": ponto sem a
     * condição permite qualquer valor e mesmo assim não casa. Saber se algo nasceria de fato num
     * lugar é do avaliador no cliente, que tem o terceiro estado (desconhecido). Linha negada fica
     * de fora: ela diz onde não vale.
     */
    private static QueryField conditionCovers(String name, String label, String type) {
        return QueryField.covers(name, label, value ->
                "EXISTS (SELECT 1 FROM spawn_condition x WHERE x.game_id = t.game_id"
                        + " AND x.spawn_ext_id = t.ext_id AND x.type = '" + type + "'"
                        + " AND COALESCE(x.negated, FALSE) = FALSE"
                        + (value == null ? ""
                                : " AND (x.min_value IS NULL OR x.min_value <= " + value + ")"
                                        + " AND (x.max_value IS NULL OR x.max_value >= " + value + ")")
                        + ")");
    }

    /** O ponto rende o alvo: drop do próprio ponto ou drop de uma entidade que aparece nele. */
    private static Membership yields() {
        return match -> {
            String target = match.reference("d.target_kind", "d.target_ext_id");
            return "(EXISTS (SELECT 1 FROM drop_entry d WHERE d.game_id = t.game_id AND d.source_kind = 'spawn_point'"
                    + " AND d.source_ext_id = t.ext_id AND " + target + ")"
                    + " OR EXISTS (SELECT 1 FROM spawn_occupant o JOIN drop_entry d ON d.game_id = o.game_id"
                    + " AND d.source_kind = 'entity' AND d.source_ext_id = o.target_ext_id"
                    + " WHERE o.game_id = t.game_id AND o.spawn_ext_id = t.ext_id"
                    + " AND (o.target_kind IS NULL OR o.target_kind = 'entity') AND " + target + "))";
        };
    }

    /** Sem nome próprio, vale o nome de exibição de content_ref: o do primeiro ocupante cadastrado. */
    @Override
    protected String originalName() {
        return nameFrom("content_ref");
    }

    @Override
    protected String nameExpression() {
        return nameFrom(ContentLocale.ref());
    }

    /**
     * Pontos com posição num mapa, no formato compacto do desenho: sem página, até {@code limit},
     * com os mesmos filtros da listagem.
     */
    public Markers markers(String gameId, String mapId, ContentQuery query, int limit, boolean withConditions,
                           List<String> attributeKeys) {
        return compact(gameId, mapId, query, limit, true, withConditions, attributeKeys);
    }

    /**
     * As regras de um mapa: o mesmo formato compacto, mas sem exigir posição e já com as condições.
     * É o que o mundo procedural tem — regra por bioma, sem coordenada — e o que o avaliador do
     * cliente consome.
     */
    public Markers rules(String gameId, String mapId, ContentQuery query, int limit, List<String> attributeKeys) {
        return compact(gameId, mapId, query, limit, false, true, attributeKeys);
    }

    private Markers compact(String gameId, String mapId, ContentQuery query, int limit, boolean requirePosition,
                            boolean withConditions, List<String> attributeKeys) {
        Map<String, Object> params = new HashMap<>();
        String where = where(gameId, query, params) + " AND t.map_ext_id = :markerMap"
                + (requirePosition ? " AND t.position IS NOT NULL" : "");
        params.put("markerMap", mapId);

        long total = jdbc.sql("SELECT count(*) FROM spawn_point t" + where).params(params).query(Long.class).single();

        params.put("limit", limit);
        List<Map<String, Object>> rows = jdbc.sql("SELECT t.ext_id, "
                        + ContentLocale.translated(ContentKind.SPAWN_POINT, "name", "t.name")
                        + " AS name, ST_AsEWKB(t.position) AS position,"
                        + " t.location_ext_id, t.respawn_mode, t.respawn_delay_minutes,"
                        + " (SELECT c.icon_media_id FROM content_ref c WHERE c.game_id = t.game_id"
                        + " AND c.kind = 'spawn_point' AND c.ext_id = t.ext_id) AS icon_media_id"
                        + " FROM spawn_point t" + where
                        + " ORDER BY t.ext_id LIMIT :limit")
                .params(params)
                .query().listOfRows();
        if (rows.isEmpty()) {
            return new Markers(List.of(), total, false);
        }

        // Vetor, e não IN (...): um mapa cheio passa de milhares de pontos, e cada um viraria um parâmetro.
        String[] ids = rows.stream().map(row -> Rows.string(row, "ext_id")).toArray(String[]::new);

        Map<TargetKey, Target> targets = targets(gameId, ids);
        Map<TargetKey, Map<String, Object>> attributes = attributes(gameId, targets, attributeKeys);
        Map<String, List<MarkerOccupant>> occupants = new HashMap<>();
        jdbc.sql("""
                SELECT spawn_ext_id, target_kind, target_ext_id, chance, level
                FROM spawn_occupant
                WHERE game_id = :game AND spawn_ext_id = ANY(:ids)
                ORDER BY spawn_ext_id, ordinal
                """)
                .param("game", gameId).param("ids", ids)
                .query(rs -> {
                    TargetKey key = new TargetKey(rs.getString("target_kind"), rs.getString("target_ext_id"));
                    // Ocupante gravado entre as duas consultas: sai só com o código, como o que não está cadastrado.
                    Target target = targets.getOrDefault(key, Target.UNKNOWN);
                    occupants.computeIfAbsent(rs.getString("spawn_ext_id"), id -> new ArrayList<>())
                            .add(new MarkerOccupant(key.kind(), key.extId(), target.name(), target.iconMediaId(),
                                    rs.getBigDecimal("chance"), target.categories(), target.respawnDelayMinutes(),
                                    (Integer) rs.getObject("level"), target.level(), target.rarityCode(),
                                    target.events(), attributes.getOrDefault(key, Map.of())));
                });

        Map<String, List<SpawnCondition>> conditions = new HashMap<>();
        if (withConditions) {
            jdbc.sql("""
                    SELECT spawn_ext_id, type, value, target_kind, target_ext_id, min_value, max_value, negated
                    FROM spawn_condition
                    WHERE game_id = :game AND spawn_ext_id = ANY(:ids)
                    ORDER BY spawn_ext_id, ordinal
                    """)
                    .param("game", gameId).param("ids", ids)
                    .query(rs -> {
                        conditions.computeIfAbsent(rs.getString("spawn_ext_id"), key -> new ArrayList<>())
                                .add(new SpawnCondition(rs.getString("type"), rs.getString("value"),
                                        rs.getString("target_ext_id") == null ? null
                                                : new Reference(rs.getString("target_kind"),
                                                        rs.getString("target_ext_id")),
                                        rs.getBigDecimal("min_value"), rs.getBigDecimal("max_value"),
                                        (Boolean) rs.getObject("negated")));
                    });
        }

        Map<String, List<String>> events = new HashMap<>();
        jdbc.sql("""
                SELECT ext_id, event_ext_id FROM content_event
                WHERE game_id = :game AND kind = :kind AND ext_id = ANY(:ids)
                ORDER BY ext_id, event_ext_id
                """)
                .param("game", gameId).param("kind", kind().code()).param("ids", ids)
                .query(rs -> {
                    events.computeIfAbsent(rs.getString("ext_id"), key -> new ArrayList<>())
                            .add(rs.getString("event_ext_id"));
                });

        List<Marker> content = rows.stream().map(row -> {
            String id = Rows.string(row, "ext_id");
            List<MarkerOccupant> own = occupants.getOrDefault(id, List.of());
            Integer delay = Rows.integer(row, "respawn_delay_minutes");
            if (delay == null) {
                delay = own.stream().map(MarkerOccupant::respawnDelayMinutes).filter(Objects::nonNull).findFirst()
                        .orElse(null);
            }
            return new Marker(id, Rows.string(row, "name"), Geometries.fromWkb(row.get("position")),
                    Rows.string(row, "location_ext_id"), Rows.string(row, "respawn_mode"), delay,
                    Rows.string(row, "icon_media_id"), own, events.getOrDefault(id, List.of()),
                    conditions.getOrDefault(id, List.of()));
        }).toList();
        return new Markers(content, total, total > content.size());
    }

    /** Ligado ao local pelo código, ou com posição dentro da área dele (no mesmo mapa, quando os dois dizem). */
    private static Membership inLocation() {
        return match -> "(" + match.code("t.location_ext_id") + " OR EXISTS (SELECT 1 FROM location l"
                + " WHERE l.game_id = t.game_id AND " + match.code("l.ext_id")
                + " AND l.area IS NOT NULL AND t.position IS NOT NULL"
                + " AND (l.map_ext_id IS NULL OR t.map_ext_id IS NULL OR l.map_ext_id = t.map_ext_id)"
                + " AND ST_Within(t.position, l.area))"
                // Regra sem lugar fixo que vale em locais de uma categoria (location_category).
                + " OR EXISTS (SELECT 1 FROM spawn_condition sc JOIN content_category lc"
                + " ON lc.game_id = sc.game_id AND lc.kind = 'location' AND lc.category_ext_id = sc.target_ext_id"
                + " JOIN location l ON l.game_id = lc.game_id AND l.ext_id = lc.ext_id"
                + " WHERE sc.game_id = t.game_id AND sc.spawn_ext_id = t.ext_id"
                + " AND sc.type = 'location_category' AND sc.negated IS NOT TRUE AND " + match.code("lc.ext_id")
                + " AND (l.map_ext_id IS NULL OR t.map_ext_id IS NULL OR l.map_ext_id = t.map_ext_id)))";
    }

    /** Algum ocupante tem a categoria. Ocupante sem tipo casa com conteúdo de qualquer tipo. */
    private static Membership occupantCategory() {
        return match -> "EXISTS (SELECT 1 FROM spawn_occupant x JOIN content_category c ON c.game_id = x.game_id"
                + " AND c.ext_id = x.target_ext_id AND (x.target_kind IS NULL OR c.kind = x.target_kind)"
                + " WHERE x.game_id = t.game_id AND x.spawn_ext_id = t.ext_id AND " + match.code("c.category_ext_id")
                + ")";
    }

    private static Map<String, Object> occupantRow(Occupant occupant) {
        return ChildRows.row(
                "target_kind", occupant.target().kind(),
                "target_ext_id", occupant.target().extId(),
                "chance", occupant.chance(),
                "amount", occupant.amount(),
                "max_amount", occupant.maxAmount(),
                "level", occupant.level());
    }

    private static Occupant occupant(Map<String, Object> row) {
        return new Occupant(Rows.reference(row, "target_kind", "target_ext_id"), Rows.decimal(row, "chance"),
                Rows.decimal(row, "amount"), Rows.decimal(row, "max_amount"), Rows.integer(row, "level"));
    }

    private static Map<String, Object> conditionRow(SpawnCondition condition) {
        Reference target = condition.target();
        return ChildRows.row(
                "type", condition.type(),
                "value", condition.value(),
                "target_kind", target == null ? null : target.kind(),
                "target_ext_id", target == null ? null : target.extId(),
                "min_value", condition.min(),
                "max_value", condition.max(),
                "negated", condition.negated());
    }

    private static SpawnCondition condition(Map<String, Object> row) {
        return new SpawnCondition(Rows.string(row, "type"), Rows.string(row, "value"),
                Rows.reference(row, "target_kind", "target_ext_id"), Rows.decimal(row, "min_value"),
                Rows.decimal(row, "max_value"), Rows.bool(row, "negated"));
    }

    /**
     * Nome, ícone, categorias e o resto do que os ocupantes destes pontos apontam. O mesmo conteúdo se repete em
     * centenas de pontos: resolvido uma vez por conteúdo, e não por ocupante, que era quase todo o tempo da consulta.
     */
    private Map<TargetKey, Target> targets(String gameId, String[] spawnIds) {
        Map<TargetKey, Target> targets = new HashMap<>();
        jdbc.sql("""
                WITH o AS MATERIALIZED (
                    SELECT DISTINCT target_kind, target_ext_id FROM spawn_occupant
                    WHERE game_id = :game AND spawn_ext_id = ANY(:ids))
                SELECT o.target_kind, o.target_ext_id, r.name, r.icon_media_id,
                       ARRAY(SELECT cc.category_ext_id FROM content_category cc
                             LEFT JOIN category k ON k.game_id = cc.game_id AND k.ext_id = cc.category_ext_id
                             WHERE cc.game_id = :game AND cc.ext_id = o.target_ext_id
                               AND (o.target_kind IS NULL OR cc.kind = o.target_kind)
                             GROUP BY cc.category_ext_id
                             ORDER BY bool_or(coalesce(k.is_primary, false)) DESC, cc.category_ext_id) AS categories,
                       (SELECT e.respawn_delay_minutes FROM entity e
                         WHERE e.game_id = :game AND e.ext_id = o.target_ext_id
                           AND (o.target_kind IS NULL OR o.target_kind = 'entity')) AS respawn_delay_minutes,
                       d.kind AS content_kind, d.level AS content_level, d.rarity_code,
                       ARRAY(SELECT ce.event_ext_id FROM content_event ce
                             WHERE ce.game_id = :game AND ce.ext_id = o.target_ext_id AND ce.kind = d.kind
                             ORDER BY ce.event_ext_id) AS content_events
                FROM o
                LEFT JOIN LATERAL (
                    SELECT x.kind, x.level, x.rarity_code FROM (
                        SELECT 'item' AS kind, i.level, i.rarity_code FROM item i
                        WHERE i.game_id = :game AND i.ext_id = o.target_ext_id
                          AND (o.target_kind IS NULL OR o.target_kind = 'item')
                        UNION ALL
                        SELECT 'entity' AS kind, e.level, e.rarity_code FROM entity e
                        WHERE e.game_id = :game AND e.ext_id = o.target_ext_id
                          AND (o.target_kind IS NULL OR o.target_kind = 'entity')) x
                    ORDER BY x.kind
                    LIMIT 1) d ON true
                LEFT JOIN LATERAL (
                    SELECT c.name, c.icon_media_id FROM %s c
                    WHERE c.game_id = :game AND c.ext_id = o.target_ext_id
                      AND (o.target_kind IS NULL OR c.kind = o.target_kind)
                    ORDER BY c.kind
                    LIMIT 1) r ON true
                """.formatted(ContentLocale.ref()))
                .param("game", gameId).param("ids", spawnIds)
                .query(rs -> {
                    targets.put(new TargetKey(rs.getString("target_kind"), rs.getString("target_ext_id")),
                            new Target(rs.getString("name"), rs.getString("icon_media_id"),
                                    List.of((String[]) rs.getArray("categories").getArray()),
                                    (Integer) rs.getObject("respawn_delay_minutes"), rs.getString("content_kind"),
                                    (Integer) rs.getObject("content_level"), rs.getString("rarity_code"),
                                    List.of((String[]) rs.getArray("content_events").getArray())));
                });
        return targets;
    }

    /** Os atributos pedidos de cada conteúdo, do lado certo (item ou entidade), numa query para todos. */
    private Map<TargetKey, Map<String, Object>> attributes(String gameId, Map<TargetKey, Target> targets,
                                                           List<String> keys) {
        List<String> wanted = keys == null ? List.of()
                : keys.stream().filter(Objects::nonNull).map(String::strip).filter(key -> !key.isEmpty()).distinct()
                        .limit(20).toList();
        List<String> ids = targets.entrySet().stream().filter(entry -> entry.getValue().contentKind() != null)
                .map(entry -> entry.getKey().extId()).distinct().toList();
        if (wanted.isEmpty() || ids.isEmpty()) {
            return Map.of();
        }
        Map<TargetKey, Map<String, Object>> values = new HashMap<>();
        jdbc.sql("""
                SELECT kind, ext_id, key, value_num, value_text, value_bool FROM content_attribute
                WHERE game_id = :game AND key IN (:keys) AND ext_id = ANY(:ids) AND kind IN ('item', 'entity')
                """)
                .param("game", gameId).param("keys", wanted).param("ids", ids.toArray(String[]::new))
                .query(rs -> {
                    Object value = rs.getBigDecimal("value_num");
                    if (value == null) {
                        value = rs.getString("value_text");
                    }
                    if (value == null) {
                        value = rs.getObject("value_bool");
                    }
                    values.computeIfAbsent(new TargetKey(rs.getString("kind"), rs.getString("ext_id")),
                            key -> new HashMap<>()).put(rs.getString("key"), value);
                });
        Map<TargetKey, Map<String, Object>> byTarget = new HashMap<>();
        targets.forEach((key, target) -> {
            Map<String, Object> own = values.get(new TargetKey(target.contentKind(), key.extId()));
            if (own != null) {
                byTarget.put(key, own);
            }
        });
        return byTarget;
    }
}
