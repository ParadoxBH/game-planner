-- Regra de spawn sem lugar fixo: um peixe que nasce "em todo rio" não tem position nem location, só a condição
-- location_category (que vive em spawn_condition, outra tabela). O CHECK de linha não enxerga as condições, então
-- sai daqui; SpawnPointDocument.canonical() exige position, location ou location_category antes de gravar.

ALTER TABLE spawn_point DROP CONSTRAINT spawn_point_position_or_location;
