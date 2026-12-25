-- Descricao livre de cada imagem ligada, e usos novos para as imagens de um local: entrada,
-- interior, planta (layout), como chegar (route) e arte. Onde cada uso vale esta em MediaUsages.

ALTER TABLE content_media ADD COLUMN description text;

ALTER TABLE content_media DROP CONSTRAINT content_media_usage_values;
ALTER TABLE content_media ADD CONSTRAINT content_media_usage_values
    CHECK (usage IN ('icon', 'capsule', 'thumbnail', 'banner', 'screenshot', 'map',
                     'entrance', 'interior', 'layout', 'route', 'artwork'));
