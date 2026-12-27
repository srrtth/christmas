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
    confirmedSubtitle: 'Countdown is live right below.',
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
        bg: '#04120C',
        panelClass: 'border-white/25 bg-[#061A12]/90 shadow-glowGreen',
        popupClass: 'border-red-500/60 bg-[#1A0808]/95 text-white shadow-glowRed',
        buttonYesClass: 'bg-festiveGreen hover:bg-green-500 text-white shadow-glowGreen',
        buttonNoClass: 'bg-festiveRed hover:bg-red-500 text-white shadow-glowRed',
        overlayGradient: 'from-festiveGreen/15 via-transparent to-festiveRed/20',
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
        bg: '#0C120E',
        panelClass: 'border-white/25 bg-[#0D1A14]/92 shadow-glowWhite',
        popupClass: 'border-red-500/60 bg-[#1A0808]/95 text-white shadow-glowRed',
        buttonYesClass: 'bg-festiveGreen hover:bg-green-500 text-white shadow-glowGreen',
        buttonNoClass: 'bg-festiveRed hover:bg-red-500 text-white shadow-glowRed',
        overlayGradient: 'from-white/10 via-transparent to-festiveRed/15',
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
        bg: '#06130E',
        panelClass: 'border-white/30 bg-[#0A1F17]/90 shadow-glowGreen',
        popupClass: 'border-red-500/60 bg-[#1A0808]/95 text-white shadow-glowRed',
        buttonYesClass: 'bg-festiveGreen hover:bg-green-500 text-white shadow-glowGreen',
        buttonNoClass: 'bg-festiveRed hover:bg-red-500 text-white shadow-glowRed',
        overlayGradient: 'from-festiveGreen/20 via-transparent to-festiveRed/20',
      },
    },
  },

  finale: {
    badge: 'Guest list locked',
    title: 'Well, look at you, following instructions! 🎉',
    paragraph1:
      'Gold star unlocked. You survived the form, so you’re officially on the guest list for the New Year’s Eve House Party at Sree Eshwara Nilayam. We’re really pumped to have you there to send off 2026 in style (or whatever we call it).',
    details: [
      { icon: '🗓', label: 'Date', value: '31 December' },
      { icon: '📍', label: 'Venue', value: 'Sree Eshwara Nilayam' },
    ],
    paragraph2:
      'Lock it in your calendar before your other, much more boring plans do. Want the rest of the party intel? Beat the mini-game first. Good luck! 🎮🍻',
    image: './placeholders/finale.svg',
    imageAlt: 'New Year finale photo placeholder',
    playGameCta: 'Play the game',
    comingSoonLabel: 'Coming soon',
    backToWelcomeCta: 'Back home',
  },
};
