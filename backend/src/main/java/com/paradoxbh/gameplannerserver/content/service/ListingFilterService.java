package com.paradoxbh.gameplannerserver.content.service;

import static com.paradoxbh.gameplannerserver.content.ContentKind.CATEGORY;
import static com.paradoxbh.gameplannerserver.content.ContentKind.COLLECTION;
import static com.paradoxbh.gameplannerserver.content.ContentKind.COLLECTION_GROUP;
import static com.paradoxbh.gameplannerserver.content.ContentKind.ENTITY;
import static com.paradoxbh.gameplannerserver.content.ContentKind.EVENT;
import static com.paradoxbh.gameplannerserver.content.ContentKind.ITEM;
import static com.paradoxbh.gameplannerserver.content.ContentKind.LOCATION;
import static com.paradoxbh.gameplannerserver.content.ContentKind.MAP;
import static com.paradoxbh.gameplannerserver.content.ContentKind.RECIPE;
import static com.paradoxbh.gameplannerserver.content.ContentKind.REDEMPTION_CODE;
import static com.paradoxbh.gameplannerserver.content.ContentKind.SHOP;
import static com.paradoxbh.gameplannerserver.content.ContentKind.SHOP_CATEGORY;
import static com.paradoxbh.gameplannerserver.content.ContentKind.SHORTCUT;
import static com.paradoxbh.gameplannerserver.content.ContentKind.SPAWN_POINT;
import static com.paradoxbh.gameplannerserver.query.QueryJson.and;
import static com.paradoxbh.gameplannerserver.query.QueryJson.or;
import static com.paradoxbh.gameplannerserver.query.QueryJson.rule;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import com.paradoxbh.gameplannerserver.common.ApiException;
import com.paradoxbh.gameplannerserver.content.ContentKind;
import com.paradoxbh.gameplannerserver.content.ContentLocale;
import com.paradoxbh.gameplannerserver.content.ContentLocale.Term;
import com.paradoxbh.gameplannerserver.content.store.ContentHandler;
import com.paradoxbh.gameplannerserver.content.store.TermTranslations;
import com.paradoxbh.gameplannerserver.identity.repo.GameRarityRepository;
import com.paradoxbh.gameplannerserver.identity.service.GameAccess;
import com.paradoxbh.gameplannerserver.query.ListingFilter;
import com.paradoxbh.gameplannerserver.query.ListingFilter.Display;
import com.paradoxbh.gameplannerserver.query.ListingFilter.Option;
import com.paradoxbh.gameplannerserver.query.ListingSchema;
import com.paradoxbh.gameplannerserver.query.Operator;
import com.paradoxbh.gameplannerserver.query.QueryBuilder;
import com.paradoxbh.gameplannerserver.query.QueryField;
import com.paradoxbh.gameplannerserver.query.QueryJson;

/**
 * Filtros de tela de cada listagem: a busca e os seletores que o front desenha acima da lista, com
 * o QueryJson de cada opção. Filtro ou opção nova se acrescenta aqui, e o front passa a mostrá-la
 * sem mudança. Opções que são dados do jogo (categorias, raridades, bancadas, tipos de evento e de local) são
 * lidas a cada pedido: cadastrar uma categoria já a põe no filtro.
 *
 * Na subida, cada filtro é conferido contra os campos do QueryBuilder do tipo: campo que não
 * existe ou opção com QueryJson inválido impede a aplicação de subir.
 */
@Service
public class ListingFilterService {

    /** Valor da opção "Sem bancada" na URL da listagem; não é código de entidade. */
    private static final String NO_STATION = "none";

    private static final List<String> SEARCH_FIELDS = List.of("name", "extId");

    /** O campo que o filtro global de eventos ativos usa. */
    private static final String EVENT_FIELD = "event";

    private static final Map<ContentKind, String> PLACEHOLDERS = new EnumMap<>(Map.ofEntries(
            Map.entry(ITEM, "Pesquisar itens..."),
            Map.entry(ENTITY, "Pesquisar entidades..."),
            Map.entry(CATEGORY, "Pesquisar categorias..."),
            Map.entry(EVENT, "Pesquisar eventos..."),
            Map.entry(RECIPE, "Pesquisar receitas pelo nome ou pelo produto..."),
            Map.entry(SHOP, "Pesquisar lojas..."),
            Map.entry(SHOP_CATEGORY, "Pesquisar categorias de loja..."),
            Map.entry(MAP, "Pesquisar mapas..."),
            Map.entry(LOCATION, "Pesquisar locais..."),
            Map.entry(SPAWN_POINT, "Pesquisar pontos de spawn..."),
            Map.entry(COLLECTION, "Pesquisar conjuntos..."),
            Map.entry(COLLECTION_GROUP, "Pesquisar grupos..."),
            Map.entry(REDEMPTION_CODE, "Pesquisar códigos..."),
            Map.entry(SHORTCUT, "Pesquisar atalhos...")));

    /** Rótulos dos tipos de evento conhecidos; tipo novo aparece com o próprio código. */
    private static final Map<String, String> EVENT_TYPES = Map.of(
            "clima", "Clima",
            "season", "Temporada",
            "mapa", "Mapa",
            "event", "Evento");

    /** Rótulos dos tipos de local conhecidos, na ordem do filtro; tipo novo aparece com o próprio código, no fim. */
    private static final Map<String, String> LOCATION_TYPES = new LinkedHashMap<>();

    static {
        LOCATION_TYPES.put("structure", "Estruturas");
        LOCATION_TYPES.put("dungeon", "Masmorras");
        LOCATION_TYPES.put("cave", "Cavernas");
        LOCATION_TYPES.put("poi", "Pontos de interesse");
        LOCATION_TYPES.put("zone", "Zonas");
        LOCATION_TYPES.put("region", "Regiões");
        LOCATION_TYPES.put("biome", "Biomas");
        LOCATION_TYPES.put("location", "Localizações");
        LOCATION_TYPES.put("spawner", "Geradores");
    }

    /** O filtro e, quando as opções são dados do jogo, como lê-las. Sem {@code load}, as opções são fixas. */
    private record Spec(ListingFilter filter, Function<String, List<Option>> load) {

        ListingFilter build(String gameId) {
            return load == null ? filter : filter.withOptions(load.apply(gameId));
        }
    }

    private final GameAccess access;
    private final JdbcClient jdbc;
    private final TermTranslations terms;
    private final ReferenceService references;
    private final GameRarityRepository rarities;
    private final Map<ContentKind, ContentHandler<?>> handlers = new EnumMap<>(ContentKind.class);
    private final Map<ContentKind, List<Spec>> specs = new EnumMap<>(ContentKind.class);

    public ListingFilterService(GameAccess access, JdbcClient jdbc, TermTranslations terms, ReferenceService references,
                                GameRarityRepository rarities, List<ContentHandler<?>> handlers) {
        this.access = access;
        this.jdbc = jdbc;
        this.terms = terms;
        this.references = references;
        this.rarities = rarities;
        handlers.forEach(handler -> this.handlers.put(handler.kind(), handler));

        specs.put(ITEM, List.of(
                primaryCategories(ITEM),
                subCategories(ITEM),
                fixed(new ListingFilter("status", "Status", Display.SELECT, "trade", null, null, null, null, List.of(
                        Option.of("buyable", "Compráveis", and(rule("buyable", "equal", true))),
                        Option.of("sellable", "Vendíveis", and(rule("sellable", "equal", true))),
                        Option.of("traded", "Comercializados",
                                or(rule("buyable", "equal", true), rule("sellable", "equal", true))),
                        Option.of("untraded", "Não comercializados",
                                and(rule("buyable", "equal", false), rule("sellable", "equal", false)))))),
                rarity(),
                attributes(ITEM)));
        specs.put(ENTITY, List.of(
                primaryCategories(ENTITY),
                subCategories(ENTITY),
                rarity(),
                attributes(ENTITY)));
        // Categoria "both" vale para item e para entidade.
        specs.put(CATEGORY, List.of(
                fixed(new ListingFilter("appliesTo", "Agrupa", Display.SELECT, null, "Tudo", null, null, null, List.of(
                        Option.of("item", "Itens", and(rule("appliesTo", "in", List.of("item", "both")))),
                        Option.of("entity", "Entidades", and(rule("appliesTo", "in", List.of("entity", "both")))),
                        Option.of("location", "Locais", and(rule("appliesTo", "equal", "location")))))),
                fixed(new ListingFilter("primary", "Nível", Display.SELECT, null, "Todas", null, null, null, List.of(
                        Option.of("primary", "Principais", and(rule("primary", "equal", true))),
                        Option.of("sub", "Sub-categorias", and(rule("primary", "equal", false))))))));
        // Melhoria: a receita sobe um item de nível (a espada nível 1 vira a nível 2); por padrão aparecem todas.
        specs.put(RECIPE, List.of(
                new Spec(new ListingFilter("station", "Bancada", Display.SELECT, "station", "Todas as bancadas", "station",
                        null, null, List.of()), this::stations),
                fixed(new ListingFilter("type", "Tipo", Display.SELECT, null, "Todas", null, null, null, List.of(
                        Option.of("craft", "Fabricações", and(rule("type", "equal", "craft"))),
                        Option.of("upgrade", "Melhorias", and(rule("type", "equal", "upgrade"))))))));
        specs.put(EVENT, List.of(
                new Spec(new ListingFilter("type", "Tipo", Display.TABS, null, "Todos", "type", null, null, List.of()),
                        this::eventTypes)));
        specs.put(LOCATION, List.of(
                new Spec(new ListingFilter("type", "Tipo", Display.SELECT, null, "Todos", "type", null, null, List.of()),
                        this::locationTypes),
                new Spec(new ListingFilter("parent", "Dentro de", Display.SELECT, null, "Todos", "parent", null, null,
                        List.of()), this::locationParents)));
        specs.put(REDEMPTION_CODE, List.of(
                fixed(new ListingFilter("active", "Validade", Display.SWITCH, null, null, null, "true", null, List.of(
                        Option.of("true", "Ocultar expirados", and(rule("active", "equal", true))))))));

        this.handlers.forEach(this::validateSearch);
        specs.forEach((kind, list) -> list.forEach(spec -> validate(kind, spec)));
    }

    /**
     * A barra da listagem do recurso. Filtro sem opções vem assim mesmo: o front não o desenha, mas
     * ainda aplica um valor que chegue pela URL.
     */
    public ListingSchema schema(String gameId, String resource) {
        access.requireReadable(gameId);
        ContentKind kind = ContentKind.fromPath(resource)
                .orElseThrow(() -> ApiException.notFound("Recurso \"" + resource + "\""));
        boolean activeEvents = handlers.get(kind).queryBuilder().fields().stream()
                .anyMatch(field -> field.name().equals(EVENT_FIELD));
        return new ListingSchema(new ListingSchema.Search(PLACEHOLDERS.get(kind), SEARCH_FIELDS), activeEvents,
                specs.getOrDefault(kind, List.of()).stream().map(spec -> spec.build(gameId)).toList());
    }

    private static Spec fixed(ListingFilter filter) {
        return new Spec(filter, null);
    }

    /**
     * Categorias principais que o tipo usa, incluindo as de ambos, pelo nome, com quantos registros
     * cada uma tem. Escolher uma traz o que a tem, em qualquer posição.
     */
    private Spec primaryCategories(ContentKind kind) {
        return new Spec(new ListingFilter("category", "Categoria", Display.SELECT, null, null, "category", null, null,
                List.of()),
                gameId -> jdbc.sql("""
                        SELECT c.ext_id, r.name, r.icon_media_id, u.total
                        FROM category c
                        JOIN %s r ON r.game_id = c.game_id AND r.kind = 'category' AND r.ext_id = c.ext_id
                        JOIN (SELECT category_ext_id, count(DISTINCT ext_id) AS total FROM content_category
                              WHERE game_id = :game AND kind = :kind GROUP BY category_ext_id) u
                          ON u.category_ext_id = c.ext_id
                        WHERE c.game_id = :game AND c.is_primary AND c.applies_to IN (:kind, 'both')
                        ORDER BY r.name, c.ext_id
                        """.formatted(ContentLocale.ref()))
                        .param("game", gameId).param("kind", kind.code())
                        .query((rs, rowNum) -> new Option(rs.getString("ext_id"),
                                labelOr(rs.getString("name"), rs.getString("ext_id")), rs.getString("icon_media_id"),
                                rs.getLong("total"), null, null, null))
                        .list());
    }

    /**
     * Sub-categorias: as categorias que o tipo usa, cadastradas ou não (sem cadastro, aparecem pelo
     * código), cada uma com as principais junto das quais aparece. Escolhida a Categoria, o front
     * mostra só as que estão dentro dela. Principal só entra quando aparece junto de outra principal,
     * como pássaro dentro de ração.
     */
    private Spec subCategories(ContentKind kind) {
        return new Spec(new ListingFilter("subCategory", "Sub-categoria", Display.MULTI, null, null, "category", null,
                "category", List.of()),
                gameId -> jdbc.sql("""
                        WITH used AS (
                            SELECT DISTINCT category_ext_id AS ext_id FROM content_category
                            WHERE game_id = :game AND kind = :kind)
                        SELECT used.ext_id, r.name, r.icon_media_id, coalesce(c.is_primary, false) AS is_primary,
                               ARRAY(SELECT DISTINCT p.category_ext_id
                                     FROM content_category s
                                     JOIN content_category p ON p.game_id = s.game_id AND p.kind = s.kind
                                                            AND p.ext_id = s.ext_id
                                                            AND p.category_ext_id <> s.category_ext_id
                                     JOIN category pc ON pc.game_id = p.game_id AND pc.ext_id = p.category_ext_id
                                                     AND pc.is_primary
                                     WHERE s.game_id = :game AND s.kind = :kind AND s.category_ext_id = used.ext_id
                                     ORDER BY 1) AS parents
                        FROM used
                        LEFT JOIN category c ON c.game_id = :game AND c.ext_id = used.ext_id
                        LEFT JOIN %s r ON r.game_id = :game AND r.kind = 'category' AND r.ext_id = used.ext_id
                        WHERE c.ext_id IS NULL OR c.applies_to IN (:kind, 'both')
                        ORDER BY coalesce(r.name, used.ext_id), used.ext_id
                        """.formatted(ContentLocale.ref()))
                        .param("game", gameId).param("kind", kind.code())
                        .query((rs, rowNum) -> {
                            List<String> parents = List.of((String[]) rs.getArray("parents").getArray());
                            if (rs.getBoolean("is_primary") && parents.isEmpty()) {
                                return null;
                            }
                            return new Option(rs.getString("ext_id"),
                                    labelOr(rs.getString("name"), rs.getString("ext_id")), rs.getString("icon_media_id"),
                                    null, null, null, parents);
                        })
                        .list().stream()
                        .filter(Objects::nonNull)
                        .toList());
    }

    /**
     * Atributos que o tipo tem no jogo, com quantos registros têm cada um. Rótulo, grupo e unidade
     * vêm da definição (sem ela, o código); numérico quando a definição diz ou, sem ela, quando todo
     * valor gravado é número. Ordenados pelo grupo e pela ordem da definição, como no detalhe.
     */
    private Spec attributes(ContentKind kind) {
        return new Spec(new ListingFilter("attr", "Atributo", Display.ATTRIBUTE, "attribute", null, "attribute", null,
                null, List.of()),
                gameId -> {
                    Map<String, String> labels = terms.of(gameId, Term.ATTRIBUTE);
                    Map<String, String> groups = terms.of(gameId, Term.ATTRIBUTE_GROUP);
                    return jdbc.sql("""
                        SELECT a.key, count(*) AS total, bool_and(a.value_num IS NOT NULL) AS all_numbers,
                               max(d.label) AS label, max(d.group_label) AS group_label, max(d.unit) AS unit,
                               max(d.data_type) AS data_type, min(d.ordinal) AS ordinal
                        FROM content_attribute a
                        LEFT JOIN attribute_definition d ON d.game_id = a.game_id AND d.key = a.key
                        WHERE a.game_id = :game AND a.kind = :kind
                        GROUP BY a.key
                        ORDER BY max(d.group_label) NULLS LAST, min(d.ordinal) NULLS LAST,
                                 coalesce(max(d.label), a.key), a.key
                        """)
                        .param("game", gameId).param("kind", kind.code())
                        .query((rs, rowNum) -> {
                            String type = rs.getString("data_type");
                            boolean numeric = type == null ? rs.getBoolean("all_numbers") : type.equals("number");
                            return new Option(rs.getString("key"), labelOr(
                                    labels.getOrDefault(rs.getString("key"), rs.getString("label")), rs.getString("key")),
                                    null, rs.getLong("total"), null, null, null,
                                    new ListingFilter.AttributeInfo(groupLabel(rs.getString("group_label"), groups), rs.getString("unit"),
                                            numeric));
                        })
                        .list();
                });
    }

    private static String groupLabel(String group, Map<String, String> translated) {
        return group == null ? null : translated.getOrDefault(group, group);
    }

    private Spec rarity() {
        return new Spec(new ListingFilter("rarity", "Raridade", Display.SELECT, null, null, "rarity", null, null,
                List.of()),
                gameId -> {
                    Map<String, String> names = terms.of(gameId, Term.RARITY);
                    return rarities.findByGameIdOrderByOrdinal(gameId).stream()
                            .map(rarity -> Option.of(rarity.getCode(),
                                    names.getOrDefault(rarity.getCode(), rarity.getName())))
                            .toList();
                });
    }

    /**
     * Bancadas citadas por receitas, com quantas receitas cada uma tem, e no fim as receitas que
     * não pedem bancada nenhuma — feitas à mão. Essa última opção leva a própria consulta, porque
     * não é o código de uma bancada; fica de fora quando toda receita do jogo tem bancada.
     */
    private List<Option> stations(String gameId) {
        List<Option> options = new ArrayList<>(references.recipeStations(gameId).stream()
                .map(station -> new Option(station.extId(), labelOr(station.name(), station.extId()),
                        station.iconMediaId(), station.recipeCount(), null, null, null))
                .toList());
        Long loose = jdbc.sql("""
                SELECT count(*) FROM recipe r
                WHERE r.game_id = :game
                  AND NOT EXISTS (SELECT 1 FROM recipe_station s
                                  WHERE s.game_id = r.game_id AND s.recipe_ext_id = r.ext_id)
                """)
                .param("game", gameId)
                .query(Long.class)
                .single();
        if (loose != null && loose > 0) {
            options.add(new Option(NO_STATION, "Sem bancada", null, loose, and(rule("station", "is_null")), null,
                    null));
        }
        return options;
    }

    /** Tipos de evento em uso no jogo, pelo rótulo. */
    private List<Option> eventTypes(String gameId) {
        return jdbc.sql("SELECT event_type, count(*) AS total FROM game_event WHERE game_id = :game GROUP BY event_type")
                .param("game", gameId)
                .query((rs, rowNum) -> {
                    String type = rs.getString("event_type");
                    return new Option(type, EVENT_TYPES.getOrDefault(type, type), null, rs.getLong("total"), null, null,
                            null);
                })
                .list().stream()
                .sorted(Comparator.comparing(Option::label))
                .toList();
    }

    /** Tipos de local em uso no jogo, na ordem de LOCATION_TYPES. Local sem tipo não entra em nenhum. */
    private List<Option> locationTypes(String gameId) {
        List<String> order = List.copyOf(LOCATION_TYPES.keySet());
        return jdbc.sql("""
                SELECT location_type, count(*) AS total FROM location
                WHERE game_id = :game AND location_type IS NOT NULL GROUP BY location_type
                """)
                .param("game", gameId)
                .query((rs, rowNum) -> {
                    String type = rs.getString("location_type");
                    return new Option(type, LOCATION_TYPES.getOrDefault(type, type), null, rs.getLong("total"), null,
                            null, null);
                })
                .list().stream()
                .sorted(Comparator.comparingInt((Option option) -> order.contains(option.value())
                        ? order.indexOf(option.value()) : order.size()).thenComparing(Option::label))
                .toList();
    }

    /** Locais que têm outros diretamente dentro, pelo nome, com quantos. */
    private List<Option> locationParents(String gameId) {
        return jdbc.sql("""
                SELECT l.parent_ext_id, r.name, r.icon_media_id, count(*) AS total
                FROM location l
                LEFT JOIN %s r ON r.game_id = l.game_id AND r.kind = 'location' AND r.ext_id = l.parent_ext_id
                WHERE l.game_id = :game AND l.parent_ext_id IS NOT NULL
                GROUP BY l.parent_ext_id, r.name, r.icon_media_id
                ORDER BY coalesce(r.name, l.parent_ext_id), l.parent_ext_id
                """.formatted(ContentLocale.ref()))
                .param("game", gameId)
                .query((rs, rowNum) -> new Option(rs.getString("parent_ext_id"),
                        labelOr(rs.getString("name"), rs.getString("parent_ext_id")), rs.getString("icon_media_id"),
                        rs.getLong("total"), null, null, null))
                .list();
    }

    private static String labelOr(String label, String code) {
        return label == null || label.isBlank() ? code : label;
    }

    private void validateSearch(ContentKind kind, ContentHandler<?> handler) {
        List<String> names = handler.queryBuilder().fields().stream().map(QueryField.Info::name).toList();
        if (!names.containsAll(SEARCH_FIELDS) || !PLACEHOLDERS.containsKey(kind)) {
            throw new IllegalStateException(kind.path() + ": busca sem campo " + SEARCH_FIELDS + " ou sem placeholder");
        }
    }

    private void validate(ContentKind kind, Spec spec) {
        ListingFilter filter = spec.filter();
        String where = kind.path() + "." + filter.key();
        ContentHandler<?> handler = handlers.get(kind);
        if (handler == null) {
            throw new IllegalStateException(where + ": não há listagem de " + kind.path());
        }
        QueryBuilder builder = handler.queryBuilder();
        boolean multi = filter.display() == Display.MULTI;

        if (filter.field() != null) {
            QueryField.Info field = builder.fields().stream()
                    .filter(info -> info.name().equals(filter.field()))
                    .findFirst()
                    .orElseThrow(() -> new IllegalStateException(where + ": campo " + filter.field() + " não existe"));
            if (!field.operators().contains(Operator.EQUAL)
                    || (multi && !field.operators().contains(Operator.NOT_EQUAL))) {
                throw new IllegalStateException(where + ": campo " + filter.field() + " não aceita equal"
                        + (multi ? " e not_equal" : ""));
            }
        } else if (spec.load() != null) {
            throw new IllegalStateException(where + ": opções lidas do jogo precisam de field");
        }
        if (filter.dependsOn() != null && specs.get(kind).stream()
                .noneMatch(other -> other.filter().key().equals(filter.dependsOn()))) {
            throw new IllegalStateException(where + ": dependsOn " + filter.dependsOn() + " não é filtro da listagem");
        }
        if (filter.display() == Display.SWITCH && filter.options().size() != 1) {
            throw new IllegalStateException(where + ": switch tem uma opção só");
        }
        for (Option option : filter.options()) {
            if (filter.field() == null && (option.query() == null || (multi && option.exclude() == null))) {
                throw new IllegalStateException(where + ": opção " + option.value() + " sem field precisa de query"
                        + (multi ? " e exclude" : ""));
            }
            check(builder, option.query(), where);
            check(builder, option.exclude(), where);
        }
    }

    private static void check(QueryBuilder builder, QueryJson query, String where) {
        if (query == null) {
            return;
        }
        try {
            builder.where(query, new HashMap<>());
        } catch (ApiException ex) {
            throw new IllegalStateException(where + ": " + ex.getMessage(), ex);
        }
    }
}
