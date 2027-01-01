package com.paradoxbh.gameplannerserver.content.store;

import java.util.List;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Textos de conteúdo traduzidos (V32). A leitura traduzida está em ContentLocale, dentro das consultas. */
@Repository
public class ContentTranslationRepository {

    /** Texto nulo fica sem tradução; os três nulos apagam a linha. */
    public record Translation(String kind, String extId, String name, String summary, String description) {
    }

    /** Idioma com tradução no jogo e quantos conteúdos a têm. */
    public record LocaleCount(String locale, long total) {
    }

    private final JdbcClient jdbc;
    private final NamedParameterJdbcTemplate batch;

    public ContentTranslationRepository(JdbcClient jdbc, NamedParameterJdbcTemplate batch) {
        this.jdbc = jdbc;
        this.batch = batch;
    }

    public List<LocaleCount> locales(String gameId) {
        return jdbc.sql("""
                SELECT locale, count(*) AS total FROM content_translation
                WHERE game_id = :game GROUP BY locale ORDER BY locale
                """)
                .param("game", gameId)
                .query((rs, rowNum) -> new LocaleCount(rs.getString("locale"), rs.getLong("total")))
                .list();
    }

    /** Cada linha substitui a do mesmo conteúdo e idioma; as que não vêm ficam como estão. */
    public void replace(String gameId, String locale, List<Translation> translations, String actor) {
        batch.batchUpdate("""
                DELETE FROM content_translation
                WHERE game_id = :game AND kind = :kind AND ext_id = :ext AND locale = :locale
                """, params(gameId, locale, translations.stream().filter(row -> isEmpty(row)).toList(), actor));
        batch.batchUpdate("""
                INSERT INTO content_translation AS t
                    (game_id, kind, ext_id, locale, name, summary, description, updated_by)
                VALUES (:game, :kind, :ext, :locale, :name, :summary, :description, :actor)
                ON CONFLICT (game_id, kind, ext_id, locale) DO UPDATE
                   SET name = excluded.name, summary = excluded.summary, description = excluded.description,
                       updated_by = excluded.updated_by, updated_at = now()
                 WHERE (t.name, t.summary, t.description)
                       IS DISTINCT FROM (excluded.name, excluded.summary, excluded.description)
                """, params(gameId, locale, translations.stream().filter(row -> !isEmpty(row)).toList(), actor));
    }

    private static boolean isEmpty(Translation row) {
        return row.name() == null && row.summary() == null && row.description() == null;
    }

    private static MapSqlParameterSource[] params(String gameId, String locale, List<Translation> rows, String actor) {
        return rows.stream().map(row -> new MapSqlParameterSource()
                .addValue("game", gameId).addValue("locale", locale).addValue("actor", actor)
                .addValue("kind", row.kind()).addValue("ext", row.extId())
                .addValue("name", row.name()).addValue("summary", row.summary())
                .addValue("description", row.description()))
                .toArray(MapSqlParameterSource[]::new);
    }
}
