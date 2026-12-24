export function Dot({ emoji }: { emoji: string }) {
  return (
    <div className="dot" aria-hidden="true">
      {emoji}
    </div>
  )
}
