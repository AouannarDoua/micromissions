-- MicroMissions v1.3 : taxonomie élargie (IA, dev) et matching hybride (embeddings)
-- À exécuter dans le SQL Editor APRÈS 0002_live_cv_reels.sql.

insert into skills (id, name, category) values
  ('machine-learning', 'Machine Learning', 'IA et data science'),
  ('deep-learning', 'Deep Learning', 'IA et data science'),
  ('computer-vision', 'Vision par ordinateur', 'IA et data science'),
  ('llm-rag', 'IA générative, LLM et RAG', 'IA et data science'),
  ('data-analysis', 'Analyse de données (Pandas)', 'IA et data science'),
  ('typescript', 'TypeScript', 'Dev web'),
  ('nodejs', 'Node.js', 'Dev web'),
  ('php-laravel', 'PHP / Laravel', 'Dev web'),
  ('api-backend', 'API back-end (FastAPI, Flask)', 'Dev web'),
  ('docker', 'Docker', 'Dev web'),
  ('java', 'Java', 'Dev web')
on conflict (id) do nothing;

insert into mission_types (id, name, default_days) values
  ('solution_ia', 'Solution IA (chatbot, automatisation, modèle)', 10)
on conflict (id) do nothing;

insert into price_grid (mission_type, level, price_min, price_max) values
  ('solution_ia', 'debutant', 1500, 2500),
  ('solution_ia', 'confirme', 2500, 4500),
  ('solution_ia', 'expert', 4500, 8000)
on conflict (mission_type, level) do nothing;

-- Index pgvector pour la recherche par similarité (utile quand le nombre de missions grandit)
create index if not exists missions_embedding_idx on missions using hnsw (embedding vector_cosine_ops);
