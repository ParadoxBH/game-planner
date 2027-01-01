package com.paradoxbh.gameplannerserver.content.store;

import java.util.HashMap;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import com.paradoxbh.gameplannerserver.content.ContentLocale;
import com.paradoxbh.gameplannerserver.content.ContentLocale.Term;

/** Títulos que não são conteúdo (atributo, raridade, filtro do mapa) no idioma da leitura em curso. */
@Component
public class TermTranslations {

    private final JdbcClient jdbc;

    public TermTranslations(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** ext_id → texto traduzido. Vazio sem idioma na leitura; quem não está aqui fica com o original. */
    public Map<String, String> of(String gameId, Term term) {
        Map<String, String> texts = new HashMap<>();
        ContentLocale.current().ifPresent(locale -> jdbc.sql("""
                SELECT ext_id, name FROM content_translation
                WHERE game_id = :game AND kind = :kind AND locale IN (:locale, :fallback) AND name IS NOT NULL
                ORDER BY locale = :locale
                """)
                .param("game", gameId).param("kind", term.code())
                .param("locale", locale).param("fallback", ContentLocale.fallback(locale))
                // O do idioma pedido vem por último e substitui o da reserva.
                .query(rs -> {
                    texts.put(rs.getString("ext_id"), rs.getString("name"));
                }));
        return texts;
    }
}
