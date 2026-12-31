// Swappable copy slots — TPCR Trip Planner v3 copy packet (six live year-view labels).
// Render all public strings word for word. No {{...}} placeholders; no prices other than $29.99/yr.
export const TRIP_PLANNER_COPY = {
  hero: {
    headline: 'How busy will it be on your dates? One number tells you: the WTI.',
    subhead: "WTI is the average actual wait, in minutes, across a park's operating attractions that day.",
    ctaWaitlist: 'Join the waitlist',
    ctaCheckout: 'Start annual plan — $29.99/yr',
  },
  howItWorks: {
    heading: 'How the preview will work',
    steps: [
      'Pick your trip dates and parks.',
      'See the forecast WTI for each park each day, with a label from Shortest waits to Very long waits.',
      'Peek at the paid Trip Planner answer, then join the waitlist.',
    ],
  },
  freeVsPaid: {
    heading: 'Free and paid',
    intro: "We're still building the Trip Planner. Here's what we plan to offer.",
    freeHeading: 'Free',
    freeItems: [
      'Forecast WTI for each park on each day of your trip',
      'A WTI calendar for the next 365 days',
      'A preview of the paid answer',
    ],
    paidHeading: 'Paid: one annual plan',
    paidItems: [
      'The best park for each day, your best days and days to avoid, with a one-line reason',
    ],
    previewLabel: 'Preview of the paid answer',
    confidenceShort: 'Forecasts can miss. We update them every morning with the latest actuals.',
    confidenceLong: "The further out a date is, the less we know. We haven't scored forecasts this far ahead yet.",
  },
  priceBlock: {
    heading: 'TPCR Trip Planner',
    price: '$29.99/yr',
    detail: 'One paid plan.',
    primaryButton: 'Join the waitlist',
    secondaryButton: 'Try test checkout',
    secondaryMicrocopy: "Test checkout only. This won't charge you.",
  },
  faq: [
    {
      q: 'What is WTI?',
      a: "WTI, our Wait Time Index, is the average actual wait, in minutes, across a park's operating attractions that day. Each day gets one of six labels, from shortest to longest waits, by comparing its forecast WTI with that park's historical daily WTI. Shortest waits · Short waits · Below average · Moderate waits · Long waits · Very long waits.",
    },
    {
      q: 'Which park should I do on which day?',
      a: 'The paid Trip Planner will pick the park with the lowest forecast WTI each day from the parks you choose.',
    },
    {
      q: 'How close are your forecasts?',
      a: 'Since April 1, 1,022 of 2,938 park-dates landed within 3 minutes of the actual Wait Time Index (34.8%). That covers forecasts made 1 to 14 days ahead, from April 1 through December 6, 2026. Our holiday forecasts have missed badly.',
    },
    {
      q: 'When does the Trip Planner launch?',
      a: 'Coming January 2027.',
    },
    {
      q: 'Can I cancel or get a refund?',
      a: 'Cancellation: [TERMS: Fred at go-live] Refunds: [TERMS: Fred at go-live]',
    },
  ],
  waitlist: {
    buttonLabel: 'Join the waitlist',
    microcopy: "Joining the waitlist won't start a paid plan.",
    confirmation: "You're on the waitlist. Check your inbox to confirm your email. We'll email you when it opens.",
  },
  closingLine: 'Questions about your dates? Ask us in the Discord. Built by me and my AI bots.',
  emptyStates: {
    noDates: "Pick your dates and parks. We'll show the forecast for each day.",
    noParks: 'Now pick your parks. You can pick more than one.',
    invalidRange: 'Your end date comes before your start date. Swap them and try again.',
    outOfRange: 'Forecasts are not available for those dates.',
    parkNoForecast: 'No forecast for these dates.',
    dayNoForecast: 'no forecast',
  },
};
