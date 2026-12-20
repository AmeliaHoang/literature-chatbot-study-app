# Defaults to confirm

The design doc left some questions open. The app picks a default for each that
is easy to change later. None of these need code changes.

| Question | Default in the app | Where to change it |
|---|---|---|
| Does each student do the logged task in both languages, or one language per class or school? | One task form per session. A class can be given a Vietnamese or an English form; giving a student both means two sessions. | Sessions |
| How are the 45 minutes split? | 30 minutes for Part 1 (with the tutor), 15 for Part 2. | Content → Task forms |
| Are the two texts counterbalanced (Form A / B)? | Supported: make two forms with the passages swapped, label them, and give each class one. | Content → Task forms, Sessions |
| Is the questionnaire shown in Vietnamese only? | Item wording is fixed to the PI's default language (Vietnamese) for every student; the language switch changes only buttons and instructions. Items without Vietnamese wording fall back to English. | Admin → Default questionnaire language |
| Which provider and model are frozen for the main study? Which Microsoft route? | The seeded tutor versions use a built-in **mock** tutor so the app can be tried with no key. Pick the provider in Tutor settings, run the evaluation, then freeze. Both Microsoft routes are built: Azure OpenAI (full prompt control) and a Copilot Studio agent through Direct Line (instructions stay in Copilot Studio). | Tutor settings |
| Can the name-to-code list be kept offline until the last round? | The app never holds names, so this is purely an ethics and handling decision. Code slips leave the name line blank. | Your protocol |
| Should students also make the self-made backup code? | Off. When on, students make it at first sign-in, it is stored only as a salted hash, and the PI can look up a lost slip from it. | Admin → Backup code |
| Must data stay on CUHK systems? | Supabase, Singapore region. The same migrations and functions run on any PostgreSQL server with an edge runtime, so a move needs no change to the modules or the data model. | Hosting |

Other defaults worth knowing:

- **Guard:** up to 3 tries per turn, rule checks for option letters,
  confirmations, key text and short-answer overlap (50%); the second-model judge
  is off. Message limit 800 characters, 8 messages a minute.
- **Second sign-in step (TOTP)** is required for all staff.
- **Small-group suppression:** class reports hide groups under 5 students.
- **Teachers may open and close** a session when the PI ticks that box for the
  session (ticked by default when a session is created).
- **One device at a time:** a new sign-in with the same code ends the earlier
  one and is logged as an interruption.
- **A part ends on the server's clock**, with 20 seconds' grace for a slow
  network; the timer submits it if the student hasn't.
- **Copying from the chat is allowed** and logged with the words copied and the
  turn they came from; pastes into answer boxes are logged too.
- **Personal details in chat** (names after "tên em là", phone numbers, e-mails,
  addresses) are masked before the message reaches the provider, the turn is
  flagged, and the student sees a gentle reminder.
