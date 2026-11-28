package com.paradoxbh.gameplannerserver.config;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.AntPathMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Limita pedidos por IP nas rotas que qualquer um alcança sem login: login e cadastro (força bruta,
 * contas em massa), consultas abertas que levam o filtro no corpo (custam banco) e o resto da API
 * chamado sem token. Complementa o {@link RateLimitFilter}, que limita escritas por usuário.
 *
 * O IP vem de {@code request.getRemoteAddr()}: atrás do Caddy, o Tomcat já o troca pelo cliente real
 * a partir do X-Forwarded-For ({@code server.forward-headers-strategy=native}). O Caddy da borda não
 * confia em X-Forwarded-For vindo de fora, então o cliente não consegue forjar outro IP.
 *
 * Janela fixa e contagem em memória, por instância: suficiente enquanto o deploy é um container só.
 */
@Component
@Order(100)
public class IpRateLimitFilter extends OncePerRequestFilter {

    /** Acima disso, a cada pedido as janelas vencidas são descartadas, para o mapa não crescer sem fim. */
    private static final int CLEANUP_THRESHOLD = 20_000;

    private static final AntPathMatcher PATHS = new AntPathMatcher();

    /** Mesmas rotas que o SecurityConfig abre para POST sem login. */
    private static final List<String> PUBLIC_POSTS = List.of(
            "/api/v1/games/*/*/query",
            "/api/v1/games/*/gathering-plan",
            "/api/v1/games/*/maps/*/spawn-points/query",
            "/api/v1/games/*/maps/*/spawn-points/rules");

    private final List<Rule> rules;
    private final boolean enabled;
    private final Clock clock;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    @Autowired
    public IpRateLimitFilter(GamePlannerProperties properties) {
        this(properties.rateLimit().perIp(), Clock.systemUTC());
    }

    IpRateLimitFilter(GamePlannerProperties.PerIp limits, Clock clock) {
        this.enabled = limits != null && limits.enabled();
        this.clock = clock;
        this.rules = limits == null ? List.of() : List.of(
                new Rule("login", Duration.ofMinutes(1), limits.loginPerMinute(),
                        r -> isPost(r) && path(r).equals("/api/v1/auth/login")),
                // Trocar senha confere a atual: com um token roubado, seria força bruta. Mesma cota do login.
                new Rule("password", Duration.ofMinutes(1), limits.loginPerMinute(),
                        r -> isPost(r) && path(r).equals("/api/v1/auth/password")),
                new Rule("register", Duration.ofHours(1), limits.registerPerHour(),
                        r -> isPost(r) && path(r).equals("/api/v1/auth/register")),
                new Rule("refresh", Duration.ofMinutes(1), limits.refreshPerMinute(),
                        r -> isPost(r) && path(r).equals("/api/v1/auth/refresh")),
                new Rule("public-query", Duration.ofMinutes(1), limits.publicQueryPerMinute(),
                        r -> isPost(r) && PUBLIC_POSTS.stream().anyMatch(p -> PATHS.match(p, path(r)))),
                new Rule("anonymous", Duration.ofMinutes(1), limits.anonymousPerMinute(),
                        r -> path(r).startsWith("/api/") && r.getHeader(HttpHeaders.AUTHORIZATION) == null));
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !enabled || "OPTIONS".equals(request.getMethod()) || !path(request).startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        for (Rule rule : rules) {
            if (rule.limit() > 0 && rule.matcher().matches(request)) {
                long retryAfter = hit(rule, request.getRemoteAddr());
                if (retryAfter > 0) {
                    reject(response, rule, retryAfter);
                    return;
                }
                // Só a primeira regra que casa conta: login não gasta também a cota "anonymous".
                break;
            }
        }
        chain.doFilter(request, response);
    }

    /** Conta o pedido. Devolve 0 se passou, ou os segundos até a janela virar. */
    private long hit(Rule rule, String ip) {
        Instant now = clock.instant();
        if (windows.size() > CLEANUP_THRESHOLD) {
            windows.values().removeIf(window -> !window.endsAt.isAfter(now));
        }
        Window window = windows.compute(rule.name() + '|' + ip, (key, current) ->
                current == null || !current.endsAt.isAfter(now) ? new Window(now.plus(rule.window())) : current);
        if (window.hits.incrementAndGet() <= rule.limit()) {
            return 0;
        }
        return Math.max(1, Duration.between(now, window.endsAt).toSeconds());
    }

    private static void reject(HttpServletResponse response, Rule rule, long retryAfter) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfter));
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write("""
                {"type":"https://gameplanner/errors/rate-limit","title":"Too Many Requests",\
                "status":429,"detail":"Muitas tentativas (%s). Tente de novo em %d s."}"""
                .formatted(rule.name(), retryAfter));
    }

    private static boolean isPost(HttpServletRequest request) {
        return "POST".equals(request.getMethod());
    }

    private static String path(HttpServletRequest request) {
        String uri = request.getRequestURI();
        String context = request.getContextPath();
        return context.isEmpty() ? uri : uri.substring(context.length());
    }

    private record Rule(String name, Duration window, int limit, RequestMatcher matcher) {}

    @FunctionalInterface
    private interface RequestMatcher {
        boolean matches(HttpServletRequest request);
    }

    private static final class Window {
        private final Instant endsAt;
        private final AtomicInteger hits = new AtomicInteger();

        private Window(Instant endsAt) {
            this.endsAt = endsAt;
        }
    }
}
