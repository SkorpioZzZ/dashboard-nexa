-- Les rôles se définissent par projet (project_members) ; l'équipe est un carnet d'adresses.
ALTER TABLE team_members DROP COLUMN IF EXISTS role;
