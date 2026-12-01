const express = require('express')
const { pool } = require('../db')
const { asyncRoute } = require('../lib/http')
const { requireAuth } = require('../middleware/auth')

const router = express.Router()

router.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT e.id,e.entity_name AS "entityName",e.action,e.project_id AS "projectId",u.name AS "actorName",e.created_at AS "createdAt"
    FROM activity_events e JOIN users u ON u.id=e.actor_user_id
    WHERE e.user_id=$1 OR (e.project_id IS NOT NULL AND EXISTS (SELECT 1 FROM project_members pm WHERE pm.owner_user_id=e.user_id AND pm.project_id=e.project_id AND pm.member_user_id=$1))
    ORDER BY e.created_at DESC,e.id DESC`,
      [req.userId]
    )
    res.json(rows)
  })
)

module.exports = router
