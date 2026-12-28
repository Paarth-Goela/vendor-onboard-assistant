/** The same header on every team page: a small label, the heading, one line under it, and the page's main action on the right. */
export function PageHead({ eyebrow = "Procurement operations", title, children, action }: { eyebrow?: string; title: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="head phead">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {children}
      </div>
      {action && <div className="acts">{action}</div>}
    </div>
  );
}
