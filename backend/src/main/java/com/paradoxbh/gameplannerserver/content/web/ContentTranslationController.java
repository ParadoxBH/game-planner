package com.paradoxbh.gameplannerserver.content.web;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.paradoxbh.gameplannerserver.common.ApiException;
import com.paradoxbh.gameplannerserver.content.ContentKind;
import com.paradoxbh.gameplannerserver.content.ContentLocale;
import com.paradoxbh.gameplannerserver.content.ExtIds;
import com.paradoxbh.gameplannerserver.content.store.ContentTranslationRepository;
import com.paradoxbh.gameplannerserver.content.store.ContentTranslationRepository.LocaleCount;
import com.paradoxbh.gameplannerserver.content.store.ContentTranslationRepository.Translation;
import com.paradoxbh.gameplannerserver.identity.service.CurrentUser;
import com.paradoxbh.gameplannerserver.identity.service.GameAccess;

/**
 * Traduções dos textos do jogo, gravadas em lote por idioma. Para ler traduzido, {@code ?lang=} em qualquer leitura
 * do jogo.
 */
@RestController
@RequestMapping("/api/v1/games/{gameId}/translations")
public class ContentTranslationController {

    private static final int MAX_BULK = 2000;
    private static final int MAX_TERM = 200;

    public record BulkResult(int saved) {
    }

    private final ContentTranslationRepository translations;
    private final GameAccess access;
    private final CurrentUser currentUser;

    public ContentTranslationController(ContentTranslationRepository translations, GameAccess access,
                                        CurrentUser currentUser) {
        this.translations = translations;
        this.access = access;
        this.currentUser = currentUser;
    }

    /** Idiomas em que o jogo tem alguma tradução. */
    @GetMapping
    public List<LocaleCount> locales(@PathVariable String gameId) {
        access.requireReadable(gameId);
        return translations.locales(gameId);
    }

    /** O conteúdo não precisa estar cadastrado: a tradução pertence ao código. */
    @PutMapping("/{locale}")
    @Transactional
    public BulkResult put(@PathVariable String gameId, @PathVariable String locale,
                          @RequestBody List<Translation> rows) {
        access.requireWritable(gameId);
        String validLocale = ContentLocale.require(locale);
        if (rows == null || rows.isEmpty() || rows.size() > MAX_BULK) {
            throw ApiException.badRequest("Envie de 1 a " + MAX_BULK + " traduções");
        }
        Set<String> seen = new HashSet<>();
        List<Translation> valid = new ArrayList<>(rows.size());
        for (int i = 0; i < rows.size(); i++) {
            Translation row = rows.get(i);
            String path = "[" + i + "]";
            if (row == null) {
                throw ApiException.badRequest(path + " não pode ser nulo");
            }
            boolean term = ContentLocale.Term.fromCode(row.kind()).isPresent();
            if (!term && (row.kind() == null || ContentKind.fromCode(row.kind()).isEmpty())) {
                throw ApiException.badRequest(path + ".kind inválido: \"" + row.kind() + "\"");
            }
            String extId = term ? termId(row, path) : ExtIds.require(row.extId(), path + ".extId");
            if (!seen.add(row.kind() + ":" + extId)) {
                throw ApiException.badRequest(path + " repetido no lote: " + row.kind() + ":" + extId);
            }
            valid.add(new Translation(row.kind(), extId, text(row.name()), text(row.summary()),
                    text(row.description())));
        }
        translations.replace(gameId, validLocale, valid, currentUser.require().getUsername());
        return new BulkResult(valid.size());
    }

    /** O que identifica um título pode ser o próprio texto dele, com espaço e acento. */
    private static String termId(Translation row, String path) {
        String id = text(row.extId());
        if (id == null || id.length() > MAX_TERM) {
            throw ApiException.badRequest(path + ".extId é obrigatório (até " + MAX_TERM + " caracteres)");
        }
        if (row.summary() != null || row.description() != null) {
            throw ApiException.badRequest(path + ": " + row.kind() + " só tem name");
        }
        return id;
    }

    private static String text(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
