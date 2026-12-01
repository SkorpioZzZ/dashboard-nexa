const { pool } = require('../db')

async function hasProjectPermission(userId, projectId, permission) {
  const roles = {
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

  if (!Object.hasOwn(roles, permission)) return false

  const allowedRoles = roles[permission]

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

module.exports = { hasProjectPermission }
