package com.paradoxbh.gameplannerserver.content;

import java.util.List;
import java.util.Optional;

import com.paradoxbh.gameplannerserver.common.ApiException;

/**
 * Idioma dos textos de conteúdo na leitura em curso ({@code ?lang=pt-BR}), e o SQL que os traduz
 * ({@code content_translation}, V32). Sem idioma, tudo sai como foi cadastrado.
 *
 * Vale por requisição e só em leitura: quem define é ContentLocaleInterceptor. Numa escrita, o documento gravado é
 * lido para comparar e para o histórico, e precisa vir com o texto original.
 */
public final class ContentLocale {

    /** Idiomas aceitos. O código entra no SQL como texto, então só os desta lista passam. */
    public static final List<String> SUPPORTED =
            List.of("en", "pt-BR", "de", "es", "fr", "ja", "ko", "pl", "ru", "zh");

    /** Sem tradução no idioma pedido, vale a deste; sem ela, o texto original. */
    private static final String FALLBACK = "en";

    private static final ThreadLocal<String> CURRENT = new ThreadLocal<>();

    private ContentLocale() {
    }

    public static String require(String locale) {
        return SUPPORTED.stream().filter(known -> known.equalsIgnoreCase(locale)).findFirst()
                .orElseThrow(() -> ApiException.badRequest("Idioma não suportado: \"" + locale + "\". Use "
                        + String.join(", ", SUPPORTED)));
    }

    public static void set(String locale) {
        CURRENT.set(require(locale));
    }

    public static void clear() {
        CURRENT.remove();
    }

    public static Optional<String> current() {
        return Optional.ofNullable(CURRENT.get());
    }

    /** content_ref no idioma da leitura, para usar no FROM. */
    public static String ref() {
        return current().map(locale -> "content_ref_in('" + locale + "')").orElse("content_ref");
    }

    /**
     * Texto da linha {@code t} no idioma da leitura: {@code column} é name, summary ou description, e
     * {@code original}, a expressão do texto cadastrado.
     */
    public static String translated(ContentKind kind, String column, String original) {
        return current().map(locale -> "coalesce((SELECT tr." + column + " FROM content_translation tr"
                + " WHERE tr.game_id = t.game_id AND tr.kind = '" + kind.code() + "' AND tr.ext_id = t.ext_id"
                + " AND tr.locale IN ('" + locale + "', '" + FALLBACK + "') AND tr." + column + " IS NOT NULL"
                + " ORDER BY (tr.locale = '" + locale + "') DESC LIMIT 1), " + original + ")").orElse(original);
    }
}
