-- Traducao dos textos de um conteudo. O texto do proprio conteudo continua sendo o original, em qualquer idioma
-- (nome do jogo em ingles, categoria nossa em portugues); aqui fica o que foi traduzido, uma linha por idioma.
-- Como as imagens, a traducao pertence ao codigo do registro: o PUT do documento, que o troca inteiro, nao a apaga.
-- Texto nulo = sem traducao nesse idioma.

CREATE TABLE content_translation (
    game_id     text        NOT NULL REFERENCES game(id) ON DELETE CASCADE,
    kind        text        NOT NULL,
    ext_id      text        NOT NULL,
    locale      text        NOT NULL,
    name        text,
    summary     text,
    description text,
    updated_by  text        NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),

    PRIMARY KEY (game_id, kind, ext_id, locale),
    CONSTRAINT content_translation_some_text CHECK (num_nonnulls(name, summary, description) > 0)
);
CREATE INDEX content_translation_by_locale ON content_translation (game_id, locale);

-- content_ref com o nome no idioma pedido; sem ele, em ingles; sem ingles, o original. Receita e ponto sem nome
-- proprio usam o do primeiro produto ou ocupante, tambem traduzido. original_name e o de content_ref, para a busca
-- achar pelos dois. Uma consulta so, STABLE, para o planejador a abrir dentro de quem usa, como faz com a view.
CREATE FUNCTION content_ref_in(wanted text)
    RETURNS TABLE (game_id text, kind text, ext_id text, name text, icon_media_id text, original_name text)
    LANGUAGE sql STABLE
AS $$
    SELECT c.game_id, c.kind, c.ext_id,
           coalesce(
               (SELECT tr.name FROM content_translation tr
                 WHERE tr.game_id = c.game_id AND tr.kind = c.kind AND tr.ext_id = c.ext_id
                   AND tr.locale IN (wanted, 'en') AND tr.name IS NOT NULL
                 ORDER BY (tr.locale = wanted) DESC LIMIT 1),
               CASE c.kind
                   WHEN 'recipe' THEN
                       (SELECT coalesce((SELECT tr.name FROM content_translation tr
                                          WHERE tr.game_id = p.game_id AND tr.kind = p.kind AND tr.ext_id = p.ext_id
                                            AND tr.locale IN (wanted, 'en') AND tr.name IS NOT NULL
                                          ORDER BY (tr.locale = wanted) DESC LIMIT 1), p.name)
                          FROM recipe r
                          JOIN recipe_output o ON o.game_id = r.game_id AND o.recipe_ext_id = r.ext_id
                          JOIN (SELECT i.game_id, 'item'::text AS kind, i.ext_id, i.name FROM item i
                                UNION ALL SELECT e.game_id, 'entity', e.ext_id, e.name FROM entity e
                                UNION ALL SELECT k.game_id, 'category', k.ext_id, k.name FROM category k) p
                            ON p.game_id = o.game_id AND p.ext_id = o.target_ext_id
                           AND (o.target_kind IS NULL OR o.target_kind = p.kind)
                         WHERE r.game_id = c.game_id AND r.ext_id = c.ext_id AND r.name IS NULL
                         ORDER BY o.ordinal, p.kind LIMIT 1)
                   WHEN 'spawn_point' THEN
                       (SELECT coalesce((SELECT tr.name FROM content_translation tr
                                          WHERE tr.game_id = p.game_id AND tr.kind = p.kind AND tr.ext_id = p.ext_id
                                            AND tr.locale IN (wanted, 'en') AND tr.name IS NOT NULL
                                          ORDER BY (tr.locale = wanted) DESC LIMIT 1), p.name)
                          FROM spawn_point s
                          JOIN spawn_occupant o ON o.game_id = s.game_id AND o.spawn_ext_id = s.ext_id
                          JOIN (SELECT i.game_id, 'item'::text AS kind, i.ext_id, i.name FROM item i
                                UNION ALL SELECT e.game_id, 'entity', e.ext_id, e.name FROM entity e) p
                            ON p.game_id = o.game_id AND p.ext_id = o.target_ext_id
                           AND (o.target_kind IS NULL OR o.target_kind = p.kind)
                         WHERE s.game_id = c.game_id AND s.ext_id = c.ext_id AND s.name IS NULL
                         ORDER BY o.ordinal, p.kind LIMIT 1)
               END,
               c.name),
           c.icon_media_id, c.name
      FROM content_ref c
$$;
