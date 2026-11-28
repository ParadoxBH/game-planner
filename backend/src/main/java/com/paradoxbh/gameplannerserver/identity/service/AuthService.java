package com.paradoxbh.gameplannerserver.identity.service;

import java.nio.charset.StandardCharsets;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.paradoxbh.gameplannerserver.common.ApiException;
import com.paradoxbh.gameplannerserver.identity.domain.AppUser;
import com.paradoxbh.gameplannerserver.identity.domain.Usernames;
import com.paradoxbh.gameplannerserver.identity.repo.AppUserRepository;

/** Cadastro aberto: qualquer um se registra, mas nasce sem vínculo (verified = false). */
@Service
public class AuthService {

    /** O bcrypt só usa os primeiros 72 bytes e o Spring recusa senha maior. Acento conta 2 bytes. */
    public static final int MAX_PASSWORD_BYTES = 72;
    public static final int MIN_PASSWORD_LENGTH = 10;

    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokens;

    /**
     * Hash de uma senha qualquer, comparado quando o usuário não existe: o login leva o mesmo tempo
     * com ou sem conta, e o tempo de resposta não revela quais usernames existem.
     */
    private final String dummyHash;

    public AuthService(AppUserRepository users, PasswordEncoder passwordEncoder, TokenService tokens) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokens = tokens;
        this.dummyHash = passwordEncoder.encode("senha-que-nao-pertence-a-ninguem");
    }

    /**
     * O username é gravado em minúsculas; o nome de exibição padrão guarda como foi digitado ("ParadoxBH" entra
     * como paradoxbh e aparece como ParadoxBH).
     */
    @Transactional
    public AppUser register(String typedUsername, String password, String displayName) {
        requireValidPassword(password);
        String username = Usernames.normalize(typedUsername);
        if (users.existsById(username)) {
            throw ApiException.conflict("Nome de usuário já está em uso");
        }
        AppUser user = new AppUser();
        user.setUsername(username);
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setDisplayName(displayName == null || displayName.isBlank() ? typedUsername.strip() : displayName);
        // Sem vínculo, sem escrita. O primeiro usuário do sistema é promovido
        // manualmente no banco; daí em diante é platform_admin quem libera.
        user.setVerified(false);
        return users.save(user);
    }

    @Transactional(readOnly = true)
    public AppUser authenticate(String username, String password) {
        AppUser user = users.findById(Usernames.normalize(username)).orElse(null);
        if (!passwordMatches(password, user == null ? dummyHash : user.getPasswordHash()) || user == null) {
            throw ApiException.unauthorized("Usuário ou senha inválidos");
        }
        if (!user.isActive()) {
            throw ApiException.forbidden("Conta suspensa");
        }
        return user;
    }

    @Transactional(readOnly = true)
    public AppUser refresh(String refreshToken) {
        Jwt jwt = tokens.decodeRefreshToken(refreshToken);
        AppUser user = users.findById(Usernames.normalize(jwt.getSubject()))
                .orElseThrow(() -> ApiException.unauthorized("Usuário não existe mais"));
        if (user.getTokenVersion() != TokenService.versionOf(jwt)) {
            throw ApiException.unauthorized("Sessão encerrada: a senha foi trocada. Entre de novo.");
        }
        if (!user.isActive()) {
            throw ApiException.forbidden("Conta suspensa");
        }
        return user;
    }

    /**
     * Troca a senha conferindo a atual e encerra todas as sessões: os tokens emitidos antes, em
     * qualquer aparelho, deixam de valer. Devolve o usuário atualizado, para emitir tokens novos.
     */
    @Transactional
    public AppUser changePassword(AppUser user, String currentPassword, String newPassword) {
        if (!passwordMatches(currentPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("Senha atual incorreta");
        }
        requireValidPassword(newPassword);
        if (passwordEncoder.matches(newPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("A nova senha precisa ser diferente da atual");
        }
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        user.setTokenVersion(user.getTokenVersion() + 1);
        return users.save(user);
    }

    /** Senha acima do limite do bcrypt nunca confere (e não chega ao bcrypt, que recusaria). */
    private boolean passwordMatches(String password, String hash) {
        if (password == null || bytes(password) > MAX_PASSWORD_BYTES) {
            passwordEncoder.matches("x", hash);
            return false;
        }
        return passwordEncoder.matches(password, hash);
    }

    private static void requireValidPassword(String password) {
        if (password == null || password.length() < MIN_PASSWORD_LENGTH) {
            throw ApiException.badRequest("A senha precisa de ao menos " + MIN_PASSWORD_LENGTH + " caracteres");
        }
        if (bytes(password) > MAX_PASSWORD_BYTES) {
            throw ApiException.badRequest("A senha pode ter no máximo " + MAX_PASSWORD_BYTES
                    + " bytes (cerca de 72 caracteres; letra acentuada conta 2)");
        }
    }

    private static int bytes(String password) {
        return password.getBytes(StandardCharsets.UTF_8).length;
    }
}
