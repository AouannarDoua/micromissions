-- Données de référence : taxonomie de compétences, types de mission, grille de prix (MAD), commission

insert into skills (id, name, category) values
  ('logo-design', 'Création de logo', 'Design'),
  ('identite-visuelle', 'Identité visuelle', 'Design'),
  ('illustrator', 'Illustrator', 'Design'),
  ('figma', 'Figma', 'Design'),
  ('ui-design', 'Design d''interface', 'Design'),
  ('html-css', 'HTML/CSS', 'Dev web'),
  ('javascript', 'JavaScript', 'Dev web'),
  ('react', 'React', 'Dev web'),
  ('nextjs', 'Next.js', 'Dev web'),
  ('wordpress', 'WordPress', 'Dev web'),
  ('excel', 'Excel avancé', 'Data'),
  ('power-bi', 'Power BI', 'Data'),
  ('sql', 'SQL', 'Data'),
  ('python', 'Python', 'Data'),
  ('data-viz', 'Visualisation de données', 'Data'),
  ('community-management', 'Community management', 'Marketing digital'),
  ('canva', 'Canva', 'Marketing digital'),
  ('meta-ads', 'Publicité Meta', 'Marketing digital'),
  ('seo', 'SEO', 'Marketing digital'),
  ('copywriting', 'Rédaction web', 'Rédaction/traduction'),
  ('traduction-fr-ar', 'Traduction FR ↔ AR', 'Rédaction/traduction'),
  ('traduction-fr-en', 'Traduction FR ↔ EN', 'Rédaction/traduction')
on conflict (id) do nothing;

insert into mission_types (id, name, default_days) values
  ('logo', 'Logo', 5),
  ('landing_page', 'Landing page', 7),
  ('analyse_donnees', 'Analyse de données', 6),
  ('traduction', 'Traduction', 3),
  ('community_management', 'Community management', 14),
  ('maquette_ui', 'Maquette d''application', 6),
  ('redaction_web', 'Rédaction web', 4)
on conflict (id) do nothing;

insert into price_grid (mission_type, level, price_min, price_max) values
  ('logo', 'debutant', 500, 900), ('logo', 'confirme', 900, 1600), ('logo', 'expert', 1600, 3000),
  ('landing_page', 'debutant', 1000, 1800), ('landing_page', 'confirme', 1800, 3200), ('landing_page', 'expert', 3200, 5500),
  ('analyse_donnees', 'debutant', 700, 1200), ('analyse_donnees', 'confirme', 1200, 2500), ('analyse_donnees', 'expert', 2500, 4500),
  ('traduction', 'debutant', 300, 600), ('traduction', 'confirme', 600, 1100), ('traduction', 'expert', 1100, 2000),
  ('community_management', 'debutant', 800, 1400), ('community_management', 'confirme', 1400, 2400), ('community_management', 'expert', 2400, 4000),
  ('maquette_ui', 'debutant', 900, 1500), ('maquette_ui', 'confirme', 1500, 2800), ('maquette_ui', 'expert', 2800, 4800),
  ('redaction_web', 'debutant', 300, 600), ('redaction_web', 'confirme', 600, 1200), ('redaction_web', 'expert', 1200, 2200)
on conflict (mission_type, level) do nothing;

insert into settings (key, value) values ('commission_percent', '15') on conflict (key) do nothing;
