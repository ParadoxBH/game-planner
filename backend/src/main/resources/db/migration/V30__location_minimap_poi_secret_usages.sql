-- Usos novos para as imagens de um local: captura do minimapa (minimap), ponto de interesse (poi)
-- e segredo (secret). Onde cada uso vale esta em MediaUsages.

ALTER TABLE content_media DROP CONSTRAINT content_media_usage_values;
ALTER TABLE content_media ADD CONSTRAINT content_media_usage_values
    CHECK (usage IN ('icon', 'capsule', 'thumbnail', 'banner', 'screenshot', 'map',
                     'minimap', 'poi', 'secret', 'entrance', 'interior', 'layout', 'route', 'artwork'));
