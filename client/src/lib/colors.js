export const projectColors = [
  { value: 'purple', label: 'Améthyste' },
  { value: 'blue', label: 'Océan' },
  { value: 'green', label: 'Menthe' },
  { value: 'orange', label: 'Corail' },
  { value: 'pink', label: 'Framboise' },
  { value: 'teal', label: 'Lagune' },
]

export const colorThemes = [
  { value: 'violet', label: 'Violet', description: 'Créatif et lumineux' },
  { value: 'sunset', label: 'Coucher de soleil', description: 'Chaud et énergique' },
  { value: 'ocean', label: 'Océan', description: 'Frais et apaisant' },
  { value: 'forest', label: 'Forêt', description: 'Naturel et serein' },
]

const projectColorValues = new Set(projectColors.map(({ value }) => value))

export function getProjectColor(color) {
  return projectColorValues.has(color) ? color : 'purple'
}
