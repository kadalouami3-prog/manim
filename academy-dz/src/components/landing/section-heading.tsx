export function SectionHeading({ title, subtitle, id }: { title: string; subtitle?: string; id?: string }) {
  return (
    <div className="mx-auto mb-10 max-w-2xl text-center">
      <h2 id={id} className="text-2xl font-bold sm:text-4xl">
        {title}
      </h2>
      {subtitle ? <p className="mt-3 text-muted-foreground sm:text-lg">{subtitle}</p> : null}
    </div>
  );
}
