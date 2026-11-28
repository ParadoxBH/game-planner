package com.paradoxbh.gameplannerserver.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class IpRateLimitFilterTest {

    private static final GamePlannerProperties.PerIp LIMITS =
            new GamePlannerProperties.PerIp(true, 3, 2, 30, 4, 5);

    private final MutableClock clock = new MutableClock();
    private final IpRateLimitFilter filter = new IpRateLimitFilter(LIMITS, clock);

    @Test
    void loginIsLimitedPerIpAndWindowResets() throws Exception {
        for (int i = 0; i < 3; i++) {
            assertThat(send("POST", "/api/v1/auth/login", "1.1.1.1", false).getStatus()).isEqualTo(200);
        }
        MockHttpServletResponse blocked = send("POST", "/api/v1/auth/login", "1.1.1.1", false);
        assertThat(blocked.getStatus()).isEqualTo(429);
        assertThat(blocked.getHeader("Retry-After")).isEqualTo("60");
        assertThat(blocked.getContentAsString()).contains("login");

        // Outro IP tem a própria cota.
        assertThat(send("POST", "/api/v1/auth/login", "2.2.2.2", false).getStatus()).isEqualTo(200);

        clock.advance(Duration.ofSeconds(61));
        assertThat(send("POST", "/api/v1/auth/login", "1.1.1.1", false).getStatus()).isEqualTo(200);
    }

    @Test
    void registerUsesAnHourlyWindow() throws Exception {
        send("POST", "/api/v1/auth/register", "1.1.1.1", false);
        send("POST", "/api/v1/auth/register", "1.1.1.1", false);
        clock.advance(Duration.ofMinutes(30));
        assertThat(send("POST", "/api/v1/auth/register", "1.1.1.1", false).getStatus()).isEqualTo(429);
        clock.advance(Duration.ofMinutes(31));
        assertThat(send("POST", "/api/v1/auth/register", "1.1.1.1", false).getStatus()).isEqualTo(200);
    }

    @Test
    void publicQueriesHaveTheirOwnQuota() throws Exception {
        for (int i = 0; i < 4; i++) {
            assertThat(send("POST", "/api/v1/games/g/items/query", "1.1.1.1", true).getStatus()).isEqualTo(200);
        }
        assertThat(send("POST", "/api/v1/games/g/maps/main/spawn-points/rules", "1.1.1.1", true).getStatus())
                .isEqualTo(429);
        // A cota de consulta não consome a de leitura anônima.
        assertThat(send("GET", "/api/v1/games", "1.1.1.1", false).getStatus()).isEqualTo(200);
    }

    @Test
    void anonymousApiCallsAreCappedButAuthenticatedOnesAreNot() throws Exception {
        for (int i = 0; i < 5; i++) {
            send("GET", "/api/v1/games", "1.1.1.1", false);
        }
        assertThat(send("GET", "/api/v1/games", "1.1.1.1", false).getStatus()).isEqualTo(429);
        assertThat(send("GET", "/api/v1/games", "1.1.1.1", true).getStatus()).isEqualTo(200);
    }

    @Test
    void mediaAndHealthAreNotLimited() throws Exception {
        for (int i = 0; i < 20; i++) {
            assertThat(send("GET", "/media/abc/icon.webp", "1.1.1.1", false).getStatus()).isEqualTo(200);
            assertThat(send("GET", "/actuator/health", "1.1.1.1", false).getStatus()).isEqualTo(200);
        }
    }

    @Test
    void disabledFilterLetsEverythingThrough() throws Exception {
        IpRateLimitFilter off = new IpRateLimitFilter(new GamePlannerProperties.PerIp(false, 1, 1, 1, 1, 1), clock);
        for (int i = 0; i < 5; i++) {
            MockHttpServletRequest request = request("POST", "/api/v1/auth/login", "1.1.1.1", false);
            MockHttpServletResponse response = new MockHttpServletResponse();
            off.doFilter(request, response, new MockFilterChain());
            assertThat(response.getStatus()).isEqualTo(200);
        }
    }

    private MockHttpServletResponse send(String method, String path, String ip, boolean withToken) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request(method, path, ip, withToken), response, new MockFilterChain());
        return response;
    }

    private static MockHttpServletRequest request(String method, String path, String ip, boolean withToken) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, path);
        request.setRemoteAddr(ip);
        if (withToken) {
            request.addHeader("Authorization", "Bearer x");
        }
        return request;
    }

    private static final class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-01-01T00:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
