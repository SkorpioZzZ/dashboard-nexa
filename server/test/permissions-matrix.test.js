const { permissionsFor, ROLE_PERMISSIONS } = require('../src/lib/permissions')

const roles = ['lecteur', 'developpeur', 'responsable', 'administrateur']

describe('matrice des rôles', () => {
  test.each(roles)('permissionsFor(%s) reflète ROLE_PERMISSIONS', (role) => {
    for (const [permission, allowed] of Object.entries(ROLE_PERMISSIONS)) {
      expect(permissionsFor(role)[permission]).toBe(allowed.includes(role))
    }
  })

  test('le lecteur est en lecture seule et seul l’administrateur gère les rôles', () => {
    const reader = permissionsFor('lecteur')
    expect(reader.can_view_project).toBe(true)
    expect(Object.entries(reader).filter(([k, v]) => v && k !== 'can_view_project')).toEqual([])
    expect(roles.filter((role) => permissionsFor(role).can_manage_roles)).toEqual([
      'administrateur',
    ])
  })

  test('le propriétaire a tous les droits', () => {
    expect(Object.values(permissionsFor('lecteur', true)).every(Boolean)).toBe(true)
  })
})
