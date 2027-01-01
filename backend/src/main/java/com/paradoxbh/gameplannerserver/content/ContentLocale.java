package com.paradoxbh.gameplannerserver.content;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.stream.Stream;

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

    /** O idioma em que o site é escrito: sem tradução nele, o texto original, e não o inglês. */
    private static final String SITE = "pt-BR";

    /**
     * Títulos traduzíveis que não são conteúdo. Ficam em content_translation com este código no lugar do tipo; o
     * ext_id é o que os identifica.
     */
    public enum Term {
        /** Rótulo do atributo; ext_id é a chave. */
        ATTRIBUTE,
        /** Seção de atributos; ext_id é o próprio texto. */
        ATTRIBUTE_GROUP,
        /** Valor de atributo de texto; ext_id é {@code chave=valor}. */
        ATTRIBUTE_VALUE,
        /** Nome da raridade; ext_id é o código. */
        RARITY,
        /** Valor de desbloqueio de receita ("Blacksmith 3"); ext_id é o próprio texto. */
        UNLOCK,
        /** Nó do filtro do mapa; ext_id é o próprio texto. */
        MAP_FILTER;

        public String code() {
            return name().toLowerCase(Locale.ROOT);
        }

        public static Optional<Term> fromCode(String code) {
            return Stream.of(values()).filter(term -> term.code().equals(code)).findFirst();
        }
    }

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

    /** O idioma que vale quando falta tradução em {@code locale}; o próprio, se a reserva é o original. */
    public static String fallback(String locale) {
        return locale.equals(SITE) ? locale : FALLBACK;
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
                + " AND tr.locale IN ('" + locale + "', '" + fallback(locale) + "') AND tr." + column + " IS NOT NULL"
                + " ORDER BY (tr.locale = '" + locale + "') DESC LIMIT 1), " + original + ")").orElse(original);
    }
}
