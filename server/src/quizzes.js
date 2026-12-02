const crypto = require('node:crypto')

const quizCategories = [
  {
    id: 'culture',
    name: 'Culture générale',
    description: 'Un petit tour du monde, des sciences et des idées.',
    icon: '🌍',
    questions: [
      {
        id: 'culture-1',
        prompt: 'Quelle est la capitale du Canada ?',
        choices: ['Toronto', 'Ottawa', 'Vancouver', 'Montréal'],
        answer: 1,
      },
      {
        id: 'culture-2',
        prompt: 'Combien de côtés possède un hexagone ?',
        choices: ['Cinq', 'Six', 'Sept', 'Huit'],
        answer: 1,
      },
      {
        id: 'culture-3',
        prompt: 'Quelle planète est surnommée la planète rouge ?',
        choices: ['Vénus', 'Jupiter', 'Mars', 'Mercure'],
        answer: 2,
      },
      {
        id: 'culture-4',
        prompt: 'Quel est le plus grand océan du monde ?',
        choices: ['Atlantique', 'Indien', 'Arctique', 'Pacifique'],
        answer: 3,
      },
      {
        id: 'culture-5',
        prompt: 'Qui a peint La Joconde ?',
        choices: ['Claude Monet', 'Léonard de Vinci', 'Pablo Picasso', 'Vincent van Gogh'],
        answer: 1,
      },
      {
        id: 'culture-6',
        prompt: 'Quel gaz les plantes absorbent-elles principalement pour la photosynthèse ?',
        choices: ['Oxygène', 'Azote', 'Dioxyde de carbone', 'Hélium'],
        answer: 2,
      },
      {
        id: 'culture-7',
        prompt: 'Dans quel pays se trouve la ville de Kyoto ?',
        choices: ['Chine', 'Japon', 'Corée du Sud', 'Thaïlande'],
        answer: 1,
      },
      {
        id: 'culture-8',
        prompt: 'Combien de minutes y a-t-il dans deux heures et demie ?',
        choices: ['120', '135', '150', '180'],
        answer: 2,
      },
    ],
  },
  {
    id: 'numerique',
    name: 'Numérique & travail',
    description: 'Les bons réflexes du quotidien numérique.',
    icon: '💡',
    questions: [
      {
        id: 'numerique-1',
        prompt: 'Que faut-il faire avant de cliquer sur un lien inattendu reçu par e-mail ?',
        choices: [
          'Vérifier l’adresse de l’expéditeur et le lien',
          'Le transférer à toute l’équipe',
          'Répondre avec son mot de passe',
          'Le télécharger immédiatement',
        ],
        answer: 0,
      },
      {
        id: 'numerique-2',
        prompt: 'Quel est le meilleur usage d’un gestionnaire de mots de passe ?',
        choices: [
          'Partager un mot de passe unique avec toute l’équipe',
          'Créer et conserver des mots de passe uniques',
          'Remplacer toutes les mises à jour',
          'Envoyer ses identifiants par e-mail',
        ],
        answer: 1,
      },
      {
        id: 'numerique-3',
        prompt: 'Que signifie « sauvegarder » un fichier ?',
        choices: [
          'Le renommer',
          'Enregistrer une copie récupérable de ses données',
          'Le déplacer dans la corbeille',
          'Le rendre public',
        ],
        answer: 1,
      },
      {
        id: 'numerique-4',
        prompt: 'Quel raccourci clavier sert généralement à copier un élément ?',
        choices: ['Ctrl/Cmd + Z', 'Ctrl/Cmd + C', 'Ctrl/Cmd + P', 'Ctrl/Cmd + S'],
        answer: 1,
      },
      {
        id: 'numerique-5',
        prompt: 'Pourquoi activer la double authentification sur un compte ?',
        choices: [
          'Pour ajouter une vérification lors de la connexion',
          'Pour éviter de sauvegarder ses fichiers',
          'Pour partager son compte plus facilement',
          'Pour désactiver son mot de passe',
        ],
        answer: 0,
      },
      {
        id: 'numerique-6',
        prompt: 'Quelle information est la plus sensible à partager en ligne ?',
        choices: [
          'Une recette de cuisine',
          'Un mot de passe',
          'Un conseil de lecture',
          'La météo du jour',
        ],
        answer: 1,
      },
      {
        id: 'numerique-7',
        prompt: 'À quoi sert principalement une mise à jour logicielle ?',
        choices: [
          'À corriger des problèmes et améliorer le logiciel',
          'À supprimer automatiquement tous ses documents',
          'À augmenter la luminosité de l’écran',
          'À remplacer sa connexion Internet',
        ],
        answer: 0,
      },
      {
        id: 'numerique-8',
        prompt: 'Quel format est généralement pratique pour partager un document en lecture ?',
        choices: ['PDF', 'Fichier temporaire', 'Capture floue', 'Mot de passe en clair'],
        answer: 0,
      },
    ],
  },
  {
    id: 'pause',
    name: 'Pause & bien-être',
    description: 'Des idées simples pour recharger les batteries.',
    icon: '☕',
    questions: [
      {
        id: 'pause-1',
        prompt: 'Quelle est une bonne façon de faire une vraie pause écran ?',
        choices: [
          'Regarder un autre écran',
          'Se lever et regarder au loin quelques instants',
          'Lire ses notifications sans s’arrêter',
          'Garder exactement la même posture',
        ],
        answer: 1,
      },
      {
        id: 'pause-2',
        prompt: 'Quel réflexe aide à rendre une réunion plus efficace ?',
        choices: [
          'Définir un objectif et un ordre du jour',
          'Inviter tout le carnet d’adresses',
          'Ne pas préciser l’heure de fin',
          'Éviter de noter les décisions',
        ],
        answer: 0,
      },
      {
        id: 'pause-3',
        prompt: 'Que faire si une tâche semble trop importante pour commencer ?',
        choices: [
          'Attendre qu’elle disparaisse',
          'La découper en étapes plus petites',
          'Ouvrir plusieurs tâches à la fois',
          'Supprimer toutes ses notes',
        ],
        answer: 1,
      },
      {
        id: 'pause-4',
        prompt: 'Quel comportement favorise une bonne écoute en équipe ?',
        choices: [
          'Laisser son interlocuteur terminer',
          'Préparer sa réponse sans écouter',
          'Interrompre dès qu’on a une idée',
          'Consulter son téléphone pendant l’échange',
        ],
        answer: 0,
      },
      {
        id: 'pause-5',
        prompt: 'Pour mieux se concentrer, que peut-on faire avec les notifications ?',
        choices: [
          'Les activer toutes au maximum',
          'Les désactiver ou les regrouper pendant un temps dédié',
          'Les transférer à ses collègues',
          'Garder chaque application ouverte',
        ],
        answer: 1,
      },
      {
        id: 'pause-6',
        prompt: 'Quel est un objectif utile pour une pause déjeuner ?',
        choices: [
          'Prendre un moment pour s’éloigner du travail',
          'Répondre à tous ses messages en mangeant',
          'Planifier une réunion supplémentaire',
          'Rester devant son écran sans interruption',
        ],
        answer: 0,
      },
      {
        id: 'pause-7',
        prompt: 'Comment clarifier une demande qui manque de détails ?',
        choices: [
          'Faire une supposition et ne rien dire',
          'Poser une question sur le résultat attendu',
          'Ignorer la demande',
          'La transmettre sans contexte',
        ],
        answer: 1,
      },
      {
        id: 'pause-8',
        prompt: 'Quelle pratique aide à terminer sa journée plus sereinement ?',
        choices: [
          'Noter les prochaines priorités',
          'Laisser toutes les tâches ouvertes',
          'Supprimer son agenda',
          'Commencer plusieurs nouveaux sujets',
        ],
        answer: 0,
      },
    ],
  },
]

const questionsById = new Map(
  quizCategories.flatMap((category) =>
    category.questions.map((question) => [question.id, question])
  )
)

function pickQuestions(categoryId, count) {
  const category = quizCategories.find((item) => item.id === categoryId)
  if (!category) return null

  const questions = [...category.questions]
  for (let index = questions.length - 1; index > 0; index -= 1) {
    const swapIndex = crypto.randomInt(index + 1)
    ;[questions[index], questions[swapIndex]] = [questions[swapIndex], questions[index]]
  }
  return questions.slice(0, count)
}

function toPublicQuestion(question) {
  return {
    id: question.id,
    prompt: question.prompt,
    choices: question.choices,
  }
}

module.exports = {
  quizCategories,
  pickQuestions,
  questionsById,
  toPublicQuestion,
}
