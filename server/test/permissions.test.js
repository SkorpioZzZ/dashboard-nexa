const request = require('supertest')
const app = require('../src/server')
const { pool } = require('../src/db')
const { users, projectIds, taskIds, password } = require('./setup')

let authCookies

async function loginAs(user) {
  const response = await request(app).post('/api/auth/login').send({ email: user.email, password })
  expect(response.status).toBe(200)
  return response.headers['set-cookie'][0].split(';')[0]
}

function authenticated(user, method, path) {
  return request(app)[method](path).set('Cookie', authCookies[user.id])
}

beforeEach(async () => {
  if (!authCookies) {
    authCookies = {}
    for (const user of Object.values(users)) authCookies[user.id] = await loginAs(user)
  }
})

const projectBody = { name: 'Updated project' }
const taskBody = { title: 'Updated task' }
const newTask = { title: 'New task', projectId: projectIds.shared }

describe('permissions API', () => {
  test('requires a valid session for workspace and mutation routes', async () => {
    const responses = await Promise.all([
      request(app).get('/api/projects'),
      request(app).get('/api/tasks'),
      request(app).get('/api/activity'),
      request(app).post('/api/projects').send({ name: 'No session' }),
      request(app).post('/api/tasks').send(newTask),
      request(app).patch(`/api/projects/${projectIds.shared}`).send(projectBody),
      request(app).delete(`/api/tasks/${taskIds.shared}`),
    ])
    expect(responses.map((response) => response.status)).toEqual(Array(7).fill(401))
  })

  test('limits projects, tasks and activity to owned or shared data', async () => {
    const ownerCookie = await loginAs(users.owner)
    const outsiderCookie = await loginAs(users.outsider)
    const ownerProjects = await request(app).get('/api/projects').set('Cookie', ownerCookie)
    const outsiderProjects = await request(app).get('/api/projects').set('Cookie', outsiderCookie)
    const ownerTasks = await request(app).get('/api/tasks').set('Cookie', ownerCookie)
    const outsiderTasks = await request(app).get('/api/tasks').set('Cookie', outsiderCookie)
    const ownerActivity = await request(app).get('/api/activity').set('Cookie', ownerCookie)
    const outsiderActivity = await request(app).get('/api/activity').set('Cookie', outsiderCookie)

    expect(ownerProjects.body.map(({ id }) => id).sort()).toEqual(
      [projectIds.shared, projectIds.destination].sort()
    )
    expect(outsiderProjects.body.map(({ id }) => id)).toEqual(['private-project'])
    expect(ownerTasks.body.map(({ id }) => id)).toEqual([taskIds.shared])
    expect(outsiderTasks.body.map(({ id }) => id)).toEqual([taskIds.private])
    expect(ownerActivity.body).toHaveLength(1)
    expect(outsiderActivity.body).toHaveLength(1)
  })

  test.each([
    ['reader', 'lecteur'],
    ['contributor', 'developpeur'],
    ['editor', 'responsable'],
  ])('allows %s to read shared project and task', async (key, role) => {
    const cookie = await loginAs(users[key])
    const projects = await request(app).get('/api/projects').set('Cookie', cookie)
    const tasks = await request(app).get('/api/tasks').set('Cookie', cookie)
    expect(projects.body).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: projectIds.shared, role })])
    )
    expect(tasks.body).toEqual([expect.objectContaining({ id: taskIds.shared })])
  })

  test.each([
    ['owner', 201],
    ['reader', 403],
    ['contributor', 201],
    ['editor', 201],
    ['outsider', 403],
  ])('applies task creation permission for %s', async (key, status) => {
    const response = await authenticated(users[key], 'post', '/api/tasks').send(newTask)
    expect(response.status).toBe(status)
  })

  test.each([
    ['owner', 200],
    ['reader', 403],
    ['contributor', 200],
    ['editor', 200],
    ['outsider', 404],
  ])('applies task update permission for %s', async (key, status) => {
    const response = await authenticated(users[key], 'patch', `/api/tasks/${taskIds.shared}`).send(
      taskBody
    )
    expect(response.status).toBe(status)
  })

  test.each([
    ['owner', 204],
    ['reader', 403],
    ['contributor', 403],
    ['editor', 204],
    ['outsider', 404],
  ])('applies task deletion permission for %s', async (key, status) => {
    const response = await authenticated(users[key], 'delete', `/api/tasks/${taskIds.shared}`)
    expect(response.status).toBe(status)
  })

  test('applies project modification and deletion permissions by role', async () => {
    for (const key of ['reader', 'contributor']) {
      expect(
        (
          await authenticated(users[key], 'patch', `/api/projects/${projectIds.shared}`).send(
            projectBody
          )
        ).status
      ).toBe(403)

      expect(
        (await authenticated(users[key], 'delete', `/api/projects/${projectIds.shared}`)).status
      ).toBe(403)
    }

    expect(
      (
        await authenticated(users.editor, 'patch', `/api/projects/${projectIds.shared}`).send(
          projectBody
        )
      ).status
    ).toBe(200)

    expect(
      (await authenticated(users.editor, 'delete', `/api/projects/${projectIds.shared}`)).status
    ).toBe(403)

    expect(
      (
        await authenticated(users.owner, 'patch', `/api/projects/${projectIds.shared}`).send(
          projectBody
        )
      ).status
    ).toBe(200)

    expect(
      (await authenticated(users.owner, 'delete', `/api/projects/${projectIds.shared}`)).status
    ).toBe(204)
  })

  test('restricts role administration and project deletion to administrators', async () => {
    // Un responsable peut gérer les membres, mais pas attribuer le rôle administrateur.
    const forbiddenPromotion = await authenticated(
      users.editor,
      'patch',
      `/api/projects/${projectIds.shared}/members/${users.outsider.id}`
    ).send({ role: 'administrateur' })

    expect(forbiddenPromotion.status).toBe(403)

    // Un responsable ne peut pas supprimer le projet.
    const forbiddenDeletion = await authenticated(
      users.editor,
      'delete',
      `/api/projects/${projectIds.shared}`
    )

    expect(forbiddenDeletion.status).toBe(403)

    // L'administrateur ajoute d'abord l'utilisateur comme lecteur.
    const invitation = await authenticated(
      users.admin,
      'post',
      `/api/projects/${projectIds.shared}/members`
    ).send({
      email: users.outsider.email,
      role: 'lecteur',
    })

    expect(invitation.status).toBe(201)

    // L'administrateur peut ensuite modifier son rôle.
    const promotion = await authenticated(
      users.admin,
      'patch',
      `/api/projects/${projectIds.shared}/members/${users.outsider.id}`
    ).send({ role: 'developpeur' })

    expect(promotion.status).toBe(200)
    expect(promotion.body.role).toBe('developpeur')

    const deletion = await authenticated(
      users.admin,
      'delete',
      `/api/projects/${projectIds.shared}`
    )

    expect(deletion.status).toBe(204)
  })

  test('ignores client-supplied ids so projects of other users cannot collide', async () => {
    const created = await authenticated(users.outsider, 'post', '/api/projects').send({
      id: projectIds.shared,
      name: 'Collision attempt',
    })
    expect(created.status).toBe(201)
    expect(created.body.id).not.toBe(projectIds.shared)

    const stillThere = await authenticated(users.owner, 'get', '/api/projects')
    expect(stillThere.body.map(({ id }) => id)).toContain(projectIds.shared)

    const crossDelete = await authenticated(
      users.outsider,
      'delete',
      `/api/projects/${projectIds.shared}`
    )
    expect(crossDelete.status).toBe(403)
  })

  test('attributes project edits to the actor and shows them to the owner', async () => {
    const edit = await authenticated(
      users.editor,
      'patch',
      `/api/projects/${projectIds.shared}`
    ).send(projectBody)
    expect(edit.status).toBe(200)

    const activity = await authenticated(users.owner, 'get', '/api/activity')
    expect(activity.body[0]).toMatchObject({
      action: 'a modifié le projet',
      actorName: users.editor.name,
    })
  })

  test('keeps the requested assignee when creating a task', async () => {
    const assigned = await authenticated(users.owner, 'post', '/api/tasks').send({
      ...newTask,
      person: 'Camille Bernard',
    })
    expect(assigned.status).toBe(201)
    expect(assigned.body.person).toBe('Camille Bernard')

    const unassigned = await authenticated(users.owner, 'post', '/api/tasks').send(newTask)
    expect(unassigned.body.person).toBe(users.owner.name)
  })

  test('prevents a manager from downgrading an existing member by re-sharing', async () => {
    const blocked = await authenticated(
      users.editor,
      'post',
      `/api/projects/${projectIds.shared}/members`
    ).send({ email: users.admin.email, role: 'lecteur' })
    expect(blocked.status).toBe(409)

    const { rows } = await pool.query(
      'SELECT role FROM project_members WHERE project_id=$1 AND member_user_id=$2',
      [projectIds.shared, users.admin.id]
    )
    expect(rows[0].role).toBe('administrateur')
  })

  test('prevents a manager from removing an administrator', async () => {
    const forbidden = await authenticated(
      users.editor,
      'delete',
      `/api/projects/${projectIds.shared}/members/${users.admin.id}`
    )
    expect(forbidden.status).toBe(403)

    const allowed = await authenticated(
      users.admin,
      'delete',
      `/api/projects/${projectIds.shared}/members/${users.editor.id}`
    )
    expect(allowed.status).toBe(204)
  })

  test('moves a task into a project owned by another user', async () => {
    await pool.query(
      "INSERT INTO project_members(owner_user_id,project_id,member_user_id,role) VALUES($1,'private-project',$2,'developpeur')",
      [users.outsider.id, users.owner.id]
    )
    const moved = await authenticated(users.owner, 'patch', `/api/tasks/${taskIds.shared}`).send({
      projectId: 'private-project',
    })
    expect(moved.status).toBe(200)
    expect(moved.body.projectId).toBe('private-project')

    const outsiderTasks = await authenticated(users.outsider, 'get', '/api/tasks')
    expect(outsiderTasks.body.map(({ id }) => id)).toContain(taskIds.shared)
  })

  test('permits task moves only when the member has edit access to both projects', async () => {
    const contributorCookie = await loginAs(users.contributor)
    const forbiddenMove = await request(app)
      .patch(`/api/tasks/${taskIds.shared}`)
      .set('Cookie', contributorCookie)
      .send({ projectId: projectIds.destination })
    expect(forbiddenMove.status).toBe(403)

    await pool.query(
      'INSERT INTO project_members(owner_user_id,project_id,member_user_id,role) VALUES($1,$2,$3,$4)',
      [users.owner.id, projectIds.destination, users.contributor.id, 'developpeur']
    )
    const allowedMove = await request(app)
      .patch(`/api/tasks/${taskIds.shared}`)
      .set('Cookie', contributorCookie)
      .send({ projectId: projectIds.destination })
    expect(allowedMove.status).toBe(200)
    expect(allowedMove.body.projectId).toBe(projectIds.destination)
  })

  test('returns the existing not-found responses for absent or inaccessible resources', async () => {
    expect(
      (await authenticated(users.owner, 'patch', '/api/tasks/missing-task').send(taskBody)).status
    ).toBe(404)
    expect((await authenticated(users.owner, 'delete', '/api/tasks/missing-task')).status).toBe(404)
    expect(
      (await authenticated(users.owner, 'patch', '/api/projects/missing-project').send(projectBody))
        .status
    ).toBe(403)
    expect(
      (await authenticated(users.owner, 'delete', '/api/projects/missing-project')).status
    ).toBe(403)
    expect(
      (await authenticated(users.outsider, 'patch', `/api/tasks/${taskIds.shared}`).send(taskBody))
        .status
    ).toBe(404)
    expect(
      (
        await authenticated(users.outsider, 'patch', `/api/projects/${projectIds.shared}`).send(
          projectBody
        )
      ).status
    ).toBe(403)
    expect(
      (
        await authenticated(
          users.owner,
          'patch',
          `/api/projects/${projectIds.shared}/members/not-a-uuid`
        ).send({ role: 'lecteur' })
      ).status
    ).toBe(400)
    expect(
      (
        await authenticated(
          users.owner,
          'delete',
          `/api/projects/${projectIds.shared}/members/not-a-uuid`
        )
      ).status
    ).toBe(400)
  })
})
