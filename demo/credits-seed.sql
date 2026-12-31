INSERT INTO users (id, display_name) VALUES ('alice', 'Alicia ficticia'), ('bruno', 'Bruno ficticio')
ON CONFLICT DO NOTHING;
INSERT INTO institutions (id, name) VALUES ('norte', 'Institución Norte ficticia'), ('sur', 'Institución Sur ficticia')
ON CONFLICT DO NOTHING;
INSERT INTO institution_memberships (user_id, institution_id, active, is_default)
VALUES ('alice', 'norte', 1, 1), ('bruno', 'sur', 1, 1)
ON CONFLICT DO NOTHING;
INSERT INTO credit_accounts (id, user_id, institution_id) VALUES
  ('personal-alice', 'alice', NULL), ('personal-bruno', 'bruno', NULL),
  ('institucion-norte', NULL, 'norte'), ('institucion-sur', NULL, 'sur')
ON CONFLICT DO NOTHING;
INSERT INTO credit_transactions (account_id, kind, delta) VALUES
  ('personal-alice', 'grant', 2), ('personal-bruno', 'grant', 2),
  ('institucion-norte', 'grant', 2), ('institucion-sur', 'grant', 2)
ON CONFLICT DO NOTHING;
