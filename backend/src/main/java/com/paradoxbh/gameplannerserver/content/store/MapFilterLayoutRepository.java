package com.paradoxbh.gameplannerserver.content.store;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.paradoxbh.gameplannerserver.content.ContentLocale.Term;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Layouts do filtro do mapa, um por escopo: {@code default} (o do jogo) ou o ext id de um mapa. A árvore
 * vai e volta inteira como JSON; quem a interpreta é o cliente.
 */
@Repository
public class MapFilterLayoutRepository {

    public static final String DEFAULT_SCOPE = "default";
    private static final TypeReference<List<LayoutNode>> NODES = new TypeReference<>() {
    };

    /** Um nó da árvore: seção (sem {@code match}) ou grupo; o filho só é testado se o pai aceitou. */
    public record LayoutNode(String id, String label, String iconMediaId, Boolean defaultVisible, LayoutMatch match,
                             List<LayoutNode> children) {
    }

    /** O que entra no grupo: casa todas as regras, ou foi incluído à mão; excluído à mão nunca entra. */
    public record LayoutMatch(List<LayoutRule> rules, List<LayoutRef> include, List<LayoutRef> exclude) {
    }

    /** category, rarity, event e kind usam {@code values}; level, faixa; attribute, {@code key} e valores ou faixa. */
    public record LayoutRule(String type, String key, List<String> values, BigDecimal min, BigDecimal max) {
    }

    public record LayoutRef(String kind, String extId) {
    }

    public record MapFilterLayout(String scope, List<LayoutNode> nodes, String updatedBy, Instant updatedAt) {
    }

    private final JdbcClient jdbc;
    private final JsonMapper json;

    private final TermTranslations terms;

    public MapFilterLayoutRepository(JdbcClient jdbc, JsonMapper json, TermTranslations terms) {
        this.jdbc = jdbc;
        this.terms = terms;
        this.json = json;
    }

    public List<MapFilterLayout> list(String gameId) {
        Map<String, String> labels = terms.of(gameId, Term.MAP_FILTER);
        return jdbc.sql("""
                SELECT l.scope, l.tree::text AS tree, l.updated_at,
                       coalesce(nullif(u.display_name, ''), 'Usuário') AS updated_by
                FROM map_filter_layout l LEFT JOIN app_user u ON u.username = l.updated_by
                WHERE l.game_id = :game ORDER BY l.scope = 'default' DESC, l.scope
                """)
                .param("game", gameId)
                .query((rs, rowNum) -> new MapFilterLayout(rs.getString("scope"),
                        translated(json.readValue(rs.getString("tree"), NODES), labels), rs.getString("updated_by"),
                        rs.getObject("updated_at", OffsetDateTime.class).toInstant()))
                .list();
    }

    private static List<LayoutNode> translated(List<LayoutNode> nodes, Map<String, String> labels) {
        if (labels.isEmpty() || nodes == null) {
            return nodes;
        }
        return nodes.stream().map(node -> new LayoutNode(node.id(), labels.getOrDefault(node.label(), node.label()),
                node.iconMediaId(), node.defaultVisible(), node.match(), translated(node.children(), labels))).toList();
    }

    public Optional<MapFilterLayout> find(String gameId, String scope) {
        return list(gameId).stream().filter(layout -> layout.scope().equals(scope)).findFirst();
    }

    public void upsert(String gameId, String scope, List<LayoutNode> nodes, String actor) {
        jdbc.sql("""
                INSERT INTO map_filter_layout (game_id, scope, tree, updated_by, updated_at)
                VALUES (:game, :scope, CAST(:tree AS jsonb), :actor, now())
                ON CONFLICT (game_id, scope) DO UPDATE
                   SET tree = excluded.tree, updated_by = excluded.updated_by, updated_at = excluded.updated_at
                """)
                .param("game", gameId).param("scope", scope).param("tree", json.writeValueAsString(nodes))
                .param("actor", actor)
                .update();
    }

    public boolean delete(String gameId, String scope) {
        return jdbc.sql("DELETE FROM map_filter_layout WHERE game_id = :game AND scope = :scope")
                .param("game", gameId).param("scope", scope)
                .update() > 0;
    }
}
