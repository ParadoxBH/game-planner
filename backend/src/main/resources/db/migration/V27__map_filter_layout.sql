-- Layout do filtro do mapa: a arvore de secoes e grupos que o admin monta no lugar do filtro automatico
-- (categoria -> ocupantes). scope = 'default' vale para todos os mapas do jogo; scope = ext id de um mapa
-- vale so para ele e tem prioridade. A arvore e JSON (no, regras, inclusoes) porque e sempre lida e
-- gravada inteira e so o cliente a interpreta; o servidor valida a forma antes de gravar.

CREATE TABLE map_filter_layout (
    game_id    text        NOT NULL REFERENCES game(id) ON DELETE CASCADE,
    scope      text        NOT NULL,
    tree       jsonb       NOT NULL,
    updated_by text        NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),

    PRIMARY KEY (game_id, scope)
);
