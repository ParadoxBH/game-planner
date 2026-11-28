-- Versão dos tokens do usuário. Todo token leva a versão em que foi emitido (claim "ver");
-- trocar a senha incrementa este número e derruba na hora todos os logins anteriores,
-- inclusive refresh tokens de 30 dias em outros aparelhos. Token sem "ver" conta como 0.
ALTER TABLE app_user ADD COLUMN token_version integer NOT NULL DEFAULT 0;
