-- Les droits se déduisent uniquement de project_members.role (server/src/lib/permissions.js).
ALTER TABLE project_members DROP COLUMN IF EXISTS can_create_tasks;
ALTER TABLE project_members DROP COLUMN IF EXISTS can_edit_tasks;
ALTER TABLE project_members DROP COLUMN IF EXISTS can_delete_tasks;
