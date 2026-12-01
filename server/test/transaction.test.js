const { pool, withTransaction } = require('../src/db')
const { users } = require('./setup')

describe('withTransaction', () => {
  test('commits all writes when the callback succeeds', async () => {
    await withTransaction(async (db) => {
      await db.query("INSERT INTO projects(user_id,id,name) VALUES($1,'tx-ok','Committed')", [
        users.owner.id,
      ])
    })
    const { rowCount } = await pool.query("SELECT 1 FROM projects WHERE id='tx-ok'")
    expect(rowCount).toBe(1)
  })

  test('rolls back every write when the callback throws', async () => {
    await expect(
      withTransaction(async (db) => {
        await db.query("INSERT INTO projects(user_id,id,name) VALUES($1,'tx-ko','Rolled back')", [
          users.owner.id,
        ])
        throw new Error('boom')
      })
    ).rejects.toThrow('boom')
    const { rowCount } = await pool.query("SELECT 1 FROM projects WHERE id='tx-ko'")
    expect(rowCount).toBe(0)
  })
})
