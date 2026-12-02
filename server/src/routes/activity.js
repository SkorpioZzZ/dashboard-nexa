const express = require('express')
const { z } = require('zod')
const { pool } = require('../db')
const { asyncRoute } = require('../lib/http')
const { requireAuth } = require('../middleware/auth')

const router = express.Router()

// Pagination : 30 éléments par défaut, 100 au maximum.
const DEFAULT_LIMIT = 30
const MAX_LIMIT = 100
const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
  before: z
    .string()
    .regex(/^\d{1,18}$/)
    .optional(),
})

// Renvoie le journal d'activité récent (créations, modifications, etc.).
router.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const query = pagination.safeParse(req.query)
    if (!query.success)
      return res.status(400).json({ error: 'Paramètres de pagination invalides.' })
    const { rows } = await pool.query(
      `SELECT e.id,e.entity_name AS "entityName",e.action,e.project_id AS "projectId",u.name AS "actorName",e.created_at AS "createdAt"
    FROM activity_events e JOIN users u ON u.id=e.actor_user_id
    WHERE (e.user_id=$1 OR (e.project_id IS NOT NULL AND EXISTS (SELECT 1 FROM project_members pm WHERE pm.owner_user_id=e.user_id AND pm.project_id=e.project_id AND pm.member_user_id=$1)))
      AND ($2::bigint IS NULL OR e.id < $2::bigint)
    ORDER BY e.id DESC
    LIMIT $3`,
      [req.userId, query.data.before ?? null, query.data.limit]
    )
    res.json(rows)
  })
)

module.exports = router
