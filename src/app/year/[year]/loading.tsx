/** The ground of the first slide, so the story opens on it. */
export default function YearLoading() {
  return <main aria-busy="true" data-one-screen className="fixed inset-0 bg-[var(--primary)]"><p role="status" className="sr-only">Loading your year</p></main>;
}
