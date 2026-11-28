package com.paradoxbh.gameplannerserver.content;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import com.paradoxbh.gameplannerserver.support.ContentApiTest;

/**
 * Layout do filtro do mapa (árvore montada pelo admin) e os dados que ele usa nos ocupantes: nível e
 * raridade do conteúdo, eventos e os atributos pedidos.
 */
class MapFilterLayoutApiIntegrationTest extends ContentApiTest {

    private static final String LAYOUTS = "/api/v1/games/{game}/map-layouts";
    private static final String RULES = "/api/v1/games/{game}/maps/{map}/spawn-points/rules";
    private static final String MARKERS = "/api/v1/games/{game}/maps/{map}/spawn-points/query";

    private static final String TREE = """
            { 'nodes': [
                { 'id': 'pesca', 'label': ' Pesca ', 'children': [
                    { 'id': 'peixes-baixo', 'label': 'Nível 1-3', 'defaultVisible': true,
                      'match': { 'rules': [ { 'type': 'category', 'values': ['peixe'] },
                                            { 'type': 'level', 'max': 3 } ],
                                 'include': [ { 'kind': 'item', 'extId': 'lenda' }, { 'kind': 'item', 'extId': 'lenda' } ] } },
                    { 'id': 'sombra', 'label': 'Sombra grande', 'defaultVisible': false,
                      'match': { 'rules': [ { 'type': 'attribute', 'key': 'sombra', 'values': ['Grande'] } ] } } ] } ] }
            """;

    @Test
    void moderatorSavesLayoutPerScopeAndEveryReaderSeesIt() throws Exception {
        send(put(LAYOUTS + "/{scope}", game, "default"), "editor", json(TREE)).andExpect(status().isForbidden());

        send(put(LAYOUTS + "/{scope}", game, "default"), "moderador", json(TREE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope").value("default"))
                .andExpect(jsonPath("$.updatedBy").value("Nome moderador"))
                .andExpect(jsonPath("$.nodes[0].label").value("Pesca"))
                // Começar ligado é o padrão e não é guardado; inclusão repetida vira uma.
                .andExpect(jsonPath("$.nodes[0].children[0].defaultVisible").doesNotExist())
                .andExpect(jsonPath("$.nodes[0].children[0].match.include.length()").value(1))
                .andExpect(jsonPath("$.nodes[0].children[1].defaultVisible").value(false))
                .andExpect(jsonPath("$.nodes[0].children[1].match.rules[0].key").value("sombra"));

        send(put(LAYOUTS + "/{scope}", game, "queda"), "moderador",
                json("{ 'nodes': [ { 'id': 'a', 'label': 'Só aqui', 'children': [] } ] }"))
                .andExpect(status().isOk());

        mvc.perform(get(LAYOUTS, game))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].scope").value("default"))
                .andExpect(jsonPath("$[1].scope").value("queda"));

        mvc.perform(delete(LAYOUTS + "/{scope}", game, "queda").with(as("moderador")))
                .andExpect(status().isNoContent());
        mvc.perform(get(LAYOUTS + "/{scope}", game, "queda")).andExpect(status().isNotFound());
    }

    @Test
    void rejectsMalformedTrees() throws Exception {
        String[] bad = {
                "{ 'nodes': [ { 'id': 'a', 'label': 'A' }, { 'id': 'a', 'label': 'B' } ] }",
                "{ 'nodes': [ { 'id': 'a', 'label': ' ' } ] }",
                "{ 'nodes': [ { 'id': 'a', 'label': 'A', 'match': { 'rules': [ { 'type': 'cor' } ] } } ] }",
                "{ 'nodes': [ { 'id': 'a', 'label': 'A', 'match': { 'rules': [ { 'type': 'category', 'values': [] } ] } } ] }",
                "{ 'nodes': [ { 'id': 'a', 'label': 'A', 'match': { 'rules': [ { 'type': 'level', 'min': 5, 'max': 1 } ] } } ] }",
                "{ 'nodes': [ { 'id': 'a', 'label': 'A', 'match': { 'include': [ { 'kind': 'map', 'extId': 'x' } ] } } ] }",
                "{ }",
        };
        for (String body : bad) {
            send(put(LAYOUTS + "/{scope}", game, "default"), "moderador", json(body)).andExpect(status().isBadRequest());
        }
        String deep = "{ 'id': 'n7', 'label': 'x', 'children': [] }";
        for (int i = 6; i >= 1; i--) {
            deep = "{ 'id': 'n" + i + "', 'label': 'x', 'children': [ " + deep + " ] }";
        }
        send(put(LAYOUTS + "/{scope}", game, "default"), "moderador", json("{ 'nodes': [ " + deep + " ] }"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void occupantsCarryContentLevelRarityEventsAndAskedAttributes() throws Exception {
        send(put("/api/v1/games/{game}/rarities/{code}", game, "rara"), "editor",
                json("{ 'name': 'Rara', 'color': '#0000FF', 'ordinal': 1 }"))
                .andExpect(status().isOk());
        send(put("/api/v1/games/{game}/events/{id}", game, "gala"), "editor",
                json("{ 'name': 'Gala', 'eventType': 'season' }"))
                .andExpect(status().is2xxSuccessful());
        send(put("/api/v1/games/{game}/items/{id}", game, "carpa"), "editor", json("""
                { 'name': 'Carpa', 'level': 4, 'rarityCode': 'rara', 'events': ['gala'],
                  'attributes': { 'sombra': 'Grande', 'peso': 2.5 } }
                """))
                .andExpect(status().is2xxSuccessful());
        send(put("/api/v1/games/{game}/spawn-points/{id}", game, "carpa-lago"), "editor", json("""
                { 'map': 'main', 'location': 'lago', 'occupants': [ { 'target': { 'kind': 'item', 'extId': 'carpa' } } ] }
                """))
                .andExpect(status().is2xxSuccessful());
        send(put("/api/v1/games/{game}/spawn-points/{id}", game, "carpa-ponto"), "editor", json("""
                { 'map': 'main', 'position': 'POINT (1 1)', 'occupants': [ { 'target': { 'kind': 'item', 'extId': 'carpa' } } ] }
                """))
                .andExpect(status().is2xxSuccessful());

        mvc.perform(post(RULES, game, "main").param("attributes", "sombra").contentType(MediaType.APPLICATION_JSON)
                        .content(json("{ 'type': 'group', 'operator': 'and', 'rules': [], 'groups': [] }")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].occupants[0].contentLevel").value(4))
                .andExpect(jsonPath("$.content[0].occupants[0].rarityCode").value("rara"))
                .andExpect(jsonPath("$.content[0].occupants[0].events[0]").value("gala"))
                .andExpect(jsonPath("$.content[0].occupants[0].attributes.sombra").value("Grande"))
                // Só as chaves pedidas.
                .andExpect(jsonPath("$.content[0].occupants[0].attributes.peso").doesNotExist());

        mvc.perform(post(MARKERS, game, "main").contentType(MediaType.APPLICATION_JSON)
                        .content(json("{ 'type': 'group', 'operator': 'and', 'rules': [], 'groups': [] }")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].occupants[0].contentLevel").value(4))
                .andExpect(jsonPath("$.content[0].occupants[0].attributes.sombra").doesNotExist());
    }
}
