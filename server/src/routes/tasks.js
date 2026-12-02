const crypto = require('node:crypto')
const express = require('express')
const { z } = require('zod')
const { pool, withTransaction } = require('../db')
const { asyncRoute } = require('../lib/http')
const { recordActivity } = require('../lib/activity')
const { hasProjectPermission } = require('../lib/permissions')
const { requireAuth } = require('../middleware/auth')

const router = express.Router()

// Données acceptées pour créer / modifier une tâche (validées avec Zod).
const taskInput = z.object({
  title: z.string().trim().min(1).max(300),
  projectId: z.string().min(1).max(100),
  person: z.string().max(160).default(''),
  due: z.string().date().nullable().optional(),
  status: z.enum(['À faire', 'En cours', 'En revue', 'Terminé']).default('À faire'),
  color: z.string().max(32).default('purple'),
})

// Zod 4 applique les `.default()` même via `.partial()` : un PATCH {status} remettait
// person à '' et color à 'purple'. Le schéma de modification n'a donc aucun défaut.
const taskPatchInput = z.object({
  title: taskInput.shape.title.optional(),
  projectId: taskInput.shape.projectId.optional(),
  person: z.string().max(160).optional(),
  due: z.string().date().nullable().optional(),
  status: z.enum(['À faire', 'En cours', 'En revue', 'Terminé']).optional(),
  color: z.string().max(32).optional(),
})

// Liste les tâches des projets auxquels l'utilisateur a accès.
router.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT t.id,t.title,t.project_id AS "projectId",t.person,to_char(t.due,'YYYY-MM-DD') AS due,t.status,t.color FROM tasks t
    WHERE EXISTS (SELECT 1 FROM projects p WHERE p.user_id=t.user_id AND p.id=t.project_id AND (p.user_id=$1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.owner_user_id=p.user_id AND pm.project_id=p.id AND pm.member_user_id=$1))) ORDER BY t.created_at,t.id`,
      [req.userId]
    )
    res.json(rows)
  })
)
// Crée une tâche (droit « créer des tâches » requis sur le projet).
router.post(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = taskInput.safeParse(req.body)
    if (!input.success)
      return res.status(400).json({ error: 'Informations de la tâche invalides.' })
    const task = { id: crypto.randomUUID(), ...input.data }
    if (!(await hasProjectPermission(req.userId, task.projectId, 'can_create_tasks')))
      return res
        .status(403)
        .json({ error: 'Vous n’avez pas l’autorisation de créer des tâches dans ce projet.' })
    const owner = await pool.query(
      'SELECT user_id FROM projects WHERE id=$1 AND (user_id=$2 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.owner_user_id=projects.user_id AND pm.project_id=projects.id AND pm.member_user_id=$2))',
      [task.projectId, req.userId]
    )
    if (!owner.rowCount) return res.status(404).json({ error: 'Projet introuvable.' })
    const created = await withTransaction(async (db) => {
      const { rows } = await db.query(
        `INSERT INTO tasks(user_id,id,project_id,title,person,due,status,color)
    SELECT $1,$2,$3,$4,COALESCE(NULLIF($9,''),u.name),$5,$6,$7 FROM users u WHERE u.id=$8
    RETURNING id,title,project_id AS "projectId",person,to_char(due,'YYYY-MM-DD') AS due,status,color`,
        [
          owner.rows[0].user_id,
          task.id,
          task.projectId,
          task.title,
          task.due || null,
          task.status,
          task.color,
          req.userId,
          task.person.trim(),
        ]
      )
      await recordActivity(
        owner.rows[0].user_id,
        req.userId,
        task.projectId,
        task.title,
        'a créé la tâche',
        db
      )
      return rows[0]
    })
    res.status(201).json(created)
  })
)
// Modifie une tâche ; seuls les champs envoyés sont changés.
router.patch(
  '/:id',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = taskPatchInput.safeParse(req.body)
    if (!input.success || Object.keys(input.data || {}).length === 0)
      return res.status(400).json({ error: 'Informations de la tâche invalides.' })
    const current = await pool.query(
      `SELECT t.id,t.user_id AS "ownerId",t.title,t.project_id AS "projectId",t.person,to_char(t.due,'YYYY-MM-DD') AS due,t.status,t.color FROM tasks t WHERE t.id=$1 AND (t.user_id=$2 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.owner_user_id=t.user_id AND pm.project_id=t.project_id AND pm.member_user_id=$2))`,
      [req.params.id, req.userId]
    )
    if (!current.rows[0]) return res.status(404).json({ error: 'Tâche introuvable.' })
    if (!(await hasProjectPermission(req.userId, current.rows[0].projectId, 'can_edit_tasks')))
      return res
        .status(403)
        .json({ error: 'Vous n’avez pas l’autorisation de modifier les tâches de ce projet.' })
    const value = { ...current.rows[0], ...input.data }

    if (
      Object.hasOwn(input.data, 'projectId') &&
      input.data.projectId !== current.rows[0].projectId
    ) {
      const destinationProjectId = input.data.projectId

      const canEditDestination = await hasProjectPermission(
        req.userId,
        destinationProjectId,
        'can_edit_tasks'
      )

      if (!canEditDestination) {
        return res.status(403).json({
          error: 'Vous ne pouvez pas déplacer une tâche vers ce projet.',
        })
      }
    }

    if (
      Object.hasOwn(input.data, 'person') &&
      !(await hasProjectPermission(req.userId, current.rows[0].projectId, 'can_assign_tasks'))
    ) {
      return res.status(403).json({
        error: 'Vous n’avez pas l’autorisation d’assigner cette tâche.',
      })
    }

    if (!(await hasProjectPermission(req.userId, value.projectId, 'can_edit_tasks')))
      return res
        .status(403)
        .json({ error: 'Vous n’avez pas l’autorisation de modifier les tâches de ce projet.' })
    const destination = await pool.query(
      'SELECT user_id FROM projects WHERE id=$1 AND (user_id=$2 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.owner_user_id=projects.user_id AND pm.project_id=projects.id AND pm.member_user_id=$2))',
      [value.projectId, req.userId]
    )
    if (!destination.rows[0]) return res.status(404).json({ error: 'Projet introuvable.' })
    const newOwnerId = destination.rows[0].user_id
    const updated = await withTransaction(async (db) => {
      const { rows } = await db.query(
        'UPDATE tasks SET user_id=$9,project_id=$3,title=$4,person=$5,due=$6,status=$7,color=$8 WHERE user_id=$1 AND id=$2 RETURNING id,title,project_id AS "projectId",person,to_char(due,\'YYYY-MM-DD\') AS due,status,color',
        [
          current.rows[0].ownerId,
          req.params.id,
          value.projectId,
          value.title,
          value.person,
          value.due || null,
          value.status,
          value.color,
          newOwnerId,
        ]
      )
      await recordActivity(
        newOwnerId,
        req.userId,
        value.projectId,
        value.title,
        'a modifié la tâche',
        db
      )
      return rows[0]
    })
    res.json(updated)
  })
)
// Supprime une tâche (droit « supprimer des tâches » requis).
router.delete(
  '/:id',
  requireAuth,
  asyncRoute(async (req, res) => {
    const task = await pool.query(
      `SELECT t.user_id AS "ownerId",t.title,t.project_id AS "projectId" FROM tasks t WHERE t.id=$1 AND (t.user_id=$2 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.owner_user_id=t.user_id AND pm.project_id=t.project_id AND pm.member_user_id=$2))`,
      [req.params.id, req.userId]
    )
    if (
      task.rows[0] &&
      !(await hasProjectPermission(req.userId, task.rows[0].projectId, 'can_delete_tasks'))
    )
      return res
        .status(403)
        .json({ error: 'Vous n’avez pas l’autorisation de supprimer les tâches de ce projet.' })
    const deleted = await withTransaction(async (db) => {
      const { rowCount } = await db.query('DELETE FROM tasks WHERE user_id=$1 AND id=$2', [
        task.rows[0]?.ownerId || req.userId,
        req.params.id,
      ])
      if (!rowCount) return false
      await recordActivity(
        task.rows[0].ownerId,
        req.userId,
        task.rows[0].projectId,
        task.rows[0].title,
        'a supprimé la tâche',
        db
      )
      return true
    })
    if (!deleted) return res.status(404).json({ error: 'Tâche introuvable.' })
    res.status(204).end()
  })
)

module.exports = router
