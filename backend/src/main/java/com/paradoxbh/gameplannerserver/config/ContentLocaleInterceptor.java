package com.paradoxbh.gameplannerserver.config;

import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.paradoxbh.gameplannerserver.content.ContentLocale;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Lê {@code ?lang=} das leituras e o deixa em {@link ContentLocale} até o fim da requisição. Escrita ignora o
 * parâmetro: ela compara e guarda no histórico o texto original.
 */
@Component
public class ContentLocaleInterceptor implements HandlerInterceptor, WebMvcConfigurer {

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/v1/games/**");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        ContentLocale.clear();
        String locale = request.getParameter("lang");
        if (locale != null && !locale.isBlank() && isRead(request)) {
            ContentLocale.set(locale);
        }
        return true;
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler,
                                Exception ex) {
        ContentLocale.clear();
    }

    /** GET, e os POST que só levam a consulta no corpo (os mesmos abertos sem login em SecurityConfig). */
    private static boolean isRead(HttpServletRequest request) {
        String path = request.getRequestURI();
        return switch (request.getMethod()) {
            case "GET", "HEAD" -> true;
            case "POST" -> path.endsWith("/query") || path.endsWith("/rules") || path.endsWith("/gathering-plan");
            default -> false;
        };
    }
}
