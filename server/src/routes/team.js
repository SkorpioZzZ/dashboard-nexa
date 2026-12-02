const express = require('express')
const { z } = require('zod')
const { pool } = require('../db')
const { asyncRoute } = require('../lib/http')
const { requireAuth } = require('../middleware/auth')

const router = express.Router()

// Liste les membres de l'équipe de l'utilisateur.
router.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT tm.member_user_id AS id,
              u.name,
              u.email,
              tm.created_at AS "createdAt",
              COALESCE((
                SELECT json_agg(json_build_object('id', p.id, 'name', p.name, 'role', pm.role) ORDER BY p.name)
                FROM project_members pm
                JOIN projects p ON p.user_id = pm.owner_user_id AND p.id = pm.project_id
                WHERE pm.owner_user_id = tm.owner_user_id AND pm.member_user_id = tm.member_user_id
              ), '[]'::json) AS projects
       FROM team_members tm
       JOIN users u ON u.id = tm.member_user_id
       WHERE tm.owner_user_id = $1
       ORDER BY u.name`,
      [req.userId]
    )
    res.json(rows)
  })
)

// Ajoute une personne à l'équipe.
router.post(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = z
      .object({
        email: z.string().trim().email().max(254),
      })
      .safeParse(req.body)

    if (!input.success) {
      return res.status(400).json({
        error: 'Saisissez une adresse e-mail valide.',
      })
    }

    const email = input.data.email.toLowerCase()

    const { rows: users } = await pool.query(
      'SELECT id, name, email FROM users WHERE lower(email) = lower($1)',
      [email]
    )

    const user = users[0]

    if (!user) {
      return res.status(404).json({
        error: 'Aucun compte Nexa ne correspond à cette adresse e-mail.',
      })
    }

    if (user.id === req.userId) {
      return res.status(400).json({
        error: 'Vous ne pouvez pas vous ajouter vous-même à votre équipe.',
      })
    }

    const { rows: inserted } = await pool.query(
      `INSERT INTO team_members (owner_user_id, member_user_id)
       VALUES ($1, $2)
       ON CONFLICT (owner_user_id, member_user_id) DO NOTHING
       RETURNING member_user_id AS id`,
      [req.userId, user.id]
    )

    if (!inserted[0]) {
      return res.status(409).json({
        error: 'Cette personne est déjà dans votre équipe.',
      })
    }

    res.status(201).json({
      id: user.id,
      name: user.name,
      email: user.email,
    })
  })
)

// Retire une personne de l'équipe.
router.delete(
  '/:memberId',
  requireAuth,
  asyncRoute(async (req, res) => {
    const memberId = z.string().uuid().safeParse(req.params.memberId)

    if (!memberId.success) {
      return res.status(400).json({
        error: 'Identifiant du membre invalide.',
      })
    }

    const { rowCount } = await pool.query(
      `DELETE FROM team_members
       WHERE owner_user_id = $1 AND member_user_id = $2`,
      [req.userId, memberId.data]
    )

    if (!rowCount) {
      return res.status(404).json({
        error: 'Membre introuvable dans votre équipe.',
      })
    }

    res.status(204).end()
  })
)

module.exports = router
