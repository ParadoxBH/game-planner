package com.paradoxbh.gameplannerserver.content.model;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Referência citada, com nome e ícone quando o alvo está cadastrado. {@code kind} é o tipo citado
 * (nulo quando a origem não diz); {@code resolvedKind}, o tipo encontrado — nulo quando o alvo não
 * está cadastrado. {@code level} e {@code rarityCode} são os do item ou entidade, quando a consulta os
 * traz e o conteúdo os tem.
 */
public record ResolvedReference(String kind, String extId, String resolvedKind, String name, String iconMediaId,
                                @JsonInclude(JsonInclude.Include.NON_NULL) Integer level,
                                @JsonInclude(JsonInclude.Include.NON_NULL) String rarityCode) {

    public ResolvedReference(String kind, String extId, String resolvedKind, String name, String iconMediaId) {
        this(kind, extId, resolvedKind, name, iconMediaId, null, null);
    }
}
