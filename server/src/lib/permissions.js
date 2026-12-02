const { pool } = require('../db')

// Pour chaque droit, la liste des rôles du projet qui l'ont.
const ROLE_PERMISSIONS = {
  can_view_project: ['lecteur', 'developpeur', 'responsable', 'administrateur'],
  can_create_tasks: ['developpeur', 'responsable', 'administrateur'],
  can_edit_tasks: ['developpeur', 'responsable', 'administrateur'],
  can_delete_tasks: ['responsable', 'administrateur'],
  can_assign_tasks: ['developpeur', 'responsable', 'administrateur'],
  can_edit_project: ['responsable', 'administrateur'],
  can_manage_members: ['responsable', 'administrateur'],
  can_manage_roles: ['administrateur'],
  can_delete_project: ['administrateur'],
}

// Droits effectifs d'un rôle ; le propriétaire du projet les a tous.
function permissionsFor(role, isOwner = false) {
  return Object.fromEntries(
    Object.entries(ROLE_PERMISSIONS).map(([permission, roles]) => [
      permission,
      isOwner || roles.includes(role),
    ])
  )
}

// Vérifie en base que l'utilisateur est propriétaire ou membre du projet avec un rôle autorisé.
async function hasProjectPermission(userId, projectId, permission) {
  if (!Object.hasOwn(ROLE_PERMISSIONS, permission)) return false

  const allowedRoles = ROLE_PERMISSIONS[permission]

  const { rows } = await pool.query(
    `SELECT (
      p.user_id = $1 OR pm.role = ANY($3::text[])
    ) AS allowed
    FROM projects p
    LEFT JOIN project_members pm
      ON pm.owner_user_id = p.user_id
      AND pm.project_id = p.id
      AND pm.member_user_id = $1
    WHERE p.id = $2
      AND (p.user_id = $1 OR pm.member_user_id = $1)`,
    [userId, projectId, allowedRoles]
  )

  return rows[0]?.allowed === true
}

module.exports = { hasProjectPermission, permissionsFor, ROLE_PERMISSIONS }
