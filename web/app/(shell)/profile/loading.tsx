export default function Loading() {
  return (
    <div className="entry-list" aria-hidden="true">
      <div className="skeleton-card" style={{ height: 88 }} />
      <div className="skeleton-card" />
    </div>
  );
}
