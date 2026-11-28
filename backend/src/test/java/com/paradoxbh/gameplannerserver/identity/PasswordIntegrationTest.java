package com.paradoxbh.gameplannerserver.identity;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.jayway.jsonpath.JsonPath;
import com.paradoxbh.gameplannerserver.support.PostgisIntegrationTest;

/** Limites da senha (bcrypt) e troca de senha derrubando as sessões anteriores. */
class PasswordIntegrationTest extends PostgisIntegrationTest {

    private static final String PASSWORD = "senha-bem-longa";
    private static final String NEW_PASSWORD = "outra-senha-longa";

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;
    private String username;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        username = "senha" + UUID.randomUUID().toString().substring(0, 8);
    }

    @Test
    void passwordAboveBcryptLimitIsRejectedWithClearMessage() throws Exception {
        // 40 letras acentuadas = 80 bytes: passa no limite de caracteres, não no do bcrypt.
        post("/api/v1/auth/register", register(username, "ç".repeat(40)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("72 bytes")));

        post("/api/v1/auth/register", register(username, PASSWORD)).andExpect(status().isCreated());
        // Login com senha enorme é só uma senha errada, não erro interno.
        post("/api/v1/auth/login", login(username, "a".repeat(100))).andExpect(status().isUnauthorized());
    }

    @Test
    void unknownUserAndWrongPasswordGetTheSameAnswer() throws Exception {
        post("/api/v1/auth/register", register(username, PASSWORD)).andExpect(status().isCreated());

        String wrongPassword = post("/api/v1/auth/login", login(username, "errada-123456"))
                .andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        String unknownUser = post("/api/v1/auth/login", login(username + "x", "errada-123456"))
                .andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(unknownUser).isEqualTo(wrongPassword);
    }

    @Test
    void changingPasswordEndsEveryPreviousSession() throws Exception {
        String registered = post("/api/v1/auth/register", register(username, PASSWORD))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String oldAccess = JsonPath.read(registered, "$.accessToken");
        String oldRefresh = JsonPath.read(registered, "$.refreshToken");

        // Outro "aparelho", logado antes da troca.
        String other = post("/api/v1/auth/login", login(username, PASSWORD))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String otherRefresh = JsonPath.read(other, "$.refreshToken");

        changePassword(oldAccess, "errada-123456", NEW_PASSWORD).andExpect(status().isBadRequest());
        changePassword(oldAccess, PASSWORD, "curta").andExpect(status().isBadRequest());
        changePassword(oldAccess, PASSWORD, PASSWORD).andExpect(status().isBadRequest());

        String changed = changePassword(oldAccess, PASSWORD, NEW_PASSWORD)
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        // Este aparelho recebeu tokens novos e continua logado.
        me(JsonPath.read(changed, "$.accessToken")).andExpect(status().isOk());
        post("/api/v1/auth/refresh", refresh(JsonPath.read(changed, "$.refreshToken"))).andExpect(status().isOk());

        // Tudo o que foi emitido antes da troca deixou de valer, aqui e no outro aparelho.
        me(oldAccess).andExpect(status().isUnauthorized());
        post("/api/v1/auth/refresh", refresh(oldRefresh)).andExpect(status().isUnauthorized());
        post("/api/v1/auth/refresh", refresh(otherRefresh)).andExpect(status().isUnauthorized());

        post("/api/v1/auth/login", login(username, PASSWORD)).andExpect(status().isUnauthorized());
        post("/api/v1/auth/login", login(username, NEW_PASSWORD)).andExpect(status().isOk());
    }

    @Test
    void changingPasswordRequiresLogin() throws Exception {
        post("/api/v1/auth/password", "{\"currentPassword\": \"x\", \"newPassword\": \"y\"}")
                .andExpect(status().isUnauthorized());
    }

    private ResultActions changePassword(String accessToken, String current, String next) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/password")
                .header("Authorization", "Bearer " + accessToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\": \"" + current + "\", \"newPassword\": \"" + next + "\"}"));
    }

    private ResultActions post(String path, String body) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.post(path).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions me(String accessToken) throws Exception {
        return mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + accessToken));
    }

    private static String register(String username, String password) {
        return "{\"username\": \"" + username + "\", \"password\": \"" + password + "\"}";
    }

    private static String login(String username, String password) {
        return register(username, password);
    }

    private static String refresh(String token) {
        return "{\"refreshToken\": \"" + token + "\"}";
    }
}
