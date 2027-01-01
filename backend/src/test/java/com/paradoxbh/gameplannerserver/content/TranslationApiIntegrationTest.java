package com.paradoxbh.gameplannerserver.content;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.paradoxbh.gameplannerserver.query.QueryJson;
import com.paradoxbh.gameplannerserver.support.ContentApiTest;

/** Traduções em lote e leitura com {@code ?lang=}: documentos, referências, busca, ordenação e mapa. */
class TranslationApiIntegrationTest extends ContentApiTest {

    private static final String GAME = "/api/v1/games/{game}";

    @BeforeEach
    void content() throws Exception {
        write("/items", "[ { 'extId': 'gold', 'name': 'Gold' }, { 'extId': 'apple', 'name': 'Apple' },"
                + " { 'extId': 'zinc', 'name': 'Zinc' } ]");
        write("/entities", "[ { 'extId': 'wolf', 'name': 'Wolf',"
                + " 'drops': [ { 'target': { 'kind': 'item', 'extId': 'gold' }, 'amount': 1 } ] } ]");
        write("/recipes", "[ { 'extId': 'r-gold', 'inputs': [ { 'target': { 'kind': 'item', 'extId': 'zinc' }, 'amount': 1 } ],"
                + " 'outputs': [ { 'target': { 'kind': 'item', 'extId': 'gold' }, 'amount': 1 } ] } ]");
        write("/categories", "[ { 'extId': 'criaturas', 'name': 'Criaturas', 'appliesTo': 'entity' } ]");
        write("/maps", "[ { 'extId': 'mundo', 'name': 'World', 'mapType': 'procedural' } ]");
        write("/spawn-points", "[ { 'extId': 'p1', 'map': 'mundo', 'position': 'POINT (1 2)',"
                + " 'occupants': [ { 'target': { 'kind': 'entity', 'extId': 'wolf' } } ] } ]");
        translate("pt-BR", "[ { 'kind': 'item', 'extId': 'gold', 'name': 'Ouro' },"
                + " { 'kind': 'item', 'extId': 'apple', 'name': 'Maçã' }, { 'kind': 'entity', 'extId': 'wolf', 'name': 'Lobo' } ]");
        translate("en", "[ { 'kind': 'category', 'extId': 'criaturas', 'name': 'Creatures' } ]");
    }

    @Test
    void readsInTheRequestedLanguageAndFallsBack() throws Exception {
        mvc.perform(get(GAME + "/items/gold", game)).andExpect(jsonPath("$.name").value("Gold"));
        mvc.perform(get(GAME + "/items/gold?lang=pt-br", game)).andExpect(jsonPath("$.name").value("Ouro"));
        // Sem tradução no idioma nem em inglês, o original; com a inglesa, ela.
        mvc.perform(get(GAME + "/items/zinc?lang=pt-BR", game)).andExpect(jsonPath("$.name").value("Zinc"));
        mvc.perform(get(GAME + "/categories/criaturas?lang=de", game)).andExpect(jsonPath("$.name").value("Creatures"));
        mvc.perform(get(GAME + "/items/gold?lang=xx", game)).andExpect(status().isBadRequest());
        mvc.perform(get(GAME + "/translations", game))
                .andExpect(jsonPath("$[0].locale").value("en")).andExpect(jsonPath("$[1].locale").value("pt-BR"))
                .andExpect(jsonPath("$[1].total").value(3));
    }

    @Test
    void translatesReferencesRecipesAndMapMarkers() throws Exception {
        mvc.perform(get(GAME + "/entities/wolf/details?lang=pt-BR", game))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.document.name").value("Lobo"))
                .andExpect(jsonPath("$.references[?(@.extId == 'gold')].name").value("Ouro"));
        // Receita e ponto sem nome usam o do produto e o do ocupante.
        mvc.perform(get(GAME + "/search?q=ouro&lang=pt-BR", game))
                .andExpect(jsonPath("$[?(@.kind == 'recipe')].name").value("Ouro"));
        mvc.perform(get(GAME + "/search?q=lobo&lang=pt-BR", game))
                .andExpect(jsonPath("$[?(@.kind == 'spawn_point')].name").value("Lobo"));
        mvc.perform(query(GAME + "/maps/mundo/spawn-points", QueryJson.and(), game).param("lang", "pt-BR"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].occupants[0].name").value("Lobo"));
        mvc.perform(get(GAME + "/crafting-tree?target=item:gold&amount=1&lang=pt-BR", game))
                .andExpect(status().isOk()).andExpect(jsonPath("$.root.name").value("Ouro"));
        for (String listing : new String[] {"items", "entities", "recipes", "locations", "categories"}) {
            mvc.perform(get(GAME + "/" + listing + "/query/filters?lang=pt-BR", game)).andExpect(status().isOk());
        }
    }

    @Test
    void searchesInBothLanguagesAndSortsByTheTranslation() throws Exception {
        for (String term : new String[] {"ouro", "gold"}) {
            mvc.perform(get(GAME + "/search?q=" + term + "&kind=item&lang=pt-BR", game))
                    .andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].name").value("Ouro"));
            mvc.perform(named("contains", term)).andExpect(jsonPath("$.total").value(1))
                    .andExpect(jsonPath("$.content[0].name").value("Ouro"));
            mvc.perform(named("not_contains", term)).andExpect(jsonPath("$.total").value(2));
        }
        mvc.perform(list(GAME + "/items", game).param("lang", "pt-BR").param("sort", "name"))
                .andExpect(jsonPath("$.content[0].name").value("Maçã"))
                .andExpect(jsonPath("$.content[1].name").value("Ouro"))
                .andExpect(jsonPath("$.content[2].name").value("Zinc"));
        mvc.perform(list(GAME + "/recipes", game).param("lang", "pt-BR").param("sort", "name"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1));
    }

    /** O PUT troca o documento inteiro: a tradução fica, e o idioma na URL não entra no que é comparado e gravado. */
    @Test
    void writingKeepsTranslationsAndOriginals() throws Exception {
        send(put(GAME + "/items/gold?lang=pt-BR", game), "editor", json("{ 'name': 'Gold', 'level': 3 }"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Gold"));
        mvc.perform(get(GAME + "/items/gold", game)).andExpect(jsonPath("$.name").value("Gold"));
        mvc.perform(get(GAME + "/items/gold?lang=pt-BR", game))
                .andExpect(jsonPath("$.name").value("Ouro")).andExpect(jsonPath("$.level").value(3));

        // Sem nenhum texto, a tradução sai.
        translate("pt-BR", "[ { 'kind': 'item', 'extId': 'gold' } ]");
        mvc.perform(get(GAME + "/items/gold?lang=pt-BR", game)).andExpect(jsonPath("$.name").value("Gold"));
    }

    @Test
    void rejectsBadBatchesAndStrangers() throws Exception {
        String valid = json("[ { 'kind': 'item', 'extId': 'gold', 'name': 'Or' } ]");
        send(put(GAME + "/translations/fr", game), null, valid).andExpect(status().isUnauthorized());
        send(put(GAME + "/translations/fr", game), "estranho", valid).andExpect(status().isForbidden());
        send(put(GAME + "/translations/xx", game), "editor", valid).andExpect(status().isBadRequest());
        for (String body : new String[] {"[]", "[ { 'kind': 'coisa', 'extId': 'gold', 'name': 'Or' } ]",
                "[ { 'kind': 'item', 'extId': 'a', 'name': 'x' }, { 'kind': 'item', 'extId': 'a', 'name': 'y' } ]"}) {
            send(put(GAME + "/translations/fr", game), "editor", json(body)).andExpect(status().isBadRequest());
        }
    }

    /** O site é em português: sem tradução em pt-BR vale o original, mesmo havendo a inglesa. */
    @Test
    void portugueseFallsBackToTheOriginalAndNotToEnglish() throws Exception {
        mvc.perform(get(GAME + "/categories/criaturas?lang=pt-BR", game)).andExpect(jsonPath("$.name").value("Criaturas"));
        mvc.perform(get(GAME + "/search?q=criaturas&lang=pt-BR", game)).andExpect(jsonPath("$[0].name").value("Criaturas"));
        mvc.perform(get(GAME + "/search?q=criaturas&lang=de", game)).andExpect(jsonPath("$[0].name").value("Creatures"));
    }

    @Test
    void translatesAttributesRaritiesUnlocksAndMapFilter() throws Exception {
        write("/attributes", "[ { 'key': 'classe', 'label': 'Classe', 'dataType': 'text', 'group': 'Geral' } ]");
        send(put(GAME + "/rarities/rare", game), "editor", json("{ 'name': 'Rare', 'color': '#3698FD' }"))
                .andExpect(status().isOk());
        send(put(GAME + "/items/gold", game), "editor",
                json("{ 'name': 'Gold', 'rarityCode': 'rare', 'attributes': { 'classe': 'Mage, Priest' } }")).andExpect(status().isOk());
        send(put(GAME + "/recipes/r-plan", game), "editor", json("{ 'outputs': [ { 'target': { 'kind': 'item', 'extId': 'gold' },"
                + " 'amount': 1 } ], 'unlock': [ { 'type': 'skill', 'value': 'Blacksmith 3' } ] }")).andExpect(status().is2xxSuccessful());
        translate("en", "[ { 'kind': 'attribute', 'extId': 'classe', 'name': 'Class' },"
                + " { 'kind': 'attribute_group', 'extId': 'Geral', 'name': 'General' } ]");
        translate("de", "[ { 'kind': 'attribute', 'extId': 'classe', 'name': 'Klasse' },"
                + " { 'kind': 'attribute_value', 'extId': 'classe=Mage, Priest', 'name': 'Magier, Priester' },"
                + " { 'kind': 'rarity', 'extId': 'rare', 'name': 'Selten' },"
                + " { 'kind': 'unlock', 'extId': 'Blacksmith 3', 'name': 'Schmied 3' } ]");

        mvc.perform(get(GAME + "/attributes?lang=de", game))
                .andExpect(jsonPath("$[0].label").value("Klasse")).andExpect(jsonPath("$[0].group").value("General"))
                .andExpect(jsonPath("$[0].valueLabels['Mage, Priest']").value("Magier, Priester"));
        mvc.perform(get(GAME + "/attributes", game))
                .andExpect(jsonPath("$[0].label").value("Classe")).andExpect(jsonPath("$[0].valueLabels").doesNotExist());
        mvc.perform(get(GAME + "/rarities?lang=de", game)).andExpect(jsonPath("$[0].name").value("Selten"));
        mvc.perform(get(GAME + "/recipes/r-plan?lang=de", game)).andExpect(jsonPath("$.unlock[0].value").value("Schmied 3"));
        mvc.perform(get(GAME + "/recipes/r-plan", game)).andExpect(jsonPath("$.unlock[0].value").value("Blacksmith 3"));
        // O valor do documento continua o gravado: é por ele que se filtra.
        mvc.perform(get(GAME + "/items/gold?lang=de", game)).andExpect(jsonPath("$.attributes.classe").value("Mage, Priest"));
        mvc.perform(get(GAME + "/items/query/filters?lang=de", game))
                .andExpect(jsonPath("$.filters[?(@.key == 'rarity')].options[0].label").value("Selten"))
                .andExpect(jsonPath("$.filters[?(@.key == 'attr')].options[0].label").value("Klasse"))
                .andExpect(jsonPath("$.filters[?(@.key == 'attr')].options[0].attribute.group").value("General"));

        send(put(GAME + "/map-layouts/default", game), "moderador", json("{ 'nodes': [ { 'id': 'a', 'label': 'Locais',"
                + " 'children': [ { 'id': 'b', 'label': 'Báus' } ] } ] }")).andExpect(status().isOk());
        translate("de", "[ { 'kind': 'map_filter', 'extId': 'Báus', 'name': 'Truhen' } ]");
        mvc.perform(get(GAME + "/map-layouts?lang=de", game))
                .andExpect(jsonPath("$[0].nodes[0].label").value("Locais"))
                .andExpect(jsonPath("$[0].nodes[0].children[0].label").value("Truhen"));

        send(put(GAME + "/translations/de", game), "editor", json("[ { 'kind': 'unlock', 'extId': ' ', 'name': 'x' } ]"))
                .andExpect(status().isBadRequest());
    }

    private MockHttpServletRequestBuilder named(String operator, String term) {
        return post(GAME + "/items/query", game)
                .param("lang", "pt-BR").contentType(MediaType.APPLICATION_JSON)
                .content(json("{ 'type': 'group', 'operator': 'and', 'groups': [], 'rules': [ { 'type': 'rule', 'field': 'name',"
                        + " 'operator': '" + operator + "', 'value': '" + term + "' } ] }"));
    }

    private void write(String resource, String body) throws Exception {
        send(put(GAME + resource, game), "editor", json(body)).andExpect(status().isOk());
    }

    private void translate(String locale, String body) throws Exception {
        send(put(GAME + "/translations/{locale}", game, locale), "editor", json(body)).andExpect(status().isOk());
    }
}
