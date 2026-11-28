package com.paradoxbh.gameplannerserver.identity;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import com.paradoxbh.gameplannerserver.support.ContentApiTest;

/**
 * O username é metade do login: fora de quem modera, a API mostra só o nome de exibição dos autores,
 * e a lista de membros é de quem gere o jogo.
 */
class PublicNamesIntegrationTest extends ContentApiTest {

    private static final String ITEMS = "/api/v1/games/{game}/items";
    private static final String ITEM = "/api/v1/games/{game}/items/{id}";

    @Test
    void authorsAppearByDisplayNameExceptForModerators() throws Exception {
        send(post(ITEMS, game), "editor", json("{ 'extId': 'espada', 'name': 'Espada' }"))
                .andExpect(status().isCreated());

        mvc.perform(get(ITEM, game, "espada"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.meta.createdBy").value("Nome editor"))
                .andExpect(jsonPath("$.meta.updatedBy").value("Nome editor"));

        mvc.perform(get(ITEM + "/revisions", game, "espada"))
                .andExpect(jsonPath("$[0].changedBy").value("Nome editor"));
        mvc.perform(get(ITEM + "/revisions", game, "espada").with(as("moderador")))
                .andExpect(jsonPath("$[0].changedBy").value("editor"));

        mvc.perform(get("/api/v1/games/{game}/changes", game))
                .andExpect(jsonPath("$.content[0].changedBy").value("Nome editor"));
        mvc.perform(get("/api/v1/games/{game}/changes", game).with(as("admin")))
                .andExpect(jsonPath("$.content[0].changedBy").value("editor"));

        // Filtrar por autor revelaria se um username existe: para visitante o filtro não vale.
        mvc.perform(get("/api/v1/games/{game}/changes", game).param("by", "ninguem"))
                .andExpect(jsonPath("$.content.length()").value(1));
        mvc.perform(get("/api/v1/games/{game}/changes", game).param("by", "ninguem").with(as("moderador")))
                .andExpect(jsonPath("$.content.length()").value(0));
    }

    @Test
    void memberListIsForOwnersOnly() throws Exception {
        String members = "/api/v1/games/{game}/members";
        mvc.perform(get(members, game)).andExpect(status().isUnauthorized());
        mvc.perform(get(members, game).with(as("editor"))).andExpect(status().isForbidden());
        mvc.perform(get(members, game).with(as("moderador"))).andExpect(status().isForbidden());
        mvc.perform(get(members, game).with(as("admin")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].username").exists());
    }
}
