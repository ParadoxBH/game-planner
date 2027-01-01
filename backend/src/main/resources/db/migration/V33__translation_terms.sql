-- content_translation passa a guardar tambem titulos que nao sao conteudo, com kind proprio: attribute (ext_id = chave),
-- attribute_group (ext_id = o texto do grupo), attribute_value (chave=valor), rarity (codigo), unlock e map_filter
-- (o texto). Ver ContentLocale.Term.
--
-- O site e escrito em portugues: quem pede pt-BR sem traducao recebe o texto original, e nao o ingles, que e a reserva
-- dos outros idiomas. Um titulo em portugues so precisa de traducao para fora, e editar ele vale na hora.

CREATE OR REPLACE FUNCTION content_ref_in(wanted text)
    RETURNS TABLE (game_id text, kind text, ext_id text, name text, icon_media_id text, original_name text)
    LANGUAGE sql STABLE
AS $$
    SELECT c.game_id, c.kind, c.ext_id,
           coalesce(
               (SELECT tr.name FROM content_translation tr
                 WHERE tr.game_id = c.game_id AND tr.kind = c.kind AND tr.ext_id = c.ext_id
                   AND tr.locale IN (wanted, CASE wanted WHEN 'pt-BR' THEN wanted ELSE 'en' END) AND tr.name IS NOT NULL
                 ORDER BY (tr.locale = wanted) DESC LIMIT 1),
               CASE c.kind
                   WHEN 'recipe' THEN
                       (SELECT coalesce((SELECT tr.name FROM content_translation tr
                                          WHERE tr.game_id = p.game_id AND tr.kind = p.kind AND tr.ext_id = p.ext_id
                                            AND tr.locale IN (wanted, CASE wanted WHEN 'pt-BR' THEN wanted ELSE 'en' END) AND tr.name IS NOT NULL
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
                                            AND tr.locale IN (wanted, CASE wanted WHEN 'pt-BR' THEN wanted ELSE 'en' END) AND tr.name IS NOT NULL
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
