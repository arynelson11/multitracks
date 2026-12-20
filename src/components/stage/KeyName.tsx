/** Tom com o "m" do menor menor (60%), como numa cifra: "C#m" ocupa menos e não cansa a leitura. */
export function KeyName({ name }: { name: string }) {
  const minor = name.endsWith('m')
  return <>{minor ? name.slice(0, -1) : name}{minor && <small className="text-[0.6em]">m</small>}</>
}
