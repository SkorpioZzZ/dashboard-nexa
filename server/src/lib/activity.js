const { pool } = require('../db')

// userId = propriétaire du projet (qui voit l'événement), actorId = auteur de l'action.
async function recordActivity(userId, actorId, projectId, entityName, action) {
  await pool.query(
    'INSERT INTO activity_events(user_id,actor_user_id,project_id,entity_name,action) VALUES($1,$2,$3,$4,$5)',
    [userId, actorId, projectId, entityName, action]
  )
}

module.exports = { recordActivity }
