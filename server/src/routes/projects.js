const crypto = require('node:crypto')
const express = require('express')
const { z } = require('zod')
const { pool, withTransaction } = require('../db')
const { asyncRoute } = require('../lib/http')
const { recordActivity } = require('../lib/activity')
const { hasProjectPermission, permissionsFor } = require('../lib/permissions')
const { requireAuth } = require('../middleware/auth')

const router = express.Router()

// Données acceptées pour créer / modifier un projet.
const projectInput = z.object({
  name: z.string().trim().min(1).max(160),
  client: z.string().max(160).default(''),
  description: z.string().max(2000).default(''),
  due: z.string().date().nullable().optional(),
  color: z.string().max(32).default('purple'),
})

// Zod 4 applique les `.default()` même via `.partial()` : le schéma de PATCH n'en a aucun.
const projectPatchInput = z.object({
  name: projectInput.shape.name.optional(),
  client: z.string().max(160).optional(),
  description: z.string().max(2000).optional(),
  due: z.string().date().nullable().optional(),
  color: z.string().max(32).optional(),
})

// Rôles possibles d'un membre dans un projet.
const projectRole = z.enum(['lecteur', 'developpeur', 'responsable', 'administrateur'])

// Liste les projets de l'utilisateur (les siens et ceux où il est membre).
router.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT p.id,p.name,p.client,p.description,to_char(p.due,'YYYY-MM-DD') AS due,p.color,p.user_id=$1 AS "isOwner",COALESCE(my.role,'lecteur') AS role,
    COALESCE((SELECT json_agg(json_build_object('id',u.id,'name',u.name,'email',u.email,'role',pm.role) ORDER BY u.name) FROM project_members pm JOIN users u ON u.id=pm.member_user_id WHERE pm.owner_user_id=p.user_id AND pm.project_id=p.id),'[]'::json) AS members
    FROM projects p LEFT JOIN project_members my ON my.owner_user_id=p.user_id AND my.project_id=p.id AND my.member_user_id=$1 WHERE p.user_id=$1 OR my.member_user_id=$1 ORDER BY p.created_at,p.id`,
      [req.userId]
    )
    res.json(
      rows.map((project) => ({
        ...project,
        permissions: permissionsFor(project.role, project.isOwner),
      }))
    )
  })
)
// Crée un projet dont l'utilisateur est propriétaire.
router.post(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = projectInput.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Informations du projet invalides.' })
    // L'identifiant est toujours généré par le serveur : un identifiant fourni par le client
    // pourrait entrer en collision avec le projet d'un autre utilisateur.
    const project = { id: crypto.randomUUID(), ...input.data }
    const created = await withTransaction(async (db) => {
      const { rows } = await db.query(
        "INSERT INTO projects(user_id,id,name,client,description,due,color) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,client,description,to_char(due,'YYYY-MM-DD') AS due,color",
        [
          req.userId,
          project.id,
          project.name,
          project.client,
          project.description,
          project.due || null,
          project.color,
        ]
      )
      await recordActivity(req.userId, req.userId, project.id, project.name, 'a créé le projet', db)
      return rows[0]
    })
    res.status(201).json(created)
  })
)

// Modifie un projet (droit « modifier le projet » requis).
router.patch(
  '/:id',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = projectPatchInput.safeParse(req.body)

    if (!input.success || Object.keys(input.data || {}).length === 0) {
      return res.status(400).json({ error: 'Informations du projet invalides.' })
    }

    const allowed = await hasProjectPermission(req.userId, req.params.id, 'can_edit_project')

    if (!allowed) {
      return res.status(403).json({ error: 'Vous n’avez pas le droit de modifier ce projet.' })
    }

    const current = await pool.query(
      `SELECT p.id,p.user_id,p.name,p.client,p.description,to_char(p.due,'YYYY-MM-DD') AS due,p.color
       FROM projects p
       WHERE p.id=$1
         AND (p.user_id=$2 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.owner_user_id=p.user_id AND pm.project_id=p.id AND pm.member_user_id=$2))`,
      [req.params.id, req.userId]
    )

    if (!current.rows[0]) {
      return res.status(404).json({ error: 'Projet introuvable.' })
    }

    const project = current.rows[0]
    const value = { ...project, ...input.data }

    const updated = await withTransaction(async (db) => {
      const { rows } = await db.query(
        "UPDATE projects SET name=$3,client=$4,description=$5,due=$6,color=$7 WHERE user_id=$1 AND id=$2 RETURNING id,name,client,description,to_char(due,'YYYY-MM-DD') AS due,color",
        [
          project.user_id,
          req.params.id,
          value.name,
          value.client,
          value.description,
          value.due || null,
          value.color,
        ]
      )

      await recordActivity(
        project.user_id,
        req.userId,
        req.params.id,
        value.name,
        'a modifié le projet',
        db
      )
      return rows[0]
    })

    res.json(updated)
  })
)

// Supprime un projet (droit « supprimer le projet » requis).
router.delete(
  '/:id',
  requireAuth,
  asyncRoute(async (req, res) => {
    const allowed = await hasProjectPermission(req.userId, req.params.id, 'can_delete_project')

    if (!allowed) {
      return res.status(403).json({ error: 'Vous n’avez pas le droit de supprimer ce projet.' })
    }

    const project = await pool.query(
      `SELECT p.user_id,p.name FROM projects p
       WHERE p.id=$1
         AND (p.user_id=$2 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.owner_user_id=p.user_id AND pm.project_id=p.id AND pm.member_user_id=$2))`,
      [req.params.id, req.userId]
    )

    if (!project.rows[0]) {
      return res.status(404).json({ error: 'Projet introuvable.' })
    }

    const deleted = await withTransaction(async (db) => {
      const { rowCount } = await db.query('DELETE FROM projects WHERE user_id=$1 AND id=$2', [
        project.rows[0].user_id,
        req.params.id,
      ])
      if (!rowCount) return false
      await recordActivity(
        project.rows[0].user_id,
        req.userId,
        req.params.id,
        project.rows[0].name,
        'a supprimé le projet',
        db
      )
      return true
    })

    if (!deleted) {
      return res.status(404).json({ error: 'Projet introuvable.' })
    }

    res.status(204).end()
  })
)

// Ajoute un membre au projet avec un rôle.
router.post(
  '/:id/members',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = z
      .object({ email: z.string().trim().email().max(254), role: projectRole.default('lecteur') })
      .safeParse(req.body)
    if (!input.success)
      return res.status(400).json({ error: 'Saisissez une adresse e-mail valide.' })
    const allowed = await hasProjectPermission(req.userId, req.params.id, 'can_manage_members')

    if (!allowed) {
      return res.status(403).json({
        error: 'Vous n’avez pas le droit de gérer les membres de ce projet.',
      })
    }

    if (
      input.data.role !== 'lecteur' &&
      !(await hasProjectPermission(req.userId, req.params.id, 'can_manage_roles'))
    ) {
      return res.status(403).json({
        error: 'Seul le propriétaire ou un Administrateur peut attribuer ce rôle.',
      })
    }

    const project = await pool.query('SELECT id, user_id FROM projects WHERE id=$1', [
      req.params.id,
    ])
    if (!project.rowCount)
      return res
        .status(404)
        .json({ error: 'Projet introuvable ou vous n’en êtes pas propriétaire.' })
    const user = await pool.query('SELECT id,name,email FROM users WHERE email=$1', [
      input.data.email.toLowerCase(),
    ])
    if (!user.rowCount)
      return res
        .status(404)
        .json({ error: 'Aucun compte Nexa ne correspond à cette adresse e-mail.' })
    if (user.rows[0].id === req.userId)
      return res.status(400).json({ error: 'Vous êtes déjà propriétaire de ce projet.' })
    // Un membre existant ne peut être modifié que via PATCH (droit can_manage_roles) : sans cela,
    // un responsable pourrait rétrograder un administrateur en le « repartageant ».
    const existing = await pool.query(
      'SELECT 1 FROM project_members WHERE owner_user_id=$1 AND project_id=$2 AND member_user_id=$3',
      [project.rows[0].user_id, req.params.id, user.rows[0].id]
    )
    if (
      existing.rowCount &&
      !(await hasProjectPermission(req.userId, req.params.id, 'can_manage_roles'))
    ) {
      return res.status(409).json({
        error:
          'Cette personne a déjà accès au projet. Seul un Administrateur peut changer son rôle.',
      })
    }
    await pool.query(
      'INSERT INTO project_members(owner_user_id,project_id,member_user_id,role) VALUES($1,$2,$3,$4) ON CONFLICT (owner_user_id,project_id,member_user_id) DO UPDATE SET role=$4',
      [project.rows[0].user_id, req.params.id, user.rows[0].id, input.data.role]
    )
    res.status(201).json({ ...user.rows[0], role: input.data.role })
  })
)
// Change le rôle d'un membre du projet.
router.patch(
  '/:id/members/:memberId',
  requireAuth,
  asyncRoute(async (req, res) => {
    const memberId = z.string().uuid().safeParse(req.params.memberId)
    if (!memberId.success) return res.status(400).json({ error: 'Identifiant du membre invalide.' })
    const input = z.object({ role: projectRole }).safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Rôle invalide.' })
    const allowed = await hasProjectPermission(req.userId, req.params.id, 'can_manage_roles')

    if (!allowed) {
      return res.status(403).json({
        error: 'Vous n’avez pas le droit de modifier les rôles de ce projet.',
      })
    }

    const project = await pool.query('SELECT user_id FROM projects WHERE id=$1', [req.params.id])
    if (!project.rowCount) return res.status(404).json({ error: 'Projet introuvable.' })

    const { rows } = await pool.query(
      'UPDATE project_members SET role=$4 WHERE owner_user_id=$1 AND project_id=$2 AND member_user_id=$3 RETURNING role',
      [project.rows[0].user_id, req.params.id, memberId.data, input.data.role]
    )
    if (!rows[0]) return res.status(404).json({ error: 'Membre du projet introuvable.' })
    res.json(rows[0])
  })
)
// Retire un membre du projet.
router.delete(
  '/:id/members/:memberId',
  requireAuth,
  asyncRoute(async (req, res) => {
    const memberId = z.string().uuid().safeParse(req.params.memberId)
    if (!memberId.success) return res.status(400).json({ error: 'Identifiant du membre invalide.' })

    const allowed = await hasProjectPermission(req.userId, req.params.id, 'can_manage_members')

    if (!allowed) {
      return res.status(403).json({
        error: 'Vous n’avez pas le droit de gérer les membres de ce projet.',
      })
    }

    const project = await pool.query('SELECT user_id FROM projects WHERE id=$1', [req.params.id])

    if (!project.rowCount) {
      return res.status(404).json({ error: 'Projet introuvable.' })
    }

    const target = await pool.query(
      'SELECT role FROM project_members WHERE owner_user_id=$1 AND project_id=$2 AND member_user_id=$3',
      [project.rows[0].user_id, req.params.id, memberId.data]
    )
    if (
      ['responsable', 'administrateur'].includes(target.rows[0]?.role) &&
      !(await hasProjectPermission(req.userId, req.params.id, 'can_manage_roles'))
    ) {
      return res.status(403).json({
        error: 'Seul le propriétaire ou un Administrateur peut retirer ce membre.',
      })
    }

    const { rowCount } = await pool.query(
      'DELETE FROM project_members WHERE owner_user_id=$1 AND project_id=$2 AND member_user_id=$3',
      [project.rows[0].user_id, req.params.id, memberId.data]
    )
    if (!rowCount) return res.status(404).json({ error: 'Membre du projet introuvable.' })
    res.status(204).end()
  })
)

module.exports = router
