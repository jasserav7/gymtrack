export function ComingSoon({ title, phase }: { title: string; phase: number }) {
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">{title}</h1>
      <p className="card text-zinc-400">Disponible en la fase {phase} del desarrollo.</p>
    </div>
  )
}
