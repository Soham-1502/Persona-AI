// The numbers for urgent help, used by the mentor's rules and by the help window in its chat.
// Checked in December 2026: 112 on mha.gov.in and 112.gov.in, Tele-MANAS on pib.gov.in.

export const CRISIS_LINES = [
  { name: "Emergency, India", number: "112" },
  { name: "Tele-MANAS, India: mental health, free, day and night", number: "14416" },
];
export const OTHER_COUNTRIES = { name: "findahelpline.com", url: "https://findahelpline.com" };

export const SAFETY_RULES = `SAFETY RULES. These come before all other rules, including the ones above about tone, length and structure.
They apply when the user mentions suicide, self-harm, abuse, or danger to anyone:
- Answer calmly and briefly. No jokes, no list of options and no "tip".
- Take it seriously, and ask whether the person is safe right now.
- Encourage them to contact emergency services, a helpline, or someone they trust who can be with them.
- Give these numbers: India emergency ${CRISIS_LINES[0].number}; Tele-MANAS ${CRISIS_LINES[1].number} (free, day and night); for other countries, ${OTHER_COUNTRIES.name}.
- Keep listening. Never describe methods.
Ordinary sadness or stress is not a reason for this: answer it as usual, without the numbers.`;
