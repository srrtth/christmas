/**
 * Single source of truth for all text, images, placeholders, and colors.
 * Edit wording or swap image paths right here.
 */
export const PARTY_CONTENT = {
  brand: {
    badge: 'Dec 31 • Eshwara Nilayam',
    headlineTop: 'New Year',
    headlineAccent: '2027',
    headlineBottom: '',
    tagline: 'Sign up, check your email, and pick Yes or No.',
    footerText: 'New Year 2027 • Eshwara Nilayam',
  },

  countdown: {
    label: 'Countdown to 2027',
    newYearMessage: 'Happy New Year 2027!',
  },

  welcome: {
    badge: 'Almost done',
    title: 'Hey, welcome!',
    subtitle: 'You’re logged in — follow the next steps to finish registering.',
    inProgressSubtitle: 'You’re logged in — finish the remaining steps to confirm your spot.',
    image: './placeholders/welcome.svg',
    imageAlt: 'New Year welcome',
    confirmedBadge: 'Coming',
    confirmedTitle: 'See you on Dec 31!',
    confirmedSubtitle: 'Fill your drink preference next.',
    confirmedDrinksDoneSubtitle:
      'You’ve completed all the steps! See you at the party — wear something nice.',
    startCta: 'Start registration',
    resumeCta: 'Continue registration',
    changeRsvpCta: 'Change RSVP',
    comingSoonSlots: [
      { id: 'games', label: 'Party Games', note: 'Coming soon' },
    ],
  },

  noResponse: {
    exactMessage: 'Ano? Enna poyi OOmbikko!!',
    translateButtonLabel: 'Translate',
    translations: {
      en: 'In an authentic English: Oh, is it? Then go suck it!',
      hi: 'In an authentic Hindi: अच्छा? तो जा के चूस!',
    },
    // Easy to edit!
    apologyButton: 'Sorry God, one more chance',
    sarathReplyHeading: 'Sarath (God himself) says:',
    sarathReply:
      'You may pray with faith to any god you like and get what you wish for. But the truth is, I’m the one arranging it all.',
    continueButton: 'Click here to start again',
    emailSendingNote: 'Sending email…',
    emailSentNote: 'Email sent to your inbox.',
    emailAlreadySentNote: 'Already emailed for this step.',
    emailFailedNote: 'Email queued to retry automatically.',
  },

  // Casual, short lines. Buttons always say just "Yes" or "No".
  acts: {
    1: {
      id: 1,
      title: 'Choose a pill',
      question: 'Are you available for the party?',
      yesLabel: 'Yes',
      noLabel: 'No',
      backdrop: './placeholders/act1-pills.svg',
      theme: {
        bg: '#06281F',
        panelClass: 'border-white/25 bg-bottle/95',
        popupClass: 'border-white/25 bg-bottle text-white',
        buttonYesClass: 'bg-emeraldLux text-white hover:opacity-90',
        buttonNoClass: 'bg-crimson text-white hover:opacity-90',
        overlayGradient: 'from-bottle/30 via-transparent to-bottle/75',
      },
    },
    2: {
      id: 2,
      title: 'A door has appeared',
      question: 'Are you sure you want to come?',
      yesLabel: 'Yes',
      noLabel: 'No',
      backdrop: './placeholders/act2-door.svg',
      theme: {
        bg: '#06281F',
        panelClass: 'border-white/25 bg-bottle/95',
        popupClass: 'border-white/25 bg-bottle text-white',
        buttonYesClass: 'bg-emeraldLux text-white hover:opacity-90',
        buttonNoClass: 'bg-crimson text-white hover:opacity-90',
        overlayGradient: 'from-bottle/30 via-transparent to-bottle/75',
      },
    },
    3: {
      id: 3,
      title: 'Take the escalator',
      question: 'Do you really, really want to continue?',
      yesLabel: 'Yes',
      noLabel: 'No',
      backdrop: './placeholders/act3-cosmic.svg',
      theme: {
        bg: '#06281F',
        panelClass: 'border-white/25 bg-bottle/95',
        popupClass: 'border-white/25 bg-bottle text-white',
        buttonYesClass: 'bg-emeraldLux text-white hover:opacity-90',
        buttonNoClass: 'bg-crimson text-white hover:opacity-90',
        overlayGradient: 'from-bottle/30 via-transparent to-bottle/75',
      },
    },
  },

  finale: {
    badge: 'You’re on the list',
    title: 'You’re on the list! 🎉',
    paragraph1:
      'Nice — you made it through and your spot is locked in for New Year’s Eve at Sree Eshwara Nilayam.',
    details: [
      { icon: '🗓', label: 'Date', value: '31 December' },
      { icon: '📍', label: 'Venue', value: 'Sree Eshwara Nilayam' },
    ],
    paragraph2:
      'Two quick things left to finish your invite: play the mini-game (top the leaderboard for prizes), then do one quick round of drinks selection so we stock up right.',
    image: './placeholders/finale.svg',
    imageAlt: 'New Year finale photo placeholder',
    playGameCta: 'Play the game',
    drinksCheckCta: 'Drinks check 🍻',
    comingSoonLabel: 'Coming soon',
    backToWelcomeCta: 'Back home',
  },
};
