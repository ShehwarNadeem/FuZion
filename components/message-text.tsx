import { memo } from 'react'
import { inlineParts } from '@/lib/message-format'

export const MessageText = memo(function MessageText({
  text,
}: {
  text: string
}) {
  return (
    <p className="messageText">
      {text.split(/(`{3}[\s\S]*?(?:`{3}|$))/g).map((part, i) =>
        i % 2 ? (
          <code className="fenced" key={i}>
            {part.replace(/^`{3}(?:[\w#+.-]+\r?\n)?/, '').replace(/`{3}$/, '')}
          </code>
        ) : (
          inlineParts(part).map(({ kind, text }, j) =>
            kind === 'bold' ? (
              <b key={i + '-' + j}>{text}</b>
            ) : kind === 'code' ? (
              <code key={i + '-' + j}>{text}</code>
            ) : (
              text
            ),
          )
        ),
      )}
    </p>
  )
})
