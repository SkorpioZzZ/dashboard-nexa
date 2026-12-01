-- Connexion Gmail (lecture seule) d'un utilisateur. Le jeton de rafraîchissement est chiffré.
CREATE TABLE IF NOT EXISTS mail_connections (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  refresh_token_enc TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
