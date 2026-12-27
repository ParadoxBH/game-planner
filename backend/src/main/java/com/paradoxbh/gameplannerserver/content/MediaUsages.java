package com.paradoxbh.gameplannerserver.content;

import static java.util.Map.entry;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Lista fechada de usos de mídia e onde cada um vale. O CHECK de content_media (V30) tem a
 * lista completa; aqui fica também a restrição por tipo de conteúdo.
 */
public final class MediaUsages {

    /** Tipo de conteúdo do próprio jogo na tabela content_media. */
    public static final String GAME_KIND = "game";

    /** Ordem de exibição dos usos. */
    public static final List<String> ORDER = List.of("icon", "capsule", "thumbnail", "banner", "screenshot", "map",
            "minimap", "poi", "secret", "entrance", "interior", "layout", "route", "artwork");

    private static final Map<String, Set<String>> ALLOWED = Map.ofEntries(
            entry(GAME_KIND, Set.of("icon", "capsule", "thumbnail", "banner")),
            entry(ContentKind.ITEM.code(), Set.of("icon", "screenshot")),
            entry(ContentKind.ENTITY.code(), Set.of("icon", "screenshot")),
            entry(ContentKind.CATEGORY.code(), Set.of("icon", "banner")),
            entry(ContentKind.EVENT.code(), Set.of("icon", "banner")),
            entry(ContentKind.RECIPE.code(), Set.of("icon")),
            entry(ContentKind.SHOP.code(), Set.of("icon", "banner")),
            entry(ContentKind.SHOP_CATEGORY.code(), Set.of("icon", "banner")),
            // "map" é o fundo do mapa (variante large); "thumbnail", a miniatura da seleção.
            entry(ContentKind.MAP.code(), Set.of("icon", "thumbnail", "map")),
            // minimapa, ponto de interesse, segredo, entrada, interior, planta, como chegar e arte: o que ajuda a achar e a percorrer o local.
            entry(ContentKind.LOCATION.code(), Set.of("icon", "banner", "screenshot",
                    "minimap", "poi", "secret", "entrance", "interior", "layout", "route", "artwork")),
            entry(ContentKind.SPAWN_POINT.code(), Set.of("icon", "screenshot")),
            entry(ContentKind.COLLECTION.code(), Set.of("icon", "banner")),
            entry(ContentKind.COLLECTION_GROUP.code(), Set.of("icon", "banner")),
            entry(ContentKind.SHORTCUT.code(), Set.of("icon", "screenshot")));

    private MediaUsages() {
    }

    public static boolean isAllowed(String kind, String usage) {
        return ALLOWED.getOrDefault(kind, Set.of()).contains(usage);
    }

    /** Usos permitidos para o tipo, na ordem de exibição, para mensagens de erro. */
    public static String describeAllowed(String kind) {
        Set<String> allowed = ALLOWED.getOrDefault(kind, Set.of());
        return ORDER.stream().filter(allowed::contains).collect(Collectors.joining(", "));
    }

    public static int position(String usage) {
        return ORDER.indexOf(usage);
    }
}
