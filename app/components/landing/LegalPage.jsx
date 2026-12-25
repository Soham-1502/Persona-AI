export default function LegalPage({ title, updated, sections }) {
  return (
    <main className="w-full max-w-3xl mx-auto px-4 pt-28 pb-16">
      <h1 className="text-3xl font-bold text-foreground">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: {updated}</p>
      {sections.map(({ heading, body }) => (
        <section key={heading} className="mt-8">
          <h2 className="text-xl font-semibold text-foreground">{heading}</h2>
          {body.map((paragraph) => (
            <p key={paragraph} className="mt-3 leading-7 text-muted-foreground">{paragraph}</p>
          ))}
        </section>
      ))}
    </main>
  );
}
