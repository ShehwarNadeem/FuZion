export const sessionMinutes = [15, 30, 60, 120, 240, 480, 720, 1440]
export const questionLimits = [5, 25, 50, 100, 200, 250, 500]
export const maxCursor = 2 * Math.max(...questionLimits)
export function durationLabel(minutes: number) {
  return minutes < 60
    ? minutes + ' minutes'
    : minutes === 60
      ? '1 hour'
      : minutes / 60 + ' hours'
}
type Session = {
  hostId: string
  guestId: string
  cursor: number
  maxTurns: number
  expires: Date
  heartbeat: Date
}
export function hostOnline(session: Session, now: Date) {
  return now.getTime() - session.heartbeat.getTime() < 35000
}
// Even positions are questions, odd positions replies. The database also
// compares the cursor when appending, so concurrent submissions cannot race.
export function mayWrite(
  session: Session,
  sender: string,
  cursor: number,
  now: Date,
) {
  if (
    session.expires <= now ||
    cursor !== session.cursor ||
    cursor >= session.maxTurns * 2
  )
    return false
  return cursor % 2 === 1
    ? sender === session.hostId
    : sender === session.guestId && hostOnline(session, now)
}
