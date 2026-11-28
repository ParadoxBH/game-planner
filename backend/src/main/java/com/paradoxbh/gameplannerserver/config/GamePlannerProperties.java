package com.paradoxbh.gameplannerserver.config;

import java.time.Duration;
import java.util.List;

import org.springframework.util.unit.DataSize;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Configuração da aplicação, agrupada por assunto. Ver application.properties. */
@ConfigurationProperties(prefix = "gameplanner")
public record GamePlannerProperties(Jwt jwt, Cors cors, RateLimit rateLimit, Media media) {

    public record Jwt(String secret, String issuer, Duration accessTokenTtl, Duration refreshTokenTtl) {
        /** HS256 exige chave de no mínimo 256 bits. */
        public static final int MIN_SECRET_BYTES = 32;
    }

    public record Cors(List<String> allowedOrigins) {}

    public record RateLimit(int writesPerMinute, PerIp perIp) {}

    /** Limites por IP das rotas abertas sem login (ver IpRateLimitFilter). 0 desliga a regra. */
    public record PerIp(
            boolean enabled,
            int loginPerMinute,
            int registerPerHour,
            int refreshPerMinute,
            int publicQueryPerMinute,
            int anonymousPerMinute) {}

    /** Ver doc/backend_plan.md 4.7. Tamanho de variante é o maior lado, em pixels. */
    public record Media(
            String storagePath,
            int maxMegapixels,
            int maxFrames,
            Duration ffmpegTimeout,
            String ffmpegPath,
            String ffprobePath,
            int webpQuality,
            int iconSize,
            int thumbSize,
            int fullSize,
            DataSize maxBytes,
            Large large) {

        /**
         * Upload de imagem grande ({@code ?large=true}), para mapa: gera também a variante
         * {@code large}, com limites próprios de bytes, megapixels e tempo de conversão.
         */
        public record Large(int size, DataSize maxBytes, int maxMegapixels, Duration ffmpegTimeout) {}
    }
}
