/**
 * A message sent while a turn runs steers that turn, and agents of every provider tend to drop
 * the question they were working on for the new one. The steer carries this note so the agent
 * answers every earlier question of the turn, labelled, in the turn's last message: only that
 * message stays visible once the turn ends. Chat bubbles hide the note.
 */
const OPEN = "<t3-steer-note>";
const CLOSE = "</t3-steer-note>";
const NOTE = `${OPEN}This message arrived while you were still working. Only your last message of this turn stays visible, so put every answer there: first each earlier message of mine in this turn that has no final answer yet, each under a line that starts "Answer to: <that message, shortened>", then the answer to this message.${CLOSE}`;
const NOTE_SUFFIX = new RegExp(`\\n*${OPEN}[\\s\\S]*?${CLOSE}\\s*$`);

export function withSteerNote(text: string, steering: boolean): string {
  // A slash command reads the rest of the text as its arguments.
  if (!steering || text.trimStart().startsWith("/")) return text;
  return `${text}\n\n${NOTE}`;
}

export function withoutSteerNote<Message extends { readonly text: string }>(
  message: Message,
): Message {
  if (!message.text.includes(OPEN)) return message;
  return { ...message, text: message.text.replace(NOTE_SUFFIX, "") };
}
