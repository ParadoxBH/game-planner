package com.paradoxbh.gameplannerserver.content.web;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.paradoxbh.gameplannerserver.common.ApiException;
import com.paradoxbh.gameplannerserver.content.ExtIds;
import com.paradoxbh.gameplannerserver.content.store.MapFilterLayoutRepository;
import com.paradoxbh.gameplannerserver.content.store.MapFilterLayoutRepository.LayoutMatch;
import com.paradoxbh.gameplannerserver.content.store.MapFilterLayoutRepository.LayoutNode;
import com.paradoxbh.gameplannerserver.content.store.MapFilterLayoutRepository.LayoutRef;
import com.paradoxbh.gameplannerserver.content.store.MapFilterLayoutRepository.LayoutRule;
import com.paradoxbh.gameplannerserver.content.store.MapFilterLayoutRepository.MapFilterLayout;
import com.paradoxbh.gameplannerserver.identity.service.GameAccess;
import com.paradoxbh.gameplannerserver.identity.service.CurrentUser;

/**
 * Layout do filtro do mapa: a árvore de seções e grupos que substitui o filtro automático (categoria →
 * ocupantes). {@code default} vale para todo mapa do jogo; um mapa pode ter o próprio. Quem lê o jogo lê o
 * layout; só moderador grava, porque muda o mapa de todo mundo.
 */
@RestController
@RequestMapping("/api/v1/games/{gameId}/map-layouts")
public class MapFilterLayoutController {

    private static final int MAX_DEPTH = 6;
    private static final int MAX_NODES = 1000;
    private static final int MAX_LABEL = 80;
    private static final Set<String> VALUE_RULES = Set.of("category", "rarity", "event", "kind");
    private static final Set<String> KINDS = Set.of("item", "entity");

    private final MapFilterLayoutRepository layouts;
    private final GameAccess access;
    private final CurrentUser currentUser;

    public MapFilterLayoutController(MapFilterLayoutRepository layouts, GameAccess access, CurrentUser currentUser) {
        this.layouts = layouts;
        this.access = access;
        this.currentUser = currentUser;
    }

    public record LayoutRequest(List<LayoutNode> nodes) {
    }

    @GetMapping
    public List<MapFilterLayout> list(@PathVariable String gameId) {
        access.requireReadable(gameId);
        return layouts.list(gameId);
    }

    @GetMapping("/{scope}")
    public MapFilterLayout get(@PathVariable String gameId, @PathVariable String scope) {
        access.requireReadable(gameId);
        return layouts.find(gameId, scope(scope)).orElseThrow(() -> ApiException.notFound("Layout \"" + scope + "\""));
    }

    @PutMapping("/{scope}")
    public MapFilterLayout put(@PathVariable String gameId, @PathVariable String scope,
                               @RequestBody LayoutRequest request) {
        access.requireModerator(gameId);
        String validScope = scope(scope);
        if (request == null || request.nodes() == null) {
            throw ApiException.badRequest("nodes é obrigatório");
        }
        Counter counter = new Counter();
        List<LayoutNode> nodes = nodes(request.nodes(), "nodes", 1, counter);
        layouts.upsert(gameId, validScope, nodes, currentUser.requireWriter().getUsername());
        return layouts.find(gameId, validScope).orElseThrow();
    }

    @DeleteMapping("/{scope}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String gameId, @PathVariable String scope) {
        access.requireModerator(gameId);
        if (!layouts.delete(gameId, scope(scope))) {
            throw ApiException.notFound("Layout \"" + scope + "\"");
        }
    }

    private static String scope(String scope) {
        return MapFilterLayoutRepository.DEFAULT_SCOPE.equals(scope) ? scope : ExtIds.require(scope, "scope");
    }

    /** Ids únicos na árvore inteira e o total de nós, para recusar árvore grande demais. */
    private static final class Counter {
        final Set<String> ids = new HashSet<>();
        int total;
    }

    private static List<LayoutNode> nodes(List<LayoutNode> nodes, String path, int depth, Counter counter) {
        if (nodes == null) {
            return List.of();
        }
        if (!nodes.isEmpty() && depth > MAX_DEPTH) {
            throw ApiException.badRequest(path + ": no máximo " + MAX_DEPTH + " níveis");
        }
        List<LayoutNode> result = new ArrayList<>(nodes.size());
        for (int i = 0; i < nodes.size(); i++) {
            result.add(node(nodes.get(i), path + "[" + i + "]", depth, counter));
        }
        return result;
    }

    private static LayoutNode node(LayoutNode node, String path, int depth, Counter counter) {
        if (node == null) {
            throw ApiException.badRequest(path + " não pode ser nulo");
        }
        if (++counter.total > MAX_NODES) {
            throw ApiException.badRequest("No máximo " + MAX_NODES + " nós");
        }
        String id = text(node.id());
        if (id == null || id.length() > 64) {
            throw ApiException.badRequest(path + ".id é obrigatório (até 64 caracteres)");
        }
        if (!counter.ids.add(id)) {
            throw ApiException.badRequest(path + ".id \"" + id + "\" repetido");
        }
        String label = text(node.label());
        if (label == null || label.length() > MAX_LABEL) {
            throw ApiException.badRequest(path + ".label é obrigatório (até " + MAX_LABEL + " caracteres)");
        }
        String icon = text(node.iconMediaId());
        if (icon != null && icon.length() > 128) {
            throw ApiException.badRequest(path + ".iconMediaId inválido");
        }
        // Começar ligado é o normal; só o false é guardado.
        Boolean visible = Boolean.FALSE.equals(node.defaultVisible()) ? Boolean.FALSE : null;
        return new LayoutNode(id, label, icon, visible, match(node.match(), path + ".match"),
                nodes(node.children(), path + ".children", depth + 1, counter));
    }

    private static LayoutMatch match(LayoutMatch match, String path) {
        if (match == null) {
            return null;
        }
        List<LayoutRule> rules = new ArrayList<>();
        List<LayoutRule> given = match.rules() == null ? List.of() : match.rules();
        for (int i = 0; i < given.size(); i++) {
            rules.add(rule(given.get(i), path + ".rules[" + i + "]"));
        }
        return new LayoutMatch(rules, refs(match.include(), path + ".include"), refs(match.exclude(), path + ".exclude"));
    }

    private static LayoutRule rule(LayoutRule rule, String path) {
        if (rule == null || text(rule.type()) == null) {
            throw ApiException.badRequest(path + ".type é obrigatório");
        }
        String type = rule.type().strip();
        List<String> values = rule.values() == null ? List.of()
                : rule.values().stream().map(MapFilterLayoutController::text).filter(v -> v != null).distinct().toList();
        BigDecimal min = rule.min();
        BigDecimal max = rule.max();
        if (min != null && max != null && max.compareTo(min) < 0) {
            throw ApiException.badRequest(path + ".max não pode ser menor que min");
        }
        if (VALUE_RULES.contains(type)) {
            if (values.isEmpty()) {
                throw ApiException.badRequest(path + ": " + type + " precisa de values");
            }
            if (type.equals("kind") && !KINDS.containsAll(values)) {
                throw ApiException.badRequest(path + ": kind aceita item e entity");
            }
            return new LayoutRule(type, null, values, null, null);
        }
        if (type.equals("level")) {
            if (min == null && max == null) {
                throw ApiException.badRequest(path + ": level precisa de min ou max");
            }
            return new LayoutRule(type, null, null, min, max);
        }
        if (type.equals("attribute")) {
            String key = ExtIds.require(rule.key(), path + ".key");
            if (values.isEmpty() && min == null && max == null) {
                throw ApiException.badRequest(path + ": attribute precisa de values ou de min/max");
            }
            return new LayoutRule(type, key, values.isEmpty() ? null : values, min, max);
        }
        throw ApiException.badRequest(path + ".type desconhecido: " + type);
    }

    private static List<LayoutRef> refs(List<LayoutRef> refs, String path) {
        if (refs == null) {
            return List.of();
        }
        List<LayoutRef> result = new ArrayList<>();
        for (int i = 0; i < refs.size(); i++) {
            LayoutRef ref = refs.get(i);
            if (ref == null || !KINDS.contains(ref.kind())) {
                throw ApiException.badRequest(path + "[" + i + "].kind precisa ser item ou entity");
            }
            LayoutRef valid = new LayoutRef(ref.kind(), ExtIds.require(ref.extId(), path + "[" + i + "].extId"));
            if (!result.contains(valid)) {
                result.add(valid);
            }
        }
        return result;
    }

    private static String text(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
