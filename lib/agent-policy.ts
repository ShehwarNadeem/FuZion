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
